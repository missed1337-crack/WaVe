//! The page's only door: a loopback HTTP server in front of the core.
//!
//! On the desktop, Electron bridges the page to the core's private socket and rewrites a few requests
//! to music services. A WebView hands neither request bodies nor streams to its host, so on Android the
//! page lives on this server's own origin. Other apps on the phone can reach the port too, so every
//! request must carry the per-launch cookie, which pages and scripts cannot read.

use std::net::Ipv4Addr;
use std::path::PathBuf;
use std::sync::{Arc, RwLock};
use std::time::Duration;

use axum::Router;
use axum::body::Body;
use axum::extract::{Request, State};
use axum::http::header::{self, HeaderMap, HeaderName, HeaderValue};
use axum::http::{Method, StatusCode, Uri};
use axum::response::{IntoResponse, Response};
use futures::TryStreamExt;
use reqwest::redirect::Policy;
use serde::Deserialize;
use serde_json::{Value, json};
use tokio::net::TcpListener;

use crate::files::{self, Files, SaveError};

pub const COOKIE: &str = "nuvo";
const BODY_LIMIT_BYTES: usize = 16 * 1024 * 1024;
const AGENT: HeaderName = HeaderName::from_static("x-nuvo-ua");
/// Carries the key only the app's own code has; it opens the core's file routes.
const NATIVE: HeaderName = HeaderName::from_static("x-nuvo-native");

/// The same services electron/app/requestRules.ts opens to the page, and no others.
const PROXIED: [&str; 14] = [
    "*.youtube.com",
    "*.googlevideo.com",
    "*.ytimg.com",
    "lh3.googleusercontent.com",
    "yt3.ggpht.com",
    "*.sndcdn.com",
    "playback.media-streaming.soundcloud.cloud",
    "music.apple.com",
    "api.deezer.com",
    "www.deezer.com",
    "deezer.page.link",
    "link.deezer.com",
    "api.music.yandex.net",
    "itunes.apple.com",
];
const APPLE_MUSIC: [&str; 2] = ["api.music.apple.com", "amp-api.music.apple.com"];

#[derive(Clone)]
pub struct Gateway {
    /// Sent to the core; never given to the page.
    token: Arc<str>,
    /// The page's cookie value.
    page_key: Arc<str>,
    native_key: Arc<str>,
    host: Arc<str>,
    core: reqwest::Client,
    /// Replaced when the proxy changes.
    web: Arc<RwLock<reqwest::Client>>,
    files: Files,
    movies: Arc<PathBuf>,
}

pub struct Options {
    pub socket: PathBuf,
    pub token: String,
    pub page_key: String,
    pub native_key: String,
    pub port: u16,
    pub files: Files,
    /// Where finished clips go.
    pub movies: PathBuf,
}

#[derive(PartialEq, Debug)]
enum Caller {
    Page,
    Native,
}

fn web_client(proxy: Option<reqwest::Url>) -> reqwest::Result<reqwest::Client> {
    let builder = reqwest::Client::builder().no_proxy().redirect(Policy::none()).referer(false).connect_timeout(Duration::from_secs(15));
    match proxy {
        Some(url) => builder.proxy(reqwest::Proxy::all(url)?),
        None => builder,
    }
    .build()
}

impl Gateway {
    pub fn new(options: Options) -> reqwest::Result<Self> {
        Ok(Self {
            token: options.token.into(),
            page_key: options.page_key.into(),
            native_key: options.native_key.into(),
            host: format!("127.0.0.1:{}", options.port).into(),
            core: core_client(options.socket)?,
            web: Arc::new(RwLock::new(web_client(None)?)),
            files: options.files,
            movies: Arc::new(options.movies),
        })
    }

    pub fn router(self) -> Router {
        Router::new().fallback(handle).with_state(self)
    }

    fn origin(&self) -> String {
        format!("http://{}", self.host)
    }

