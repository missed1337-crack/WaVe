//! The website's server: the page itself, and `/core/…` for the visitor's own core.

use std::net::SocketAddr;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use axum::body::{Body, to_bytes};
use axum::extract::{Request, State};
use axum::http::header::{self, HeaderMap, HeaderValue};
use axum::http::{Method, StatusCode, Uri};
use axum::response::{IntoResponse, Response};
use axum::{Json, Router};
use futures::{StreamExt, TryStreamExt};
use nuvo_core::gateway::{is_main_only, percent_decode};
use serde_json::{Value, json};
use tokio::io::AsyncWriteExt;
use tower::ServiceExt;

use crate::archive;
use crate::site;
use crate::visitors::{Refusal, Visitor, Visitors};

const COOKIE: &str = "__Host-wave";
const COOKIE_DAYS: u32 = 390;
const MAX_SONG_BYTES: u64 = 300 * 1024 * 1024;
const MAX_JSON_BYTES: usize = 1024 * 1024;
const MAX_SCRIPT_BYTES: usize = 4_000_000;
const SCRIPT_HOSTS: [&str; 2] = ["www.google.com", "www.gstatic.com"];
/// Added by the proxy in front; no service has to know who listens.
const OURS: [&str; 9] = ["x-forwarded-for", "x-forwarded-host", "x-forwarded-proto", "x-forwarded-port", "x-real-ip", "x-wave-client", "forwarded", "via", "x-nuvo-native"];

struct Site {
    visitors: Visitors,
    files: PathBuf,
    /// The page's own addresses: a domain may stand beside the first one.
    origins: Vec<String>,
    /// The one account server visitors may sign in to.
    sync: String,
    web: reqwest::Client,
}

pub async fn run() -> Result<(), String> {
    let get = |name: &str| std::env::var(name).ok().filter(|value| !value.is_empty());
    let need = |name: &str| get(name).ok_or_else(|| format!("{name} is not set"));
    let listen: SocketAddr = get("WAVE_LISTEN").unwrap_or_else(|| "127.0.0.1:4769".into()).parse().map_err(|_| "WAVE_LISTEN is not an address")?;
    let data = PathBuf::from(need("WAVE_DATA")?);
    let sockets = get("WAVE_SOCKETS").map_or_else(|| data.join("run"), PathBuf::from);
    let site = Arc::new(Site {
        visitors: Visitors::new(data.join("visitors"), sockets).map_err(|err| format!("the data folder: {err}"))?,
        files: need("WAVE_SITE")?.into(),
        origins: addresses(&need("WAVE_ORIGIN")?),
        sync: get("WAVE_SYNC").unwrap_or_default().trim_end_matches('/').to_string(),
        web: reqwest::Client::builder().redirect(reqwest::redirect::Policy::none()).timeout(Duration::from_secs(20)).build().map_err(|err| err.to_string())?,
    });
    let listener = tokio::net::TcpListener::bind(listen).await.map_err(|err| format!("{listen}: {err}"))?;
    let tidy = site.clone();
    tokio::spawn(async move { tidy.visitors.tidy().await });
    println!("wave-web on {listen}");
    let app = Router::new().fallback(handle).with_state(site.clone());
    // a page that keeps its connection open does not hold a restart back
    tokio::select! {
        result = async { axum::serve(listener, app).await } => result.map_err(|err| err.to_string())?,
        () = told_to_stop() => {}
    }
    site.visitors.close().await;
    Ok(())
}

fn addresses(list: &str) -> Vec<String> {
    list.split(',').map(|one| one.trim().trim_end_matches('/').to_string()).filter(|one| !one.is_empty()).collect()
}

async fn told_to_stop() {
    #[cfg(unix)]
    {
        let mut term = tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()).expect("SIGTERM handler");
        tokio::select! {
            _ = term.recv() => {}
            _ = tokio::signal::ctrl_c() => {}
        }
    }
    #[cfg(not(unix))]
    let _ = tokio::signal::ctrl_c().await;
}

