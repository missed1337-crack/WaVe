use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};
use std::sync::atomic::{AtomicBool, AtomicI64, AtomicU64, Ordering};
use std::time::{Duration, Instant};

use axum::body::Bytes;
use nuvo_contracts::{SyncAccount, SyncSignIn, SyncStatus};
use nuvo_crypto::{base64_decode, base64_encode};
use nuvo_store::settings::{self, Secrets};
use nuvo_store::{Connection, StoreError, now_ms, sync};
use nuvo_sync::{
    Accepted, AdminDetails, AdminOverview, Ban, Credentials, DEFAULT_PORT, Grant, MAX_AVATAR_BYTES, NewPassword, Page, PlaysPage, Plan, Problem, Profile, Push, Pushed, Record, Removed, Rename, Session, picture_mime,
};
use reqwest::{Method, Url};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tokio::sync::{Mutex, Notify};

use crate::error::ApiError;
use crate::state::{AppState, Unlocked};

/// Changes of the other devices show up this soon while the app is on screen.
const LOOK_EVERY: Duration = Duration::from_secs(10);
/// In the background a phone asks only this often: in a pocket it should sleep.
const LOOK_RARELY: Duration = if cfg!(target_os = "android") { Duration::from_secs(600) } else { LOOK_EVERY };
/// The page reads the status every 5 seconds while somebody sees it.
const SEEN_FOR: Duration = Duration::from_secs(30);
/// How long signing out waits for the last changes to reach the server.
const LAST_WORDS: Duration = Duration::from_secs(5);
/// Without news the time of the last sync is written down only this often.
const NOTE_EVERY_MS: i64 = 5 * 60 * 1000;
/// A whole album added song by song goes out in one request.
const SETTLE: Duration = Duration::from_secs(2);
const TIMEOUT: Duration = Duration::from_secs(60);
/// Two devices changing the same things at the same time settle in one or two rounds.
const MAX_ROUNDS: usize = 12;

pub struct SyncService {
    direct: reqwest::Client,
    proxied: reqwest::Client,
    wake: Notify,
    turn: Mutex<()>,
    running: AtomicBool,
    paused: AtomicBool,
    changes: AtomicU64,
    /// How far the account's history goes on the server, as of the last look; below zero where the server keeps it to itself.
    plays: AtomicI64,
    /// The server takes the favourite artists.
    taste: AtomicBool,
    seen: std::sync::Mutex<Option<Instant>>,
}

impl SyncService {
    pub fn new(proxy: reqwest::Proxy) -> Self {
        let builder = || reqwest::Client::builder().user_agent("nuvo").connect_timeout(Duration::from_secs(8)).timeout(TIMEOUT).redirect(reqwest::redirect::Policy::none());
        Self {
            direct: builder().no_proxy().build().expect("static reqwest config is valid"),
            proxied: builder().proxy(proxy).build().expect("static reqwest config is valid"),
            wake: Notify::new(),
            turn: Mutex::new(()),
            running: AtomicBool::new(false),
            paused: AtomicBool::new(false),
            changes: AtomicU64::new(0),
            plays: AtomicI64::new(-1),
            taste: AtomicBool::new(false),
            seen: std::sync::Mutex::new(None),
        }
    }

    pub fn wake(&self) {
        self.wake.notify_one();
    }

    pub fn seen(&self) {
        *self.seen.lock().unwrap_or_else(std::sync::PoisonError::into_inner) = Some(Instant::now());
    }

    fn on_screen(&self) -> bool {
        self.seen.lock().unwrap_or_else(std::sync::PoisonError::into_inner).is_some_and(|at| at.elapsed() < SEEN_FOR)
    }

    /// Until something changed here, or it is time to ask what changed elsewhere.
    async fn rest(&self) {
        let since = Instant::now();
        loop {
            tokio::select! {
                () = self.wake.notified() => return tokio::time::sleep(SETTLE).await,
                () = tokio::time::sleep(LOOK_EVERY) => {}
            }
            if self.on_screen() || since.elapsed() >= LOOK_RARELY {
                return;
            }
        }
    }

    pub fn pause(&self, paused: bool) {
        if self.paused.swap(paused, Ordering::SeqCst) && !paused {
            self.wake();
        }
    }
}

#[derive(Clone, Serialize, Deserialize)]
struct Account {
    url: String,
    user: String,
    /// The server's name for its data and how far this device has read it.
    library: String,
    cursor: i64,
    last_sync_at: Option<i64>,
    last_error: Option<String>,
    #[serde(default)]
    avatar: Option<String>,
    #[serde(default)]
    admin: bool,
    #[serde(default)]
    plan: Option<Plan>,
    #[serde(default)]
    share: Option<Share>,
}