    fn admits(&self, headers: &HeaderMap) -> Option<Caller> {
        let text = |name: HeaderName| headers.get(name).and_then(|value| value.to_str().ok());
        // a foreign name pointed at 127.0.0.1 is not this page
        if text(header::HOST) != Some(&*self.host) {
            return None;
        }
        if text(header::ORIGIN).is_some_and(|origin| origin != self.origin()) {
            return None;
        }
        if let Some(key) = text(NATIVE) {
            return same(key.as_bytes(), self.native_key.as_bytes()).then_some(Caller::Native);
        }
        headers
            .get_all(header::COOKIE)
            .iter()
            .filter_map(|value| value.to_str().ok())
            .flat_map(|value| value.split(';'))
            .filter_map(|pair| pair.trim().split_once('='))
            .any(|(name, value)| name == COOKIE && same(value.as_bytes(), self.page_key.as_bytes()))
            .then_some(Caller::Page)
    }

    /// A call of our own to a file route the page cannot reach.
    async fn ask_core(&self, path: &str, body: &Value) -> Result<(StatusCode, Value), String> {
        let sent = self.core.post(format!("http://nuvo-core{path}")).bearer_auth(&self.token).json(body).send().await;
        let answer = sent.map_err(|_| "nuvo-core is not running".to_string())?;
        let status = answer.status();
        Ok((status, answer.json().await.unwrap_or(Value::Null)))
    }

    async fn set_proxy(&self, request: Request) -> Response {
        #[derive(Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct Wanted {
            proxy_url: Option<String>,
        }
        let Ok(bytes) = axum::body::to_bytes(request.into_body(), 16 * 1024).await else { return StatusCode::BAD_REQUEST.into_response() };
        let Ok(wanted) = serde_json::from_slice::<Wanted>(&bytes) else { return StatusCode::BAD_REQUEST.into_response() };
        let client = match wanted.proxy_url.as_deref().map(nuvo_fetch::proxy::parse_proxy).transpose() {
            Ok(url) => web_client(url).map_err(|err| err.to_string()),
            Err(err) => Err(err),
        };
        match client {
            Ok(client) => *self.web.write().expect("web client lock") = client,
            Err(err) => return failure(StatusCode::UNPROCESSABLE_ENTITY, "INVALID_PROXY", &err),
        }
        // the core answers the address of its loopback bridge, which the WebView's own requests need
        let sent = self.core.put("http://nuvo-core/v1/system/network").bearer_auth(&self.token).json(&json!({ "proxyUrl": wanted.proxy_url })).send().await;
        match sent {
            Ok(answer) => relay(answer, &Method::PUT, |_| None),
            Err(_) => failure(StatusCode::SERVICE_UNAVAILABLE, "CORE_UNAVAILABLE", "nuvo-core is not running"),
        }
    }

    /// The page's parts of the desktop's dialogs that need the core: a sound to recognize, a finished clip.
    async fn shell(&self, request: Request) -> Response {
        let path = request.uri().path().to_string();
        let parts: Vec<&str> = path.trim_start_matches("/shell/").split('/').collect();
        match (request.method().clone(), parts.as_slice()) {
            (Method::POST, ["recognize"]) => {
                let file = match self.files.receive_audio(request.into_body()).await {
                    Ok(file) => file,
                    Err(SaveError::TooLarge) => return StatusCode::PAYLOAD_TOO_LARGE.into_response(),
                    Err(SaveError::Write) => return StatusCode::INSUFFICIENT_STORAGE.into_response(),
                };
                match self.ask_core("/v1/fs/recognize/file", &json!({ "path": file })).await {
                    Ok((StatusCode::OK, grant)) => axum::Json(grant).into_response(),
                    _ => StatusCode::BAD_GATEWAY.into_response(),
                }
            }
            (Method::POST, ["clip"]) => axum::Json(json!({ "id": nuvo_store::new_id() })).into_response(),
            (Method::POST, ["clip", id, part @ ("video" | "audio")]) => axum::Json(self.files.receive_clip(id, part, request.into_body()).await).into_response(),
            (Method::POST, ["clip", id, "finish"]) => {
                let answer = self.finish_clip(id, request).await;
                self.files.forget_clip(id).await;
                axum::Json(answer.unwrap_or_else(|error| json!({ "error": error }))).into_response()
            }
            (Method::DELETE, ["clip", id]) => {
                self.files.forget_clip(id).await;
                StatusCode::NO_CONTENT.into_response()
            }
            _ => StatusCode::NOT_FOUND.into_response(),
        }
    }

    async fn finish_clip(&self, id: &str, request: Request) -> Result<Value, String> {
        let bytes = axum::body::to_bytes(request.into_body(), 64 * 1024).await.map_err(|err| err.to_string())?;
        let mut body: Value = serde_json::from_slice(&bytes).map_err(|err| err.to_string())?;
        let video = self.files.clip_part(id, "video").filter(|file| file.exists()).ok_or("the clip was not started")?;
        let audio = self.files.clip_part(id, "audio").filter(|file| file.exists());
        let name = body["name"].as_str().map(clean_file_name).unwrap_or_default();
        tokio::fs::create_dir_all(&*self.movies).await.map_err(|err| err.to_string())?;
        let out = free_name(&self.movies, if name.is_empty() { "WaVe" } else { &name }, "mp4");
        let fields = body.as_object_mut().ok_or("not an object")?;
        fields.remove("name");
        fields.insert("video".into(), json!(video));
        fields.insert("out".into(), json!(out));
        if let Some(audio) = audio {
            fields.insert("audio".into(), json!(audio));
        }
        let (status, answer) = self.ask_core("/v1/fs/clips", &body).await?;
        match status {
            StatusCode::OK => Ok(json!({ "path": out })),
            _ => Err(answer["message"].as_str().unwrap_or("the clip was not saved").to_string()),
        }
    }
}