fn refused(status: StatusCode, code: &str, message: &str) -> Response {
    (status, Json(json!({ "message": message, "code": code, "reqId": "" }))).into_response()
}

fn text(headers: &HeaderMap, name: &str) -> String {
    headers.get(name).and_then(|value| value.to_str().ok()).unwrap_or_default().to_string()
}

fn key_in(headers: &HeaderMap) -> Option<String> {
    headers
        .get_all(header::COOKIE)
        .iter()
        .filter_map(|value| value.to_str().ok())
        .flat_map(|value| value.split(';'))
        .filter_map(|pair| pair.trim().split_once('='))
        .find(|(name, _)| *name == COOKIE)
        .map(|(_, value)| value.to_string())
}

/// Another site may neither read nor write here in the visitor's name.
fn from_our_page(headers: &HeaderMap, origins: &[String]) -> bool {
    let sender = text(headers, "origin");
    let relation = text(headers, "sec-fetch-site");
    (sender.is_empty() || origins.contains(&sender)) && matches!(relation.as_str(), "" | "same-origin" | "none")
}

async fn handle(State(site): State<Arc<Site>>, request: Request) -> Response {
    let path = request.uri().path().to_string();
    if let Some(rest) = path.strip_prefix("/core/") {
        return api(&site, &format!("/{rest}"), request).await;
    }
    match *request.method() {
        Method::GET | Method::HEAD => site::serve(&site.files, &path, &site.origins).await,
        _ => StatusCode::METHOD_NOT_ALLOWED.into_response(),
    }
}

fn no(refusal: &Refusal) -> Response {
    match refusal {
        Refusal::Unknown => refused(StatusCode::UNAUTHORIZED, "NO_VISITOR", "open the page again"),
        Refusal::TooMany => refused(StatusCode::TOO_MANY_REQUESTS, "BUSY", "too many visitors right now"),
        Refusal::NoRoom => refused(StatusCode::INSUFFICIENT_STORAGE, "NO_ROOM", "the server's disk is full"),
        Refusal::Failed => refused(StatusCode::SERVICE_UNAVAILABLE, "CORE_UNAVAILABLE", "the player did not start"),
    }
}

async fn api(site: &Site, path: &str, request: Request) -> Response {
    if !from_our_page(request.headers(), &site.origins) {
        return StatusCode::FORBIDDEN.into_response();
    }
    let key = key_in(request.headers());
    if path == "/open" {
        if request.method() != Method::POST {
            return StatusCode::METHOD_NOT_ALLOWED.into_response();
        }
        return open(site, key, &text(request.headers(), "x-wave-client")).await;
    }
    let visitor = match site.visitors.find(key.as_deref().unwrap_or_default()).await {
        Ok(visitor) => visitor,
        Err(refusal) => return no(&refusal),
    };
    if request.method() == Method::GET
        && let Some(dir) = path.strip_prefix("/shell/archive/")
    {
        let job = asked(request.uri(), "job");
        let Some(dir) = saved_dir(&visitor, dir) else { return StatusCode::NOT_FOUND.into_response() };
        return match archive::open(visitor, dir, job).await {
            Some(body) => ([(header::CONTENT_TYPE, "application/zip"), (header::CONTENT_DISPOSITION, "attachment"), (header::CACHE_CONTROL, "no-store")], body).into_response(),
            None => StatusCode::NOT_FOUND.into_response(),
        };
    }
    route(site, &visitor, path, request).await
}

async fn open(site: &Site, key: Option<String>, from: &str) -> Response {
    if let Some(key) = key {
        match site.visitors.find(&key).await {
            Ok(_) => return entered(&key),
            Err(Refusal::Unknown) => {}
            Err(refusal) => return no(&refusal),
        }
    }
    let key = match site.visitors.welcome(from) {
        Ok(key) => key,
        Err(refusal) => return no(&refusal),
    };
    match site.visitors.find(&key).await {
        Ok(_) => entered(&key),
        Err(refusal) => no(&refusal),
    }
}