/// The user's answer about sending what they listen to.
#[derive(Clone, Serialize, Deserialize)]
struct Share {
    on: bool,
    /// Nothing from before the answer is sent: others may have listened on this device.
    since: i64,
    /// The last event of the history that was sent.
    sent: i64,
    /// How far the history of the whole account was read.
    #[serde(default)]
    read: i64,
    /// The listener added what this device played before the answer.
    #[serde(default)]
    past: bool,
    /// Taken off the history here and not yet on the server.
    #[serde(default)]
    removed: Vec<Removed>,
}

#[derive(Debug)]
pub enum SyncError {
    SignedOut,
    Unreachable(String),
    Refused { code: String, message: String },
    NotOurs,
    /// The server is a WaVe server, but too old for this request.
    Outdated,
    Store(StoreError),
}

impl From<StoreError> for SyncError {
    fn from(err: StoreError) -> Self {
        Self::Store(err)
    }
}

impl SyncError {
    fn code(&self) -> &'static str {
        match self {
            Self::SignedOut => "signed_out",
            Self::Unreachable(_) | Self::NotOurs => "unreachable",
            Self::Refused { code, .. } if code == "full" => "full",
            Self::Refused { code, .. } if code == "banned" => "banned",
            Self::Refused { .. } | Self::Outdated | Self::Store(_) => "failed",
        }
    }
}

impl From<SyncError> for ApiError {
    fn from(err: SyncError) -> Self {
        match err {
            SyncError::SignedOut => Self::Sync("SYNC_WRONG_PASSWORD"),
            SyncError::Unreachable(detail) => {
                tracing::warn!(%detail, "the sync server did not answer");
                Self::Sync("SYNC_UNREACHABLE")
            }
            SyncError::NotOurs => Self::Sync("SYNC_NOT_A_SERVER"),
            SyncError::Outdated => Self::Sync("SYNC_OUTDATED"),
            SyncError::Refused { code, message, .. } => Self::Sync(match code.as_str() {
                "wrong_password" => "SYNC_WRONG_PASSWORD",
                "taken" => "SYNC_TAKEN",
                "banned" => "SYNC_BANNED",
                // only servers before 0.6.0 ask for an invite code
                "invite" => "SYNC_OUTDATED",
                "closed" => "SYNC_CLOSED",
                "slow_down" => "SYNC_SLOW_DOWN",
                "invalid" => "SYNC_INVALID",
                _ => {
                    tracing::warn!(%code, %message, "the sync server refused");
                    "SYNC_FAILED"
                }
            }),
            SyncError::Store(err) => err.into(),
        }
    }
}

fn at_home(ip: IpAddr) -> bool {
    match ip {
        // 100.64.0.0/10 is what Tailscale and the like give out; their tunnel encrypts by itself
        IpAddr::V4(ip) => ip.is_private() || ip.is_loopback() || ip.is_link_local() || (ip.octets()[0] == 100 && ip.octets()[1] & 0xc0 == 64),
        IpAddr::V6(ip) => ip.is_loopback() || ip.is_unique_local() || ip.is_unicast_link_local(),
    }
}

fn is_home(url: &Url) -> bool {
    let Some(host) = url.host_str() else { return false };
    let bare = host.trim_start_matches('[').trim_end_matches(']');
    if let Ok(ip) = bare.parse::<Ipv4Addr>() {
        return at_home(ip.into());
    }
    if let Ok(ip) = bare.parse::<Ipv6Addr>() {
        return at_home(ip.into());
    }
    host == "localhost" || host.ends_with(".local") || host.ends_with(".lan") || host.ends_with(".home.arpa") || !host.contains('.')
}

/// What people type ("192.168.1.5", "music.example.com") as a full address. The password never crosses the internet unencrypted.
pub fn server_url(typed: &str) -> Result<Url, ApiError> {
    let bad = || ApiError::Sync("SYNC_BAD_ADDRESS");
    let typed = typed.trim().trim_end_matches('/');
    let bare = !typed.contains("://");
    let mut url = Url::parse(&if bare { format!("http://{typed}") } else { typed.to_string() }).map_err(|_| bad())?;
    if url.host_str().is_none() || !url.username().is_empty() || url.password().is_some() || url.query().is_some() || url.fragment().is_some() {
        return Err(bad());
    }
    let home = is_home(&url);
    if bare && home && url.port().is_none() {
        url.set_port(Some(DEFAULT_PORT)).map_err(|()| bad())?;
    }
    if bare && !home {
        url.set_scheme("https").map_err(|()| bad())?;
    }
    match url.scheme() {
        "https" => Ok(url),
        "http" if home => Ok(url),
        "http" => Err(ApiError::Sync("SYNC_NEEDS_HTTPS")),
        _ => Err(bad()),
    }
}

