//! The page's own files.

use std::path::{Path, PathBuf};

use axum::body::Body;
use axum::http::{HeaderValue, StatusCode, header};
use axum::response::{IntoResponse, Response};

fn mime(name: &str) -> &'static str {
    match name.rsplit('.').next().unwrap_or_default() {
        "html" => "text/html; charset=utf-8",
        "js" | "mjs" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" => "application/json",
        "webmanifest" => "application/manifest+json",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "webp" => "image/webp",
        "jpg" => "image/jpeg",
        "ico" => "image/x-icon",
        "woff2" => "font/woff2",
        "ttf" => "font/ttf",
        "wasm" => "application/wasm",
        "mp3" => "audio/mpeg",
        "ogg" => "audio/ogg",
        "wav" => "audio/wav",
        "mp4" => "video/mp4",
        "webm" => "video/webm",
        "txt" => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    }
}

/// Only plain names: no hidden files and no way up.
pub fn file_of(root: &Path, path: &str) -> Option<PathBuf> {
    let path = if path == "/" { "/index.html" } else { path };
    let mut file = root.to_path_buf();
    for part in path.strip_prefix('/')?.split('/') {
        let plain = !part.is_empty() && !part.starts_with('.') && part.bytes().all(|byte| byte.is_ascii_alphanumeric() || b"-_.~@".contains(&byte));
        if !plain {
            return None;
        }
        file.push(part);
    }
    Some(file)
}

/// YouTube's own scripts run in this frame: it has no origin, no network and no way to the page but messages.
fn worker_policy(origins: &[String]) -> String {
    let origins = origins.join(" ");
    format!("sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:; frame-ancestors {origins}; base-uri 'none'")
}

pub async fn serve(root: &Path, path: &str, origins: &[String]) -> Response {
    let Some(file) = file_of(root, path) else { return StatusCode::NOT_FOUND.into_response() };
    let Ok(bytes) = tokio::fs::read(&file).await else { return StatusCode::NOT_FOUND.into_response() };
    let name = file.file_name().and_then(|name| name.to_str()).unwrap_or_default();
    let mut response = Response::new(Body::from(bytes));
    let headers = response.headers_mut();
    headers.insert(header::CONTENT_TYPE, HeaderValue::from_static(mime(name)));
    headers.insert(header::X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff"));
    // file names in assets carry a hash, the others do not
    headers.insert(header::CACHE_CONTROL, HeaderValue::from_static(if path.starts_with("/assets/") { "public, max-age=31536000, immutable" } else { "no-cache" }));
    let policy = if name == "worker.html" { worker_policy(origins) } else { "frame-ancestors 'none'".into() };
    if name.ends_with(".html")
        && let Ok(policy) = HeaderValue::from_str(&policy)
    {
        headers.insert(header::CONTENT_SECURITY_POLICY, policy);
        headers.insert(header::REFERRER_POLICY, HeaderValue::from_static("no-referrer"));
    }
    response
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_sites_files_are_served() {
        let root = Path::new("site");
        assert_eq!(file_of(root, "/"), Some(root.join("index.html")));
        assert_eq!(file_of(root, "/assets/App-x1.js"), Some(root.join("assets").join("App-x1.js")));
        for bad in ["/../secret", "/assets/../../x", "/.env", "/a//b", "/a%2e%2e/b", "/c:/x", "/a\\b", ""] {
            assert_eq!(file_of(root, bad), None, "{bad}");
        }
    }
}
