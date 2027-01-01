//! Who is here: each browser has a random key in a cookie, a folder named after its hash, and a core while it is in use.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::Arc;
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime};

use axum::Router;
use nuvo_core::files::Files;
use nuvo_core::gateway::{Gateway, Options, core_client};
use nuvo_crypto::{random_bytes, sha256_hex};
use serde_json::{Value, json};
use tokio::process::{Child, Command};

/// A core without requests for this long is put away; the next request brings it back.
const IDLE: Duration = Duration::from_secs(10 * 60);
const MOST_AWAKE: usize = 40;
const START_WITHIN: Duration = Duration::from_secs(20);
/// Songs kept so they start at once, per visitor.
const CACHE_BYTES: u64 = 256 * 1024 * 1024;
const LEAST_CACHE_BYTES: u64 = 48 * 1024 * 1024;
/// Everything one visitor may keep here, their own music included.
pub const QUOTA_BYTES: u64 = 2 * 1024 * 1024 * 1024;
/// Left free for the accounts and the system, on a small server too.
const SPARE_BYTES: u64 = 512 * 1024 * 1024;
const FORGET_AFTER: Duration = Duration::from_secs(120 * 24 * 3600);
const NEW_PER_HOUR: usize = 30;
/// An account closed or signed out elsewhere stops working here within this time.
const ASK_AGAIN: Duration = Duration::from_secs(60);

pub struct Visitor {
    pub root: PathBuf,
    /// Answers the page: the core, the music services, pictures and fonts.
    pub page: Router,
    pub page_key: String,
    pub cache_bytes: i64,
    core: reqwest::Client,
    token: String,
    child: Mutex<Child>,
    used: Mutex<Instant>,
    /// When the core last said there is an account.
    member: Mutex<Option<Instant>>,
}

impl Visitor {
    fn alive(&self) -> bool {
        matches!(self.child.lock().expect("child lock").try_wait(), Ok(None))
    }

    fn touch(&self) {
        *self.used.lock().expect("clock lock") = Instant::now();
    }

    fn idle(&self) -> Duration {
        self.used.lock().expect("clock lock").elapsed()
    }

    pub fn ask(&self, method: reqwest::Method, path: &str) -> reqwest::RequestBuilder {
        self.core.request(method, format!("http://nuvo-core{path}")).bearer_auth(&self.token)
    }

    pub async fn json(&self, method: reqwest::Method, path: &str, body: &Value) -> Result<(u16, Value), String> {
        let answer = self.ask(method, path).json(body).send().await.map_err(|_| "the core did not answer".to_string())?;
        Ok((answer.status().as_u16(), answer.json().await.unwrap_or(Value::Null)))
    }

    /// Whether this browser is signed in to an account that is still open. Without one the site plays nothing.
    pub async fn has_account(&self) -> bool {
        if self.member.lock().expect("member lock").is_some_and(|at| at.elapsed() < ASK_AGAIN) {
            return true;
        }
        let Ok(answer) = self.ask(reqwest::Method::GET, "/v1/sync/status").timeout(Duration::from_secs(10)).send().await else { return false };
        let member = answer.status().is_success() && is_member(&answer.json::<Value>().await.unwrap_or(Value::Null));
        *self.member.lock().expect("member lock") = member.then(Instant::now);
        member
    }

    /// Somebody signed in or out: the next request asks anew.
    pub fn account_changed(&self) {
        *self.member.lock().expect("member lock") = None;
    }

    pub fn music(&self) -> PathBuf {
        self.root.join("music")
    }

    pub fn saved(&self) -> PathBuf {
        self.root.join("saved")
    }

    pub async fn has_room(&self) -> bool {
        let root = self.root.clone();
        tokio::task::spawn_blocking(move || size_of(&root) < QUOTA_BYTES && disk_has_room(&root)).await.unwrap_or(false)
    }

    /// Closing stdin lets the core finish its writes.
    async fn stop(&self) {
        drop(self.child.lock().expect("child lock").stdin.take());
        for _ in 0..30 {
            if !self.alive() {
                return;
            }
            tokio::time::sleep(Duration::from_millis(100)).await;
        }
        let _ = self.child.lock().expect("child lock").start_kill();
    }
}

fn is_member(status: &Value) -> bool {
    status["account"].is_object() && !matches!(status["lastError"].as_str(), Some("signed_out" | "banned"))
}