fn entered(key: &str) -> Response {
    let cookie = format!("{COOKIE}={key}; Path=/; Max-Age={}; Secure; HttpOnly; SameSite=Strict", COOKIE_DAYS * 24 * 3600);
    (StatusCode::NO_CONTENT, [(header::SET_COOKIE, cookie)]).into_response()
}

async fn json_of(body: Body) -> Option<Value> {
    serde_json::from_slice(&to_bytes(body, MAX_JSON_BYTES).await.ok()?).ok()
}

/// Requests that keep something on the server's disk.
fn stores(method: &Method, path: &str) -> bool {
    matches!(*method, Method::POST | Method::PUT) && (path.starts_with("/v1/cache/") || path.starts_with("/shell/") || path.ends_with("/cover"))
}

async fn route(site: &Site, visitor: &Visitor, path: &str, mut request: Request) -> Response {
    // the rules below read the same path the core will
    let Some(plain) = percent_decode(path).map(|path| path.to_lowercase()) else { return StatusCode::BAD_REQUEST.into_response() };
    if is_main_only(path) || plain.starts_with("/v1/lyrics/translat") || plain.starts_with("/v1/system/tools") || plain.starts_with("/shell/proxy") {
        return refused(StatusCode::FORBIDDEN, "FORBIDDEN_PATH", "not available on the website");
    }
    let method = request.method().clone();
    if stores(&method, &plain) && !visitor.has_room().await {
        return refused(StatusCode::INSUFFICIENT_STORAGE, "NO_ROOM", "the space on the site is used up");
    }
    let parts: Vec<&str> = plain.trim_start_matches('/').split('/').collect();
    match (&method, parts.as_slice()) {
        (&Method::PUT, ["v1", "sync", "account"]) => {
            let (head, body) = request.into_parts();
            let Some(form) = json_of(body).await else { return StatusCode::BAD_REQUEST.into_response() };
            if form["url"].as_str().map(|url| url.trim_end_matches('/')) != Some(&site.sync) {
                return refused(StatusCode::FORBIDDEN, "OTHER_SERVER", "the website signs in to its own server only");
            }
            request = with_json(head, &form);
        }
        (&Method::PATCH, ["v1", "cache", "settings"]) => {
            let (head, body) = request.into_parts();
            let Some(mut form) = json_of(body).await else { return StatusCode::BAD_REQUEST.into_response() };
            for field in ["limitBytes", "coversLimitBytes"] {
                if let Some(limit) = form[field].as_i64() {
                    form[field] = json!(if limit <= 0 { visitor.cache_bytes } else { limit.min(visitor.cache_bytes) });
                }
            }
            request = with_json(head, &form);
        }
        (&Method::GET, ["v1", "local", "roots"]) => return roots(visitor).await,
        (&Method::DELETE, ["v1", "local", "roots", id]) => return drop_song(visitor, id).await,
        (&Method::POST, ["shell", "music"]) => return add_song(visitor, request).await,
        (&Method::POST, ["shell", "export"]) => return export(visitor, request).await,
        (&Method::GET, ["shell", "document"]) => return document(visitor, request.uri()).await,
        (&Method::GET, ["shell", "script"]) => return script(site, request.uri()).await,
        (&Method::GET, ["shell", "saved", dir]) => return saved_list(visitor, dir).await,
        (&Method::GET, ["shell", "saved", dir, _]) => {
            let name = path.rsplit('/').next().and_then(percent_decode).unwrap_or_default();
            return saved_file(visitor, dir, &name).await;
        }
        _ => {}
    }
    to_page(visitor, path, request).await
}

fn with_json(mut head: axum::http::request::Parts, form: &Value) -> Request {
    head.headers.remove(header::CONTENT_LENGTH);
    head.headers.insert(header::CONTENT_TYPE, HeaderValue::from_static("application/json"));
    Request::from_parts(head, Body::from(form.to_string()))
}