fn clean_file_name(title: &str) -> String {
    let clean: String = title.chars().map(|c| if c.is_control() || "/\\:*?\"<>|".contains(c) { '_' } else { c }).collect();
    clean.trim_matches(|c: char| c == '.' || c.is_whitespace()).chars().take(120).collect()
}

/// There is no save dialog here, so an existing file is never replaced.
fn free_name(dir: &std::path::Path, name: &str, extension: &str) -> PathBuf {
    let first = dir.join(format!("{name}.{extension}"));
    std::iter::once(first).chain((2..).map(|n| dir.join(format!("{name} ({n}).{extension}")))).find(|file| !file.exists()).expect("an endless list")
}

/// Speaks to the core over its private socket.
#[cfg(unix)]
pub fn core_client(socket: PathBuf) -> reqwest::Result<reqwest::Client> {
    reqwest::Client::builder().no_proxy().redirect(Policy::none()).unix_socket(socket).build()
}

#[cfg(windows)]
pub fn core_client(pipe: PathBuf) -> reqwest::Result<reqwest::Client> {
    reqwest::Client::builder().no_proxy().redirect(Policy::none()).windows_named_pipe(pipe.into_os_string()).build()
}

fn same(a: &[u8], b: &[u8]) -> bool {
    a.len() == b.len() && a.iter().zip(b).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

/// Takes the wanted port if it is free. The page keeps its storage per port, so a stable one matters.
pub async fn bind(wanted: u16) -> std::io::Result<TcpListener> {
    if wanted != 0 {
        // the last run's connections can hold the port for a moment
        for _ in 0..10 {
            match TcpListener::bind((Ipv4Addr::LOCALHOST, wanted)).await {
                Ok(listener) => return Ok(listener),
                Err(_) => tokio::time::sleep(Duration::from_millis(100)).await,
            }
        }
    }
    TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).await
}

async fn handle(State(gateway): State<Gateway>, request: Request) -> Response {
    let Some(caller) = gateway.admits(request.headers()) else {
        return (StatusCode::FORBIDDEN, "").into_response();
    };
    let path = request.uri().path().to_string();
    let path = path.as_str();
    if let Some(rest) = path.strip_prefix("/x/") {
        let Some(target) = proxied_url(rest, request.uri().query()) else {
            return (StatusCode::FORBIDDEN, "").into_response();
        };
        return to_service(&gateway, target, request).await;
    }
    if path == "/shell/proxy" {
        return if caller == Caller::Native { gateway.set_proxy(request).await } else { StatusCode::FORBIDDEN.into_response() };
    }
    if path.starts_with("/v1/") || path == "/health" {
        if caller == Caller::Page && is_main_only(path) {
            return failure(StatusCode::FORBIDDEN, "FORBIDDEN_PATH", "not available to pages");
        }
        return to_core(&gateway, request).await;
    }
    if path.starts_with("/shell/recognize") || path.starts_with("/shell/clip") {
        return gateway.shell(request).await;
    }
    files::handle(&gateway.files, request).await.unwrap_or_else(|| StatusCode::NOT_FOUND.into_response())
}