/// The accounts live on the same disk; the site never fills it.
fn disk_has_room(dir: &Path) -> bool {
    crate::disk::free_bytes(dir).is_none_or(|free| free > SPARE_BYTES)
}

/// On a small disk each visitor keeps fewer songs ready.
fn cache_for(free: Option<u64>) -> i64 {
    let share = free.map_or(CACHE_BYTES, |free| free.saturating_sub(SPARE_BYTES) / 10);
    share.clamp(LEAST_CACHE_BYTES, CACHE_BYTES) as i64
}

fn size_of(dir: &Path) -> u64 {
    let Ok(entries) = std::fs::read_dir(dir) else { return 0 };
    entries
        .flatten()
        .map(|entry| match entry.file_type() {
            Ok(kind) if kind.is_dir() => size_of(&entry.path()),
            Ok(kind) if kind.is_file() => entry.metadata().map_or(0, |meta| meta.len()),
            _ => 0,
        })
        .sum()
}

type Place = Arc<tokio::sync::Mutex<Option<Arc<Visitor>>>>;

pub struct Visitors {
    data: PathBuf,
    sockets: PathBuf,
    places: Mutex<HashMap<String, Place>>,
    arrivals: Mutex<HashMap<String, Vec<Instant>>>,
}

#[derive(Debug, PartialEq)]
pub enum Refusal {
    Unknown,
    TooMany,
    NoRoom,
    Failed,
}