/// The same door the Android page has, with the cookie it expects.
async fn to_page(visitor: &Visitor, path: &str, request: Request) -> Response {
    let (mut head, body) = request.into_parts();
    let query = head.uri.query().map(|query| format!("?{query}")).unwrap_or_default();
    let Ok(uri) = format!("{path}{query}").parse::<Uri>() else { return StatusCode::BAD_REQUEST.into_response() };
    head.uri = uri;
    for name in OURS.iter().chain(&["origin", "cookie"]) {
        head.headers.remove(*name);
    }
    head.headers.insert(header::HOST, HeaderValue::from_static("127.0.0.1:0"));
    let Ok(cookie) = HeaderValue::from_str(&format!("{}={}", nuvo_core::gateway::COOKIE, visitor.page_key)) else { return StatusCode::BAD_REQUEST.into_response() };
    head.headers.insert(header::COOKIE, cookie);
    let Ok(mut response) = visitor.page.clone().oneshot(Request::from_parts(head, body)).await;
    let moved = text(response.headers(), "location");
    if moved.starts_with("/x/")
        && let Ok(target) = HeaderValue::from_str(&format!("/core{moved}"))
    {
        response.headers_mut().insert(header::LOCATION, target);
    }
    // whatever a service answers is data here, never a page of ours
    response.headers_mut().insert(header::X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff"));
    response.headers_mut().insert(header::CONTENT_SECURITY_POLICY, HeaderValue::from_static("default-src 'none'; sandbox"));
    response.headers_mut().remove("service-worker-allowed");
    response
}

pub fn clean_name(name: &str) -> String {
    let clean: String = name.chars().map(|c| if c.is_control() || "/\\:*?\"<>|".contains(c) { '_' } else { c }).collect();
    let clean = clean.trim_matches(|c: char| c == '.' || c.is_whitespace());
    let skip = clean.chars().count().saturating_sub(100);
    clean.chars().skip(skip).collect()
}

fn free_file(dir: &Path, name: &str) -> PathBuf {
    std::iter::once(dir.join(name)).chain((2..).map(|n| dir.join(format!("{n} {name}")))).find(|file| !file.exists()).expect("an endless list")
}

/// A song from the visitor's device; the core plays it from their folder here.
async fn add_song(visitor: &Visitor, request: Request) -> Response {
    let name = percent_decode(&text(request.headers(), "x-nuvo-name")).map(|name| clean_name(&name)).filter(|name| !name.is_empty()).unwrap_or_else(|| "song.mp3".into());
    let music = visitor.music();
    let receive = async {
        let wrong = |_| (StatusCode::INSUFFICIENT_STORAGE, "the song was not saved", None);
        tokio::fs::create_dir_all(&music).await.map_err(wrong)?;
        let file = free_file(&music, &name);
        let mut out = tokio::fs::File::create(&file).await.map_err(wrong)?;
        let mut size = 0;
        let mut chunks = request.into_body().into_data_stream();
        while let Some(chunk) = chunks.next().await {
            let Ok(chunk) = chunk else { return Err((StatusCode::BAD_REQUEST, "the upload broke off", Some(file.clone()))) };
            size += chunk.len() as u64;
            if size > MAX_SONG_BYTES {
                return Err((StatusCode::PAYLOAD_TOO_LARGE, "the file is too large", Some(file.clone())));
            }
            out.write_all(&chunk).await.map_err(wrong)?;
        }
        out.flush().await.map_err(wrong)?;
        Ok(file)
    };
    let file = match receive.await {
        Ok(file) => file,
        Err((status, message, file)) => {
            if let Some(file) = file {
                let _ = tokio::fs::remove_file(file).await;
            }
            return refused(status, "UPLOAD", message);
        }
    };
    match visitor.json(reqwest::Method::POST, "/v1/fs/local/roots", &json!({ "path": file })).await {
        Ok((202, _)) => StatusCode::CREATED.into_response(),
        answer => {
            let _ = tokio::fs::remove_file(&file).await;
            let message = answer.ok().and_then(|(_, body)| body["message"].as_str().map(str::to_string)).unwrap_or_else(|| "not a song".into());
            refused(StatusCode::UNPROCESSABLE_ENTITY, "NOT_A_SONG", &message)
        }
    }
}

async fn read_roots(visitor: &Visitor) -> Option<Value> {
    visitor.ask(reqwest::Method::GET, "/v1/local/roots").send().await.ok()?.json().await.ok()
}

/// The visitor sees the names of their files, not where the server keeps them.
async fn roots(visitor: &Visitor) -> Response {
    let Some(mut answer) = read_roots(visitor).await else { return no(&Refusal::Failed) };
    for item in answer["items"].as_array_mut().into_iter().flatten() {
        let name = item["path"].as_str().and_then(|path| Path::new(path).file_name()).and_then(|name| name.to_str()).unwrap_or_default().to_string();
        item["path"] = json!(name);
    }
    Json(answer).into_response()
}

async fn drop_song(visitor: &Visitor, id: &str) -> Response {
    let Ok(id) = id.parse::<i64>() else { return StatusCode::BAD_REQUEST.into_response() };
    let known = read_roots(visitor).await.unwrap_or_default();
    let file = known["items"].as_array().into_iter().flatten().find(|item| item["id"] == id).and_then(|item| item["path"].as_str()).map(PathBuf::from);
    let answer = visitor.ask(reqwest::Method::DELETE, &format!("/v1/local/roots/{id}")).send().await;
    if !answer.is_ok_and(|answer| answer.status().is_success()) {
        return no(&Refusal::Failed);
    }
    if let Some(file) = file.filter(|file| file.parent() == Some(&visitor.music())) {
        let _ = tokio::fs::remove_file(file).await;
    }
    StatusCode::NO_CONTENT.into_response()
}

/// Starts a save; the page fetches the files when the core has them all.
async fn export(visitor: &Visitor, request: Request) -> Response {
    let Some(mut form) = json_of(request.into_body()).await.filter(Value::is_object) else { return StatusCode::BAD_REQUEST.into_response() };
    let name = nuvo_store::new_id();
    let dir = visitor.saved().join(&name);
    if tokio::fs::create_dir_all(&dir).await.is_err() {
        return refused(StatusCode::INSUFFICIENT_STORAGE, "NO_ROOM", "the folder was not made");
    }
    form["dir"] = json!(dir);
    match visitor.json(reqwest::Method::POST, "/v1/fs/downloads", &form).await {
        Ok((202, job)) => Json(json!({ "jobId": job["id"], "dir": name, "total": job["total"] })).into_response(),
        Ok((_, answer)) => Json(json!({ "error": answer["message"].as_str().unwrap_or("not saved") })).into_response(),
        Err(_) => no(&Refusal::Failed),
    }
}

fn saved_dir(visitor: &Visitor, dir: &str) -> Option<PathBuf> {
    let known = dir == "clips" || dir.len() == 36 && dir.bytes().all(|byte| byte == b'-' || byte.is_ascii_hexdigit());
    known.then(|| visitor.saved().join(dir))
}

async fn saved_list(visitor: &Visitor, dir: &str) -> Response {
    let Some(dir) = saved_dir(visitor, dir) else { return StatusCode::NOT_FOUND.into_response() };
    let mut names = Vec::new();
    let Ok(mut entries) = tokio::fs::read_dir(dir).await else { return StatusCode::NOT_FOUND.into_response() };
    while let Ok(Some(entry)) = entries.next_entry().await {
        if let (Ok(kind), Ok(name)) = (entry.file_type().await, entry.file_name().into_string())
            && kind.is_file()
        {
            names.push(name);
        }
    }
    names.sort();
    Json(names).into_response()
}

async fn saved_file(visitor: &Visitor, dir: &str, name: &str) -> Response {
    let Some(dir) = saved_dir(visitor, dir) else { return StatusCode::NOT_FOUND.into_response() };
    if name.is_empty() || name == "." || name == ".." || name.contains(['/', '\\']) {
        return StatusCode::NOT_FOUND.into_response();
    }
    let Ok(file) = tokio::fs::File::open(dir.join(name)).await else { return StatusCode::NOT_FOUND.into_response() };
    let Ok(size) = file.metadata().await.map(|meta| meta.len()) else { return StatusCode::NOT_FOUND.into_response() };
    let chunks = futures::stream::try_unfold(file, |mut file| async move {
        let mut chunk = vec![0; 64 * 1024];
        let read = tokio::io::AsyncReadExt::read(&mut file, &mut chunk).await?;
        chunk.truncate(read);
        Ok::<_, std::io::Error>((read > 0).then_some((chunk, file)))
    });
    let headers = [(header::CONTENT_TYPE, "application/octet-stream".to_string()), (header::CONTENT_LENGTH, size.to_string()), (header::CONTENT_DISPOSITION, "attachment".into())];
    (headers, Body::from_stream(chunks)).into_response()
}

fn asked(uri: &Uri, name: &str) -> String {
    let value = uri.query().unwrap_or_default().split('&').filter_map(|pair| pair.split_once('=')).find(|(key, _)| *key == name).map(|(_, value)| value);
    value.and_then(percent_decode).unwrap_or_default()
}

/// Where the core writes a document of this kind, or nothing for a kind it does not know.
fn document_route(uri: &Uri) -> Option<String> {
    let format = asked(uri, "format");
    if !["m3u8", "csv", "json"].contains(&format.as_str()) {
        return None;
    }
    let date = |name: &str| Some(asked(uri, name)).filter(|day| day.len() == 10 && day.bytes().all(|byte| byte == b'-' || byte.is_ascii_digit()));
    match asked(uri, "kind").as_str() {
        "playlist" => {
            let id = asked(uri, "id");
            let plain = !id.is_empty() && id.len() <= 128 && id.bytes().all(|byte| byte.is_ascii_alphanumeric() || b"-_".contains(&byte));
            plain.then(|| format!("/v1/fs/export/playlists/{id}?format={format}"))
        }
        "library" => Some(format!("/v1/fs/export/library?format={format}")),
        "stats" => {
            let range = date("from").zip(date("to")).map(|(from, to)| format!("&from={from}&to={to}")).unwrap_or_default();
            Some(format!("/v1/fs/export/stats?format={format}{range}"))
        }
        _ => None,
    }
}

async fn document(visitor: &Visitor, uri: &Uri) -> Response {
    let Some(route) = document_route(uri) else { return StatusCode::BAD_REQUEST.into_response() };
    let Ok(answer) = visitor.ask(reqwest::Method::GET, &route).send().await else { return no(&Refusal::Failed) };
    let status = answer.status();
    let body = Body::from_stream(answer.bytes_stream().map_err(std::io::Error::other));
    (status, [(header::CONTENT_TYPE, "application/octet-stream")], body).into_response()
}

fn script_url(raw: &str) -> Option<reqwest::Url> {
    let url = reqwest::Url::parse(raw).ok()?;
    let plain = url.scheme() == "https" && url.port().is_none() && url.username().is_empty() && url.password().is_none();
    (plain && url.host_str().is_some_and(|host| SCRIPT_HOSTS.contains(&host))).then_some(url)
}

/// YouTube's checking script; every redirect is held to the same two hosts.
async fn script(site: &Site, uri: &Uri) -> Response {
    let mut next = script_url(&asked(uri, "url"));
    for _ in 0..4 {
        let Some(url) = next else { return StatusCode::FORBIDDEN.into_response() };
        let Ok(answer) = site.web.get(url.clone()).send().await else { return StatusCode::BAD_GATEWAY.into_response() };
        if answer.status().is_redirection() {
            next = answer.headers().get(header::LOCATION).and_then(|to| to.to_str().ok()).and_then(|to| url.join(to).ok()).and_then(|to| script_url(to.as_str()));
            continue;
        }
        if !answer.status().is_success() {
            return StatusCode::BAD_GATEWAY.into_response();
        }
        let body = Body::from_stream(answer.bytes_stream().map_err(std::io::Error::other));
        return match to_bytes(body, MAX_SCRIPT_BYTES).await {
            Ok(bytes) => ([(header::CONTENT_TYPE, "text/plain; charset=utf-8"), (header::X_CONTENT_TYPE_OPTIONS, "nosniff")], bytes).into_response(),
            Err(_) => StatusCode::BAD_GATEWAY.into_response(),
        };
    }
    StatusCode::BAD_GATEWAY.into_response()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn headers(pairs: &[(&'static str, &'static str)]) -> HeaderMap {
        pairs.iter().map(|(name, value)| (header::HeaderName::from_static(name), HeaderValue::from_static(value))).collect()
    }

    #[test]
    fn another_site_cannot_act_for_the_visitor() {
        let ours = &addresses("https://wave.test/, https://wave.example");
        assert!(from_our_page(&headers(&[("origin", "https://wave.example"), ("sec-fetch-site", "same-origin")]), ours));
        assert!(from_our_page(&headers(&[]), ours));
        assert!(from_our_page(&headers(&[("origin", "https://wave.test"), ("sec-fetch-site", "same-origin")]), ours));
        assert!(!from_our_page(&headers(&[("origin", "https://evil.test")]), ours));
        assert!(!from_our_page(&headers(&[("origin", "null")]), ours));
        assert!(!from_our_page(&headers(&[("sec-fetch-site", "cross-site")]), ours));
        assert!(!from_our_page(&headers(&[("sec-fetch-site", "same-site")]), ours));
    }

    #[test]
    fn the_key_is_read_from_its_own_cookie() {
        assert_eq!(key_in(&headers(&[("cookie", "a=b; __Host-wave=k1; c=d")])).as_deref(), Some("k1"));
        assert_eq!(key_in(&headers(&[("cookie", "x__Host-wave=k1")])), None);
    }

    #[test]
    fn a_file_name_stays_a_name() {
        assert_eq!(clean_name("../../etc/passwd"), "_.._etc_passwd");
        assert_eq!(clean_name("  Песня.mp3 "), "Песня.mp3");
        assert!(clean_name(&format!("{}.mp3", "я".repeat(300))).ends_with(".mp3"));
        assert_eq!(clean_name(".."), "");
    }

    #[test]
    fn scripts_come_from_google_only() {
        assert!(script_url("https://www.google.com/js/th/x.js").is_some());
        for bad in ["http://www.google.com/x", "https://www.google.com:444/x", "https://a@www.google.com/x", "https://127.0.0.1/x", "https://www.google.com.evil.test/x", "file:///etc/passwd"] {
            assert!(script_url(bad).is_none(), "{bad}");
        }
    }

    #[test]
    fn documents_are_the_known_kinds() {
        let route = |query: &str| document_route(&format!("/shell/document?{query}").parse().unwrap());
        assert_eq!(route("kind=playlist&id=a-1&format=csv").as_deref(), Some("/v1/fs/export/playlists/a-1?format=csv"));
        assert_eq!(route("kind=playlist&id=..%2F..%2Fx&format=csv"), None);
        assert_eq!(route("kind=library&format=exe"), None);
        assert_eq!(route("kind=stats&format=json&from=2026-01-01&to=2026-02-01").as_deref(), Some("/v1/fs/export/stats?format=json&from=2026-01-01&to=2026-02-01"));
    }

    #[test]
    fn writes_to_disk_are_counted() {
        assert!(stores(&Method::PUT, "/v1/cache/audio/x"));
        assert!(stores(&Method::POST, "/shell/music"));
        assert!(!stores(&Method::GET, "/v1/cache/audio/x"));
        assert!(!stores(&Method::PUT, "/v1/me/library/tracks/x"));
    }
}