/// Routes that take file paths: only the app itself calls them, after a system picker.
pub fn is_main_only(path: &str) -> bool {
    let Some(decoded) = percent_decode(path) else { return true };
    let plain = decoded.to_lowercase();
    plain.split('/').any(|part| part == "fs") || plain.starts_with("/v1/system/network") && !plain.starts_with("/v1/system/network-check") || plain.starts_with("/v1/system/shutdown")
}

pub fn percent_decode(text: &str) -> Option<String> {
    let mut out = Vec::with_capacity(text.len());
    let mut bytes = text.bytes();
    while let Some(byte) = bytes.next() {
        if byte != b'%' {
            out.push(byte);
            continue;
        }
        let high = (bytes.next()? as char).to_digit(16)?;
        let low = (bytes.next()? as char).to_digit(16)?;
        out.push((high * 16 + low) as u8);
    }
    String::from_utf8(out).ok()
}

pub fn host_matches(host: &str, patterns: &[&str]) -> bool {
    patterns.iter().any(|pattern| match pattern.strip_prefix("*.") {
        Some(domain) => host == domain || host.strip_suffix(domain).is_some_and(|rest| rest.ends_with('.')),
        None => host == *pattern,
    })
}

fn is_open(host: &str) -> bool {
    host_matches(host, &PROXIED) || APPLE_MUSIC.contains(&host)
}

/// `host/path` of an open service as an https URL. The host is checked again after parsing.
pub fn proxied_url(rest: &str, query: Option<&str>) -> Option<reqwest::Url> {
    let (host, path) = rest.split_once('/').unwrap_or((rest, ""));
    let mut url = reqwest::Url::parse(&format!("https://{host}/{path}")).ok()?;
    url.set_query(query);
    let clean = url.username().is_empty() && url.password().is_none() && url.port().is_none();
    (clean && is_open(url.host_str()?)).then_some(url)
}

const HOP: [&str; 8] = ["connection", "keep-alive", "proxy-authenticate", "proxy-authorization", "te", "trailer", "transfer-encoding", "upgrade"];

fn forwarded(headers: &HeaderMap, also_dropped: &[&str]) -> HeaderMap {
    let mut out = HeaderMap::with_capacity(headers.len());
    for (name, value) in headers {
        let text = name.as_str();
        let dropped = HOP.contains(&text) || also_dropped.contains(&text) || text == NATIVE.as_str() || text.starts_with("sec-") || matches!(text, "host" | "cookie" | "origin" | "referer" | "content-length");
        if !dropped {
            out.append(name, value.clone());
        }
    }
    out
}

async fn to_core(gateway: &Gateway, request: Request) -> Response {
    let (parts, body) = request.into_parts();
    let mut headers = forwarded(&parts.headers, &["authorization"]);
    let Ok(bearer) = HeaderValue::from_str(&format!("Bearer {}", gateway.token)) else {
        return failure(StatusCode::INTERNAL_SERVER_ERROR, "CORE_UNAVAILABLE", "bad token");
    };
    headers.insert(header::AUTHORIZATION, bearer);
    let sent = gateway
        .core
        .request(parts.method.clone(), format!("http://nuvo-core{}", path_and_query(&parts.uri)))
        .headers(headers)
        .body(reqwest::Body::wrap_stream(body.into_data_stream()))
        .send()
        .await;
    match sent {
        Ok(answer) => relay(answer, &parts.method, |_| None),
        Err(err) => {
            tracing::warn!(%err, "the core did not answer the page");
            failure(StatusCode::SERVICE_UNAVAILABLE, "CORE_UNAVAILABLE", "nuvo-core is not running")
        }
    }
}

fn path_and_query(uri: &Uri) -> &str {
    uri.path_and_query().map_or("/", |all| all.as_str())
}