fn secret() -> String {
    let bytes: [u8; 32] = random_bytes();
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

/// The folder's name tells nothing about the key.
pub fn name_of(key: &str) -> Option<String> {
    (key.len() == 64 && key.bytes().all(|byte| byte.is_ascii_hexdigit())).then(|| sha256_hex(key.as_bytes())[..32].to_string())
}

impl Visitors {
    pub fn new(data: PathBuf, sockets: PathBuf) -> std::io::Result<Self> {
        nuvo_server::paths::ensure_private_dir(&data)?;
        nuvo_server::paths::ensure_private_dir(&sockets)?;
        // the core compares real paths
        let data = std::fs::canonicalize(data)?;
        Ok(Self { data, sockets, places: Mutex::default(), arrivals: Mutex::default() })
    }

    pub fn welcome(&self, from: &str) -> Result<String, Refusal> {
        if !disk_has_room(&self.data) {
            return Err(Refusal::NoRoom);
        }
        let mut arrivals = self.arrivals.lock().expect("arrivals lock");
        arrivals.retain(|_, times| {
            times.retain(|at| at.elapsed() < Duration::from_secs(3600));
            !times.is_empty()
        });
        let times = arrivals.entry(from.to_string()).or_default();
        if times.len() >= NEW_PER_HOUR {
            return Err(Refusal::TooMany);
        }
        times.push(Instant::now());
        let key = secret();
        let name = name_of(&key).ok_or(Refusal::Failed)?;
        nuvo_server::paths::ensure_private_dir(&self.data.join(name)).map_err(|_| Refusal::Failed)?;
        Ok(key)
    }

    pub async fn find(&self, key: &str) -> Result<Arc<Visitor>, Refusal> {
        let name = name_of(key).ok_or(Refusal::Unknown)?;
        let root = self.data.join(&name);
        if !root.is_dir() {
            return Err(Refusal::Unknown);
        }
        let place = self.places.lock().expect("places lock").entry(name.clone()).or_default().clone();
        let mut held = place.lock().await;
        if let Some(visitor) = held.as_ref().filter(|visitor| visitor.alive()) {
            visitor.touch();
            return Ok(visitor.clone());
        }
        *held = None;
        self.make_room(&name).await?;
        let visitor = Arc::new(self.start(&name, root).await?);
        *held = Some(visitor.clone());
        Ok(visitor)
    }

    /// The longest unused core gives way, but never one a page is using right now.
    async fn make_room(&self, but: &str) -> Result<(), Refusal> {
        let places: Vec<(String, Place)> = self.places.lock().expect("places lock").iter().filter(|(name, _)| *name != but).map(|(name, place)| (name.clone(), place.clone())).collect();
        let mut awake: Vec<(Duration, Place)> = Vec::new();
        for (_, place) in places {
            let Ok(held) = place.try_lock() else { continue };
            if let Some(visitor) = held.as_ref() {
                let idle = visitor.idle();
                drop(held);
                awake.push((idle, place));
            }
        }
        if awake.len() < MOST_AWAKE {
            return Ok(());
        }
        awake.sort_by_key(|(idle, _)| std::cmp::Reverse(*idle));
        match awake.into_iter().next() {
            Some((idle, place)) if idle > Duration::from_secs(60) => {
                put_away(&place).await;
                Ok(())
            }
            _ => Err(Refusal::TooMany),
        }
    }

    async fn start(&self, name: &str, root: PathBuf) -> Result<Visitor, Refusal> {
        let fail = |what: &str, err: String| {
            eprintln!("wave-web: {what}: {err}");
            Refusal::Failed
        };
        let token = secret();
        let page_key = secret();
        let socket = if cfg!(windows) { PathBuf::from(format!(r"\\.\pipe\wave-{}", &secret()[..32])) } else { self.sockets.join(format!("{name}.sock")) };
        let _ = std::fs::remove_dir_all(root.join("saved"));
        let mut command = Command::new(std::env::current_exe().map_err(|err| fail("own path", err.to_string()))?);
        command.arg("core").stdin(Stdio::piped()).stdout(Stdio::null()).stderr(Stdio::inherit()).kill_on_drop(true);
        if !cfg!(windows) {
            command.env_clear();
        }
        if let Some(path) = std::env::var_os("PATH") {
            command.env("PATH", path);
        }
        // unused heap of forty cores adds up
        command.env("MALLOC_ARENA_MAX", "2").env("TOKIO_WORKER_THREADS", "2");
        command.env(crate::child::ROOT, &root).env(crate::child::SOCKET, &socket).env(crate::child::TOKEN, &token);
        let mut child = command.spawn().map_err(|err| fail("the core did not start", err.to_string()))?;
        let core = core_client(socket.clone()).map_err(|err| fail("core client", err.to_string()))?;
        let since = Instant::now();
        loop {
            if !matches!(child.try_wait(), Ok(None)) {
                return Err(fail("the core stopped", name.to_string()));
            }
            let health = core.get("http://nuvo-core/health").bearer_auth(&token).timeout(Duration::from_secs(2)).send().await;
            if let Ok(answer) = health
                && answer.json::<Value>().await.is_ok_and(|health| health["status"] == "ok")
            {
                break;
            }
            if since.elapsed() > START_WITHIN {
                let _ = child.start_kill();
                return Err(fail("the core is not ready", name.to_string()));
            }
            tokio::time::sleep(Duration::from_millis(40)).await;
        }
        let gateway = Gateway::new(Options {
            socket,
            token: token.clone(),
            page_key: page_key.clone(),
            native_key: secret(),
            port: 0,
            files: Files::new(&root),
            movies: root.join("saved/clips"),
        })
        .map_err(|err| fail("gateway", err.to_string()))?;
        let _ = std::fs::OpenOptions::new().create(true).write(true).truncate(true).open(root.join("last-visit"));
        let cache_bytes = cache_for(crate::disk::free_bytes(&root));
        let visitor = Visitor { root, page: gateway.router(), page_key, cache_bytes, core, token, child: Mutex::new(child), used: Mutex::new(Instant::now()), member: Mutex::default() };
        let _ = visitor.json(reqwest::Method::PATCH, "/v1/cache/settings", &json!({ "limitBytes": cache_bytes, "coversLimitBytes": 32 * 1024 * 1024 })).await;
        Ok(visitor)
    }

    /// Runs for as long as the site does.
    pub async fn tidy(&self) {
        let mut round = 0u32;
        loop {
            if round % 720 == 0 {
                let data = self.data.clone();
                let awake: Vec<String> = self.places.lock().expect("places lock").keys().cloned().collect();
                let _ = tokio::task::spawn_blocking(move || forget_gone(&data, &awake)).await;
            }
            round = round.wrapping_add(1);
            tokio::time::sleep(Duration::from_secs(60)).await;
            let places: Vec<Place> = self.places.lock().expect("places lock").values().cloned().collect();
            for place in places {
                let idle = place.try_lock().ok().and_then(|held| held.as_ref().map(|visitor| visitor.idle() > IDLE || !visitor.alive()));
                if idle == Some(true) {
                    put_away(&place).await;
                }
            }
            self.places.lock().expect("places lock").retain(|_, place| Arc::strong_count(place) > 1 || place.try_lock().is_ok_and(|held| held.is_some()));
        }
    }

    pub async fn close(&self) {
        let places: Vec<Place> = self.places.lock().expect("places lock").values().cloned().collect();
        futures::future::join_all(places.iter().map(put_away)).await;
    }
}

async fn put_away(place: &Place) {
    let mut held = place.lock().await;
    if let Some(visitor) = held.take() {
        visitor.stop().await;
    }
}

/// Folders nobody came back to; only names this program makes are looked at.
fn forget_gone(data: &Path, awake: &[String]) {
    let Ok(entries) = std::fs::read_dir(data) else { return };
    for entry in entries.flatten() {
        let Ok(name) = entry.file_name().into_string() else { continue };
        if name.len() != 32 || !name.bytes().all(|byte| byte.is_ascii_hexdigit()) || awake.contains(&name) {
            continue;
        }
        let seen = std::fs::metadata(entry.path().join("last-visit")).or_else(|_| entry.metadata()).and_then(|meta| meta.modified());
        if seen.is_ok_and(|at| SystemTime::now().duration_since(at).is_ok_and(|age| age > FORGET_AFTER)) {
            let _ = std::fs::remove_dir_all(entry.path());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_an_open_account_counts() {
        assert!(!is_member(&json!({ "account": null, "lastError": null })));
        assert!(!is_member(&json!({ "code": "LOCKED" })));
        assert!(is_member(&json!({ "account": { "user": "a" }, "lastError": null })));
        assert!(is_member(&json!({ "account": { "user": "a" }, "lastError": "unreachable" })), "a server that is away for a minute locks nobody out");
        assert!(!is_member(&json!({ "account": { "user": "a" }, "lastError": "banned" })));
        assert!(!is_member(&json!({ "account": { "user": "a" }, "lastError": "signed_out" })));
    }

    #[test]
    fn a_key_never_names_a_path() {
        assert!(name_of("../../etc").is_none());
        assert!(name_of(&"g".repeat(64)).is_none());
        let name = name_of(&"a".repeat(64)).unwrap();
        assert_eq!(name.len(), 32);
        assert!(!name.contains("aaaa"));
    }

    #[tokio::test]
    async fn an_unknown_key_opens_nothing() {
        let dir = tempfile::tempdir().unwrap();
        let visitors = Visitors::new(dir.path().join("u"), dir.path().join("s")).unwrap();
        assert_eq!(visitors.find(&"a".repeat(64)).await.err(), Some(Refusal::Unknown));
        assert_eq!(std::fs::read_dir(dir.path().join("u")).unwrap().count(), 0);
    }

    #[test]
    fn one_address_cannot_fill_the_disk() {
        let dir = tempfile::tempdir().unwrap();
        let visitors = Visitors::new(dir.path().join("u"), dir.path().join("s")).unwrap();
        assert!((0..NEW_PER_HOUR).all(|_| visitors.welcome("a").is_ok()));
        assert_eq!(visitors.welcome("a"), Err(Refusal::TooMany));
        assert!(visitors.welcome("b").is_ok());
    }

    #[test]
    fn a_small_disk_means_a_small_cache() {
        const GB: u64 = 1024 * 1024 * 1024;
        assert_eq!(cache_for(Some(100 * GB)), CACHE_BYTES as i64);
        assert_eq!(cache_for(Some(GB)), (GB / 20) as i64);
        assert_eq!(cache_for(Some(0)), LEAST_CACHE_BYTES as i64);
    }

    #[test]
    fn only_old_visitors_are_forgotten() {
        let dir = tempfile::tempdir().unwrap();
        for name in ["a".repeat(32), "b".repeat(32), "not-ours".into()] {
            std::fs::create_dir(dir.path().join(&name)).unwrap();
            let file = std::fs::File::create(dir.path().join(&name).join("last-visit")).unwrap();
            if !name.starts_with('b') {
                file.set_modified(SystemTime::now() - FORGET_AFTER - Duration::from_secs(60)).unwrap();
            }
        }
        forget_gone(dir.path(), &[]);
        assert!(!dir.path().join("a".repeat(32)).exists());
        assert!(dir.path().join("b".repeat(32)).exists());
        assert!(dir.path().join("not-ours").exists());
    }
}