async fn ask<T: DeserializeOwned>(state: &AppState, base: &str, method: Method, path: &str, token: Option<&str>, body: Option<&impl Serialize>) -> Result<T, SyncError> {
    let bytes = send(state, base, method, path, token, |request| if let Some(body) = body { request.json(body) } else { request }).await?;
    let bytes = if bytes.is_empty() { b"null".as_slice() } else { &bytes };
    serde_json::from_slice(bytes).map_err(|_| SyncError::NotOurs)
}

type Request = reqwest::RequestBuilder;

async fn send(state: &AppState, base: &str, method: Method, path: &str, token: Option<&str>, fill: impl FnOnce(Request) -> Request) -> Result<Bytes, SyncError> {
    let url = Url::parse(&format!("{}{path}", base.trim_end_matches('/'))).map_err(|err| SyncError::Unreachable(err.to_string()))?;
    // a proxy out in the world cannot reach the computer in the next room
    let client = if is_home(&url) { &state.sync.direct } else { &state.sync.proxied };
    let mut request = client.request(method, url);
    if let Some(token) = token {
        request = request.bearer_auth(token);
    }
    let response = fill(request).send().await.map_err(|err| SyncError::Unreachable(err.without_url().to_string()))?;
    let status = response.status();
    let bytes = response.bytes().await.map_err(|err| SyncError::Unreachable(err.without_url().to_string()))?;
    if status.is_success() {
        return Ok(bytes);
    }
    let Ok(problem) = serde_json::from_slice::<Problem>(&bytes) else {
        if matches!(status.as_u16(), 404 | 405) && ["/v1/account/", "/v1/admin/", "/v1/plays"].iter().any(|known| path.starts_with(known)) {
            return Err(SyncError::Outdated);
        }
        return Err(if status.is_server_error() { SyncError::Unreachable(status.to_string()) } else { SyncError::NotOurs });
    };
    Err(if status.as_u16() == 401 { SyncError::SignedOut } else { SyncError::Refused { code: problem.code, message: problem.message } })
}

const NOTHING: Option<&Value> = None;

fn read_account(conn: &Connection) -> Result<Option<Account>, StoreError> {
    Ok(settings::get(conn, settings::SYNC_ACCOUNT)?.and_then(|value| serde_json::from_value(value).ok()))
}

fn write_account(conn: &Connection, account: &Account) -> Result<(), StoreError> {
    settings::set(conn, settings::SYNC_ACCOUNT, &json!(account))
}

fn read_session(conn: &Connection, secrets: &Secrets) -> Result<Option<(Account, String)>, StoreError> {
    let Some(account) = read_account(conn)? else { return Ok(None) };
    let token = settings::get_secret(conn, secrets, settings::SYNC_TOKEN)?.and_then(|value| value.as_str().map(str::to_string));
    Ok(token.map(|token| (account, token)))
}

pub async fn status(state: &AppState) -> Result<SyncStatus, ApiError> {
    let account = state.data()?.db.call(read_account).await?;
    // the server says so too, but this device may be offline when the plan runs out
    let plan = account.as_ref().and_then(|account| account.plan.clone()).filter(|plan| plan.until.is_none_or(|at| at > now_ms()));
    let (last_sync_at, last_error) = account.as_ref().map_or((None, None), |account| (account.last_sync_at, account.last_error.clone()));
    Ok(SyncStatus {
        account: account.map(|account| SyncAccount {
            url: account.url,
            user: account.user,
            avatar: account.avatar,
            admin: account.admin,
            plan_until: plan.as_ref().and_then(|plan| plan.until),
            plan: plan.map(|plan| plan.tier),
            share_past: account.share.as_ref().is_some_and(|share| share.on && share.past),
            share_plays: account.share.map(|share| share.on),
        }),
        running: state.sync.running.load(Ordering::SeqCst),
        last_sync_at,
        last_error,
        changes: state.sync.changes.load(Ordering::SeqCst),
    })
}