/// What the service would see from its own site; the page itself is not allowed to set these.
fn service_headers(host: &str, headers: &HeaderMap) -> HeaderMap {
    let mut out = forwarded(headers, &[AGENT.as_str()]);
    let site = if host_matches(host, &["*.youtube.com", "*.googlevideo.com"]) {
        if let Some(agent) = headers.get(AGENT) {
            out.insert(header::USER_AGENT, agent.clone());
        }
        Some(if host == "www.youtube.com" { "https://www.youtube.com" } else { "https://music.youtube.com" })
    } else if APPLE_MUSIC.contains(&host) {
        Some("https://music.apple.com")
    } else {
        None
    };
    if let Some(site) = site {
        out.insert(header::ORIGIN, HeaderValue::from_static(site));
        out.insert(header::REFERER, HeaderValue::from_str(&format!("{site}/")).expect("a fixed address"));
    }
    out
}

async fn to_service(gateway: &Gateway, target: reqwest::Url, request: Request) -> Response {
    let (parts, body) = request.into_parts();
    let headers = service_headers(target.host_str().unwrap_or_default(), &parts.headers);
    let web = gateway.web.read().expect("web client lock").clone();
    let mut builder = web.request(parts.method.clone(), target).headers(headers);
    if !matches!(parts.method, Method::GET | Method::HEAD) {
        // whole, not streamed: these services refuse a chunked request
        match axum::body::to_bytes(body, BODY_LIMIT_BYTES).await {
            Ok(bytes) => builder = builder.body(bytes),
            Err(_) => return (StatusCode::PAYLOAD_TOO_LARGE, "").into_response(),
        }
    }
    match builder.send().await {
        // a redirect stays inside this door, or the page would leave it and be refused by CORS
        Ok(answer) => relay(answer, &parts.method, |location| {
            let to = reqwest::Url::parse(location).ok()?;
            let host = to.host_str().filter(|host| to.scheme() == "https" && is_open(host))?;
            Some(format!("/x/{host}{}{}", to.path(), to.query().map(|query| format!("?{query}")).unwrap_or_default()))
        }),
        Err(err) => {
            tracing::warn!(err = %err.without_url(), "a service did not answer");
            (StatusCode::BAD_GATEWAY, "").into_response()
        }
    }
}

fn relay(answer: reqwest::Response, method: &Method, moved: impl Fn(&str) -> Option<String>) -> Response {
    let status = answer.status();
    let base = answer.url().clone();
    let mut headers = HeaderMap::with_capacity(answer.headers().len());
    for (name, value) in answer.headers() {
        let text = name.as_str();
        if HOP.contains(&text) || matches!(text, "set-cookie" | "content-security-policy" | "alt-svc" | "clear-site-data") || text.starts_with("access-control-") {
            continue;
        }
        if text == "location" {
            let target = value.to_str().ok().and_then(|to| base.join(to).ok()).and_then(|to| moved(to.as_str()));
            let Some(target) = target.and_then(|to| HeaderValue::from_str(&to).ok()) else { continue };
            headers.insert(header::LOCATION, target);
            continue;
        }
        headers.append(name, value.clone());
    }
    let mut response = Response::new(if *method == Method::HEAD || matches!(status, StatusCode::NO_CONTENT | StatusCode::NOT_MODIFIED) {
        Body::empty()
    } else {
        Body::from_stream(answer.bytes_stream().map_err(std::io::Error::other))
    });
    *response.status_mut() = status;
    *response.headers_mut() = headers;
    response
}

fn failure(status: StatusCode, code: &str, message: &str) -> Response {
    (status, axum::Json(json!({ "message": message, "code": code, "reqId": "" }))).into_response()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn gateway() -> Gateway {
        Gateway::new(Options { socket: "/nowhere".into(), token: "t".repeat(32), page_key: "page-key".into(), native_key: "native-key".into(), port: 4000, files: Files::new(std::path::Path::new("nowhere")), movies: "nowhere".into() }).unwrap()
    }

    fn headers(pairs: &[(&'static str, &str)]) -> HeaderMap {
        pairs.iter().map(|(name, value)| (HeaderName::from_static(name), HeaderValue::from_str(value).unwrap())).collect()
    }

    #[test]
    fn only_the_page_with_its_cookie_is_let_in() {
        let door = gateway();
        assert_eq!(door.admits(&headers(&[("host", "127.0.0.1:4000"), ("cookie", "a=b; nuvo=page-key")])), Some(Caller::Page));
        assert_eq!(door.admits(&headers(&[("host", "127.0.0.1:4000"), ("cookie", "nuvo=page-key"), ("origin", "http://127.0.0.1:4000")])), Some(Caller::Page));
        assert_eq!(door.admits(&headers(&[("host", "127.0.0.1:4000")])), None);
        assert_eq!(door.admits(&headers(&[("host", "127.0.0.1:4000"), ("cookie", "nuvo=page-kez")])), None);
        assert_eq!(door.admits(&headers(&[("host", "evil.test:4000"), ("cookie", "nuvo=page-key")])), None);
        assert_eq!(door.admits(&headers(&[("host", "127.0.0.1:4000"), ("cookie", "nuvo=page-key"), ("origin", "https://evil.test")])), None);
    }

    #[test]
    fn the_native_key_is_told_apart_from_the_page() {
        let door = gateway();
        assert_eq!(door.admits(&headers(&[("host", "127.0.0.1:4000"), ("x-nuvo-native", "native-key")])), Some(Caller::Native));
        // a wrong native key is refused even with a good cookie
        assert_eq!(door.admits(&headers(&[("host", "127.0.0.1:4000"), ("x-nuvo-native", "nope"), ("cookie", "nuvo=page-key")])), None);
    }

    #[test]
    fn clip_names_stay_inside_their_folder() {
        assert_eq!(clean_file_name("../a/b: c?"), "_a_b_ c_");
        assert_eq!(clean_file_name(" .. "), "");
    }

    #[test]
    fn file_routes_stay_closed_however_they_are_spelled() {
        for path in ["/v1/fs/roots", "/v1/%66s/roots", "/v1/FS", "/v1/a/fs", "/v1/%zz", "/v1/system/network", "/v1/system/shutdown", "/v1/%2Ffs%2F"] {
            assert!(is_main_only(path), "{path}");
        }
        for path in ["/v1/offset", "/v1/system/network-check", "/v1/system/deps"] {
            assert!(!is_main_only(path), "{path}");
        }
    }

    #[test]
    fn only_listed_services_are_reachable() {
        let url = |rest: &str| proxied_url(rest, None).map(|url| url.to_string());
        assert_eq!(url("music.youtube.com/youtubei/v1/browse").as_deref(), Some("https://music.youtube.com/youtubei/v1/browse"));
        assert_eq!(proxied_url("rr1.googlevideo.com/videoplayback", Some("a=1&b=%2F")).unwrap().as_str(), "https://rr1.googlevideo.com/videoplayback?a=1&b=%2F");
        for rest in ["evil.test/a", "youtube.com.evil.test/", "notyoutube.com/", "127.0.0.1/", "music.youtube.com:8080/", "music.youtube.com@evil.test/", "evil.test%2f.youtube.com/", ""] {
            assert_eq!(url(rest), None, "{rest}");
        }
    }

    #[test]
    fn youtube_sees_its_own_site_and_never_the_page() {
        let sent = service_headers("www.youtube.com", &headers(&[("host", "127.0.0.1:4000"), ("cookie", "nuvo=page-key"), ("origin", "http://127.0.0.1:4000"), ("x-nuvo-ua", "Cobalt"), ("user-agent", "WebView"), ("range", "bytes=0-1"), ("sec-fetch-mode", "cors")]));
        assert_eq!(sent.get("origin").unwrap(), "https://www.youtube.com");
        assert_eq!(sent.get("user-agent").unwrap(), "Cobalt");
        assert_eq!(sent.get("range").unwrap(), "bytes=0-1");
        for name in ["host", "cookie", "x-nuvo-ua", "sec-fetch-mode"] {
            assert!(!sent.contains_key(name), "{name}");
        }
        assert_eq!(service_headers("music.youtube.com", &HeaderMap::new()).get("referer").unwrap(), "https://music.youtube.com/");
    }
}