pub async fn sign_in(state: &AppState, form: SyncSignIn) -> Result<SyncStatus, ApiError> {
    let data = state.data()?;
    let url = server_url(&form.url)?.to_string().trim_end_matches('/').to_string();
    let path = if form.create { "/v1/register" } else { "/v1/login" };
    let body = Credentials { user: form.user, password: form.password };
    let session: Session = ask(state, &url, Method::POST, path, None, Some(&body)).await?;
    {
        // a round for the account before this one must not write its marks over the new one's
        let _turn = state.sync.turn.lock().await;
        let secrets = data.secrets.clone();
        let changed = data
            .db
            .call(move |c| {
                let mut changed = false;
                let left: Option<Account> = settings::get(c, settings::SYNC_LEFT)?.and_then(|value| serde_json::from_value(value).ok());
                let away = left.is_some();
                let old = read_account(c)?.or(left);
                // a server's new database gives the same name another library: still the same person's account
                let same = |old: &Account| old.url == url && (old.user.eq_ignore_ascii_case(&session.user) || (!session.library.is_empty() && old.library == session.library));
                let account = match old {
                    // the same account again picks up where it stopped
                    Some(old) if same(&old) => Account { user: session.user, last_error: None, ..old },
                    old => {
                        // somebody else's library is safe on the server and does not mix into this account; a library
                        // that was never signed in, or not saved to the end, moves into it as it is
                        if old.is_some() && away {
                            changed = sync::leave(c, now_ms())?.changed;
                        }
                        sync::forget(c)?;
                        settings::set(c, settings::SYNC_AVATAR, &Value::Null)?;
                        Account { url, user: session.user, library: String::new(), cursor: 0, last_sync_at: None, last_error: None, avatar: None, admin: false, plan: None, share: None }
                    }
                };
                let tx = c.unchecked_transaction()?;
                settings::set(&tx, settings::SYNC_LEFT, &Value::Null)?;
                settings::set_secret(&tx, &secrets, settings::SYNC_TOKEN, &json!(session.token))?;
                write_account(&tx, &account)?;
                tx.commit()?;
                Ok(changed)
            })
            .await?;
        if changed {
            state.sync.changes.fetch_add(1, Ordering::SeqCst);
        }
    }
    state.sync.wake();
    status(state).await
}

pub async fn latest_release(state: &AppState, base: &str) -> Result<Value, ApiError> {
    let url = server_url(base)?.to_string();
    ask(state, &url, Method::GET, "/releases/latest.json", None, NOTHING).await.map_err(Into::into)
}

pub async fn admin_overview(state: &AppState) -> Result<AdminOverview, ApiError> {
    let (account, token) = session(state).await?;
    ask(state, &account.url, Method::GET, "/v1/admin/overview", Some(&token), NOTHING).await.map_err(Into::into)
}

pub async fn admin_details(state: &AppState, id: i64) -> Result<AdminDetails, ApiError> {
    let (account, token) = session(state).await?;
    ask(state, &account.url, Method::GET, &format!("/v1/admin/users/{id}"), Some(&token), NOTHING).await.map_err(Into::into)
}

pub async fn admin_ban(state: &AppState, id: i64, ban: Ban) -> Result<(), ApiError> {
    let (account, token) = session(state).await?;
    Ok(ask::<()>(state, &account.url, Method::PUT, &format!("/v1/admin/users/{id}/ban"), Some(&token), Some(&ban)).await?)
}

pub async fn admin_plan(state: &AppState, id: i64, grant: Grant) -> Result<(), ApiError> {
    let (account, token) = session(state).await?;
    Ok(ask::<()>(state, &account.url, Method::PUT, &format!("/v1/admin/users/{id}/plan"), Some(&token), Some(&grant)).await?)
}

pub async fn admin_delete(state: &AppState, id: i64) -> Result<(), ApiError> {
    let (account, token) = session(state).await?;
    Ok(ask::<()>(state, &account.url, Method::DELETE, &format!("/v1/admin/users/{id}"), Some(&token), NOTHING).await?)
}

/// The session of the account signed in now.
async fn session(state: &AppState) -> Result<(Account, String), ApiError> {
    let data = state.data()?;
    let secrets = data.secrets.clone();
    data.db.call(move |c| read_session(c, &secrets)).await?.ok_or(ApiError::Sync("SYNC_SIGNED_OUT"))
}

/// What the server answered about the name and the picture, and the picture's bytes when they changed.
async fn take_profile(state: &AppState, profile: Profile, picture: Option<Bytes>) -> Result<(), ApiError> {
    state
        .data()?
        .db
        .call(move |c| {
            let Some(mut account) = read_account(c)? else { return Ok(()) };
            (account.user, account.avatar, account.admin, account.plan) = (profile.user, profile.avatar, profile.admin, profile.plan);
            let tx = c.unchecked_transaction()?;
            if account.avatar.is_none() {
                settings::set(&tx, settings::SYNC_AVATAR, &Value::Null)?;
            } else if let Some(bytes) = picture {
                settings::set(&tx, settings::SYNC_AVATAR, &json!(base64_encode(&bytes)))?;
            }
            write_account(&tx, &account)?;
            tx.commit()?;
            Ok(())
        })
        .await?;
    Ok(())
}

pub async fn rename(state: &AppState, user: String) -> Result<SyncStatus, ApiError> {
    // a round going on would write the old name back
    let _turn = state.sync.turn.lock().await;
    let (account, token) = session(state).await?;
    let profile = ask(state, &account.url, Method::PUT, "/v1/account/name", Some(&token), Some(&Rename { user })).await?;
    take_profile(state, profile, None).await?;
    status(state).await
}

pub async fn change_password(state: &AppState, current: String, password: String) -> Result<(), ApiError> {
    let (account, token) = session(state).await?;
    Ok(ask::<()>(state, &account.url, Method::PUT, "/v1/account/password", Some(&token), Some(&NewPassword { current, password })).await?)
}

pub async fn set_avatar(state: &AppState, bytes: Bytes) -> Result<SyncStatus, ApiError> {
    if bytes.len() > MAX_AVATAR_BYTES {
        return Err(ApiError::TooLarge);
    }
    picture_mime(&bytes).ok_or_else(|| ApiError::Invalid("body is not a JPEG, PNG or WebP image".into()))?;
    let _turn = state.sync.turn.lock().await;
    let (account, token) = session(state).await?;
    let picture = bytes.clone();
    let answer = send(state, &account.url, Method::PUT, "/v1/account/avatar", Some(&token), |request| request.body(picture)).await?;
    let profile = serde_json::from_slice(&answer).map_err(|_| SyncError::NotOurs)?;
    take_profile(state, profile, Some(bytes)).await?;
    status(state).await
}

pub async fn remove_avatar(state: &AppState) -> Result<SyncStatus, ApiError> {
    let _turn = state.sync.turn.lock().await;
    let (account, token) = session(state).await?;
    let profile = ask(state, &account.url, Method::DELETE, "/v1/account/avatar", Some(&token), NOTHING).await?;
    take_profile(state, profile, None).await?;
    status(state).await
}

pub async fn avatar(state: &AppState) -> Result<Option<(&'static str, Vec<u8>)>, ApiError> {
    let kept = state.data()?.db.call(|c| settings::get(c, settings::SYNC_AVATAR)).await?;
    let bytes = kept.as_ref().and_then(Value::as_str).and_then(base64_decode);
    Ok(bytes.and_then(|bytes| picture_mime(&bytes).map(|mime| (mime, bytes))))
}

/// The library stays on this device and on the server.
pub async fn sign_out(state: &AppState) -> Result<SyncStatus, ApiError> {
    let data = state.data()?;
    // only a library the server has to the last song may make room for another account later
    let safe = matches!(tokio::time::timeout(LAST_WORDS, sync_now(state)).await, Ok(Ok(())));
    let _turn = state.sync.turn.lock().await;
    let secrets = data.secrets.clone();
    // a sealed token the keyring no longer opens must not keep anybody signed in
    let session = data.db.call(move |c| read_session(c, &secrets)).await.ok().flatten();
    data.db
        .call(move |c| {
            let tx = c.unchecked_transaction()?;
            if let Some(account) = read_account(&tx)? {
                settings::set(&tx, settings::SYNC_LEFT, &if safe { json!(account) } else { Value::Null })?;
                if !safe {
                    sync::forget(&tx)?;
                }
            }
            settings::set(&tx, settings::SYNC_TOKEN, &Value::Null)?;
            settings::set(&tx, settings::SYNC_ACCOUNT, &Value::Null)?;
            tx.commit()?;
            Ok(())
        })
        .await?;
    if let Some((account, token)) = session {
        let state = state.clone();
        tokio::spawn(async move {
            let _ = ask::<Value>(&state, &account.url, Method::POST, "/v1/logout", Some(&token), NOTHING).await;
        });
    }
    status(state).await
}

pub async fn sync_now(state: &AppState) -> Result<(), SyncError> {
    let _turn = state.sync.turn.lock().await;
    let Ok(data) = state.data() else { return Ok(()) };
    let secrets = data.secrets.clone();
    let Some((account, token)) = data.db.call(move |c| read_session(c, &secrets)).await? else { return Ok(()) };
    if account.last_error.as_deref() == Some("signed_out") {
        return Err(SyncError::SignedOut);
    }
    let _running = Running::new(&state.sync.running);
    let mut result = rounds(state, &data, account, &token).await;
    if result.is_ok() {
        let mut plays = send_plays(state, &data, &token).await;
        if plays.is_ok() {
            plays = read_plays(state, &data, &token).await;
        }
        result = match plays {
            // the library is what matters: a server that does not take plays is no trouble with the sync
            Err(SyncError::Outdated | SyncError::Refused { .. } | SyncError::NotOurs) => Ok(()),
            sent => sent,
        };
    }
    let error = result.as_ref().err().map(SyncError::code);
    let noted = data
        .db
        .call(move |c| {
            let Some(mut account) = read_account(c)? else { return Ok(()) };
            if account.last_error.as_deref() == error && account.last_sync_at.is_some_and(|at| (0..NOTE_EVERY_MS).contains(&(now_ms() - at))) {
                return Ok(());
            }
            account.last_error = error.map(str::to_string);
            if error.is_none() {
                account.last_sync_at = Some(now_ms());
            }
            write_account(c, &account)
        })
        .await;
    noted?;
    result
}

/// Changes what the listener answered, if there still is an answer.
async fn change_share(data: &Unlocked, change: impl FnOnce(&mut Share) + Send + 'static) -> Result<(), StoreError> {
    data.db
        .call(move |c| {
            let Some(mut account) = read_account(c)? else { return Ok(()) };
            if let Some(share) = &mut account.share {
                change(share);
            }
            write_account(c, &account)
        })
        .await
}

/// A part of the history was taken off on this device: the server and the other devices follow.
pub fn removed_here(conn: &Connection, range: Option<(i64, i64)>) -> Result<(), StoreError> {
    let Some(mut account) = read_account(conn)? else { return Ok(()) };
    let Some(share) = account.share.as_mut().filter(|share| share.on) else { return Ok(()) };
    let (from, to) = nuvo_store::listening::day_bounds(range);
    share.removed.push(Removed { from, to, at: now_ms() });
    write_account(conn, &account)
}

async fn send_removed(state: &AppState, data: &Unlocked, token: &str) -> Result<(), SyncError> {
    loop {
        let next = data.db.call(|c| Ok(read_account(c)?.and_then(|account| Some((account.url, account.share.filter(|share| share.on)?.removed.into_iter().next()?))))).await?;
        let Some((url, part)) = next else { return Ok(()) };
        ask::<()>(state, &url, Method::POST, "/v1/plays/remove", Some(token), Some(&part)).await?;
        change_share(data, move |share| share.removed.retain(|other| *other != part)).await?;
    }
}

/// What the account's other devices played comes into the history here.
async fn read_plays(state: &AppState, data: &Unlocked, token: &str) -> Result<(), SyncError> {
    loop {
        let Some((url, read)) = data.db.call(|c| Ok(read_account(c)?.and_then(|account| Some((account.url, account.share.filter(|share| share.on)?.read))))).await? else {
            return Ok(());
        };
        let latest = state.sync.plays.load(Ordering::SeqCst);
        if latest < 0 || latest == read {
            return Ok(());
        }
        // a server put back from an older copy numbers on from an earlier place
        let read = if latest < read { 0 } else { read };
        let page: PlaysPage = ask(state, &url, Method::GET, &format!("/v1/plays?after={read}"), Some(token), NOTHING).await?;
        let more = page.more;
        state.sync.plays.store(page.latest, Ordering::SeqCst);
        let heard = data
            .db
            .call(move |c| {
                let all_sent = |c: &Connection| Ok::<_, StoreError>(read_account(c)?.and_then(|account| account.share).is_some_and(|share| share.sent == sync::last_play(c).unwrap_or(-1)));
                let sent = all_sent(c)?;
                let heard = sync::merge_plays(c, &page, now_ms())?;
                let Some(mut account) = read_account(c)? else { return Ok(heard) };
                if let Some(share) = &mut account.share {
                    share.read = page.seq;
                    // what just came from the server does not go back to it
                    if sent {
                        share.sent = sync::last_play(c)?;
                    }
                }
                write_account(c, &account)?;
                Ok(heard)
            })
            .await?;
        if heard.removed > 0 {
            *data.history.lock().unwrap_or_else(std::sync::PoisonError::into_inner) = nuvo_store::listening::History::default();
        }
        if heard.removed > 0 || heard.added > 0 {
            state.sync.changes.fetch_add(1, Ordering::SeqCst);
        }
        if !more {
            return Ok(());
        }
    }
}

async fn send_plays(state: &AppState, data: &Unlocked, token: &str) -> Result<(), SyncError> {
    match send_removed(state, data, token).await {
        Ok(()) | Err(SyncError::Outdated) => {}
        failed => return failed,
    }
    loop {
        let read = data
            .db
            .call(|c| {
                let Some(Account { url, share: Some(Share { on: true, since, sent, .. }), .. }) = read_account(c)? else { return Ok(None) };
                let (plays, last) = sync::plays_after(c, sent, since)?;
                Ok((last != sent).then_some((url, plays, last)))
            })
            .await?;
        let Some((url, plays, last)) = read else { return Ok(()) };
        if !plays.plays.is_empty() {
            ask::<()>(state, &url, Method::POST, "/v1/plays", Some(token), Some(&plays)).await?;
        }
        change_share(data, move |share| share.sent = last).await?;
    }
}

/// Turning it off also takes what was sent back from the server; without the server's word it stays on.
/// `past` adds what this device played before the answer.
pub async fn share_plays(state: &AppState, on: bool, past: bool) -> Result<SyncStatus, ApiError> {
    {
        let _turn = state.sync.turn.lock().await;
        let (account, token) = session(state).await?;
        let was = account.share.as_ref().is_some_and(|share| share.on);
        if was && !on {
            ask::<()>(state, &account.url, Method::DELETE, "/v1/plays", Some(&token), NOTHING).await?;
        }
        if account.share.is_none() || was != on {
            state
                .data()?
                .db
                .call(move |c| {
                    let Some(mut account) = read_account(c)? else { return Ok(()) };
                    account.share = Some(Share { on, since: now_ms(), sent: sync::last_play(c)?, read: 0, past: false, removed: Vec::new() });
                    write_account(c, &account)
                })
                .await?;
        }
        if on && past {
            let data = state.data()?;
            change_share(&data, |share| (share.since, share.sent, share.past) = (0, 0, true)).await?;
        }
    }
    status(state).await
}

/// Down again also when signing out stops waiting in the middle of a round.
struct Running<'a>(&'a AtomicBool);

impl<'a> Running<'a> {
    fn new(flag: &'a AtomicBool) -> Self {
        flag.store(true, Ordering::SeqCst);
        Self(flag)
    }
}

impl Drop for Running<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::SeqCst);
    }
}

async fn rounds(state: &AppState, data: &Unlocked, mut account: Account, token: &str) -> Result<(), SyncError> {
    let mut conflicts = 0;
    loop {
        pull(state, data, &mut account, token).await?;
        let batch = {
            let taste = state.sync.taste.load(Ordering::SeqCst);
            data.db.call(move |c| sync::pending(c, taste)).await?
        };
        if batch.changes.is_empty() {
            return Ok(());
        }
        let body = Push { changes: batch.changes.clone() };
        let answer: Pushed = ask(state, &account.url, Method::POST, "/v1/records", Some(token), Some(&body)).await?;
        let more = batch.more;
        let clean = answer.conflicts.is_empty();
        // nobody else wrote in between: what comes after the cursor is what was just sent
        if clean && answer.before == account.cursor {
            account.cursor = answer.latest;
        }
        let gone: Vec<String> = answer.conflicts.iter().filter(|record| record.seq == 0).map(|record| record.key.clone()).collect();
        // A re-added like can conflict with a deletion already behind our cursor.
        // Pull will never return that tombstone again. Merge the server's reply
        // in place, leaving newer changes to the normal ordered pull.
        let stale: Vec<Record> = answer.conflicts.into_iter().filter(|r| r.seq > 0 && r.seq <= account.cursor).collect();
        let (accepted, mut saved): (Vec<Accepted>, Account) = (answer.accepted, account.clone());
        let (next, changed) = data.db
            .call(move |c| {
                sync::accepted(c, &batch, &accepted)?;
                sync::unknown(c, &gone)?;
                let mut changed = false;
                if !stale.is_empty() {
                    let merged = sync::merge(c, stale, now_ms())?;
                    if merged.again {
                        saved.cursor = 0;
                    }
                    changed = merged.changed;
                }
                write_account(c, &saved)?;
                Ok((saved, changed))
            })
            .await?;
        account = next;
        if changed {
            state.sync.changes.fetch_add(1, Ordering::SeqCst);
        }
        if clean && !more {
            return Ok(());
        }
        if !clean {
            conflicts += 1;
            if conflicts == MAX_ROUNDS {
                return Err(SyncError::Refused { code: "busy".into(), message: "the library keeps changing".into() });
            }
        }
    }
}

async fn pull(state: &AppState, data: &Unlocked, account: &mut Account, token: &str) -> Result<(), SyncError> {
    // at most: read, start over because the server's data is another one, start over because a deleted playlist came back
    for _ in 0..4 {
        let (mut records, mut cursor): (Vec<Record>, i64) = (Vec::new(), account.cursor);
        let (library, latest, profile) = loop {
            let page: Page = ask(state, &account.url, Method::GET, &format!("/v1/records?after={cursor}"), Some(token), NOTHING).await?;
            state.sync.plays.store(page.plays.unwrap_or(-1), Ordering::SeqCst);
            state.sync.taste.store(page.taste, Ordering::SeqCst);
            cursor = page.records.last().map_or(cursor, |record| record.seq);
            records.extend(page.records);
            if !page.more {
                break (page.library, page.latest, page.profile);
            }
        };
        // a new server, or one put back from an older copy: compare both sides from scratch, nothing is deleted
        let fresh = account.library != library;
        if fresh || latest < account.cursor {
            let first = account.library.is_empty() && account.cursor == 0;
            account.library = library;
            if !first {
                account.cursor = 0;
                let saved = account.clone();
                data.db
                    .call(move |c| {
                        sync::forget(c)?;
                        write_account(c, &saved)
                    })
                    .await?;
                continue;
            }
        }
        if let Some(profile) = profile
            && (profile.user != account.user || profile.avatar != account.avatar || profile.admin != account.admin || profile.plan != account.plan)
        {
            follow_profile(state, account, token, profile).await?;
        } else if records.is_empty() && cursor == account.cursor && !fresh {
            return Ok(());
        }
        let mut saved = Account { cursor, ..account.clone() };
        let (merged, saved) = data
            .db
            .call(move |c| {
                let merged = sync::merge(c, records, now_ms())?;
                if merged.again {
                    saved.cursor = 0;
                }
                write_account(c, &saved)?;
                Ok((merged, saved))
            })
            .await?;
        *account = saved;
        if merged.changed {
            state.sync.changes.fetch_add(1, Ordering::SeqCst);
        }
        if !merged.again {
            return Ok(());
        }
    }
    Ok(())
}

/// Another device changed the name or the picture. A picture that does not arrive is asked for again with the next look.
async fn follow_profile(state: &AppState, account: &mut Account, token: &str, profile: Profile) -> Result<(), SyncError> {
    account.user.clone_from(&profile.user);
    account.admin = profile.admin;
    account.plan.clone_from(&profile.plan);
    if profile.avatar == account.avatar {
        return Ok(());
    }
    let picture = match &profile.avatar {
        None => Value::Null,
        Some(_) => match send(state, &account.url, Method::GET, "/v1/account/avatar", Some(token), |request| request).await {
            Ok(bytes) if bytes.len() <= MAX_AVATAR_BYTES && picture_mime(&bytes).is_some() => json!(base64_encode(&bytes)),
            _ => return Ok(()),
        },
    };
    state.data().map_err(|_| SyncError::SignedOut)?.db.call(move |c| settings::set(c, settings::SYNC_AVATAR, &picture)).await?;
    account.avatar = profile.avatar;
    Ok(())
}

pub fn spawn(state: AppState) {
    tokio::spawn(async move {
        loop {
            if !state.is_starting()
                && !state.sync.paused.load(Ordering::SeqCst)
                && let Err(err) = sync_now(&state).await
                && !matches!(err, SyncError::SignedOut)
            {
                tracing::warn!(?err, "sync failed");
            }
            state.sync.rest().await;
        }
    });
}

/// Routes whose success changes what is synced.
pub fn is_library_write(method: &axum::http::Method, path: &str) -> bool {
    method != axum::http::Method::GET && ["/v1/me/library", "/v1/me/playlists", "/v1/recs/starters"].iter().any(|prefix| path.starts_with(prefix))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn addresses_as_people_type_them() {
        let url = |typed: &str| server_url(typed).map(|url| url.to_string()).map_err(|err| match err {
            ApiError::Sync(code) => code.to_string(),
            other => format!("{other:?}"),
        });
        assert_eq!(url("192.168.1.5").unwrap(), "http://192.168.1.5:4747/");
        assert_eq!(url(" http://192.168.1.5:80/ ").unwrap(), "http://192.168.1.5/");
        assert_eq!(url("mypc:5000").unwrap(), "http://mypc:5000/");
        assert_eq!(url("100.100.1.2").unwrap(), "http://100.100.1.2:4747/");
        assert_eq!(url("music.example.com").unwrap(), "https://music.example.com/");
        assert_eq!(url("https://example.com/nuvo").unwrap(), "https://example.com/nuvo");
        assert_eq!(url("http://music.example.com").unwrap_err(), "SYNC_NEEDS_HTTPS");
        assert_eq!(url("http://8.8.8.8:4747").unwrap_err(), "SYNC_NEEDS_HTTPS");
        for bad in ["", "ftp://192.168.1.5", "http://a:b@192.168.1.5", "https://example.com/?a=1"] {
            assert_eq!(url(bad).unwrap_err(), "SYNC_BAD_ADDRESS", "{bad}");
        }
    }
}
