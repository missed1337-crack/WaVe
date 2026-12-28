//! What Electron main keeps on the desktop: wallpapers, scene pictures, fonts and picked files.
//! The page sends bytes and gets names back, never a path.

use std::path::{Path, PathBuf};

use axum::Json;
use axum::body::Body;
use axum::extract::Request;
use axum::http::header::{self, HeaderMap};
use axum::http::{Method, StatusCode};
use axum::response::{IntoResponse, Response};
use futures::StreamExt;
use serde_json::{Value, json};
use tokio::io::{AsyncReadExt, AsyncSeekExt, AsyncWriteExt};

const MAX_IMAGE_BYTES: u64 = 30 * 1024 * 1024;
const MAX_VIDEO_BYTES: u64 = 200 * 1024 * 1024;
const MAX_FONT_BYTES: u64 = 8 * 1024 * 1024;
const MAX_FONTS: usize = 20;
const MAX_FONT_TOTAL_BYTES: u64 = 64 * 1024 * 1024;
const MAX_AUDIO_BYTES: u64 = 512 * 1024 * 1024;
const MAX_CLIP_BYTES: u64 = 2 * 1024 * 1024 * 1024;

#[derive(Clone)]
pub struct Files {
    /// Kept between runs.
    data: PathBuf,
    /// Emptied at every start.
    temporary: PathBuf,
}

#[derive(Debug, PartialEq)]
pub enum SaveError {
    TooLarge,
    Write,
}

use nuvo_store::new_id as new_name;

fn is_name(text: &str) -> bool {
    text.len() == 36 && text.bytes().all(|byte| byte == b'-' || byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
}

impl Files {
    pub fn new(root: &Path) -> Self {
        let temporary = root.join("cache/uploads");
        let _ = std::fs::remove_dir_all(&temporary);
        Self { data: root.join("data"), temporary }
    }

    /// Streams a body to a new file and removes it again when it does not fit.
    async fn receive(&self, file: &Path, body: Body, cap: u64, append: bool) -> Result<u64, SaveError> {
        let write = |_| SaveError::Write;
        if let Some(dir) = file.parent() {
            tokio::fs::create_dir_all(dir).await.map_err(write)?;
        }
        let mut out = tokio::fs::OpenOptions::new().create(true).append(append).write(true).truncate(!append).open(file).await.map_err(write)?;
        let mut size = out.metadata().await.map_err(write)?.len();
        let mut chunks = body.into_data_stream();
        while let Some(chunk) = chunks.next().await {
            let Ok(chunk) = chunk else {
                let _ = tokio::fs::remove_file(file).await;
                return Err(SaveError::Write);
            };
            size += chunk.len() as u64;
            if size > cap {
                let _ = tokio::fs::remove_file(file).await;
                return Err(SaveError::TooLarge);
            }
            out.write_all(&chunk).await.map_err(write)?;
        }
        out.flush().await.map_err(write)?;
        Ok(size)
    }

    /// `kind` is `wallpaper` or `scene-media`; the newest picture replaces the last one.
    pub async fn import_picture(&self, kind: &str, body: Body) -> Value {
        let refused = |error: &str| json!({ "ok": false, "error": error });
        let temporary = self.temporary.join(new_name());
        let size = match self.receive(&temporary, body, MAX_VIDEO_BYTES, false).await {
            Ok(0) => return refused("empty"),
            Ok(size) => size,
            Err(SaveError::TooLarge) => return refused("too_large"),
            Err(SaveError::Write) => return refused("write"),
        };
        let mut head = vec![0u8; 64];
        let read = match tokio::fs::File::open(&temporary).await {
            Ok(mut file) => file.read(&mut head).await.unwrap_or(0),
            Err(_) => return refused("read"),
        };
        let kept = match sniff_picture(&head[..read]) {
            None => Err("format"),
            Some(format) if !is_video(format) && size > MAX_IMAGE_BYTES => Err("too_large"),
            Some(format) => {
                let name = format!("{}.{format}", new_name());
                let dir = self.data.join(kind);
                let moved = async {
                    tokio::fs::create_dir_all(&dir).await?;
                    tokio::fs::rename(&temporary, dir.join(&name)).await
                };
                moved.await.map(|()| name).map_err(|_| "write")
            }
        };
        match kept {
            Ok(name) => {
                self.clear_pictures(kind, Some(&name)).await;
                json!({ "ok": true, "name": name })
            }
            Err(error) => {
                let _ = tokio::fs::remove_file(&temporary).await;
                refused(error)
            }
        }
    }

    pub async fn clear_pictures(&self, kind: &str, keep: Option<&str>) {
        let Ok(mut entries) = tokio::fs::read_dir(self.data.join(kind)).await else { return };
        while let Ok(Some(entry)) = entries.next_entry().await {
            if keep.is_none_or(|keep| entry.file_name() != keep) {
                let _ = tokio::fs::remove_file(entry.path()).await;
            }
        }
    }

    pub async fn picture(&self, kind: &str, name: &str, headers: &HeaderMap) -> Response {
        let Some((stem, format)) = name.split_once('.') else { return StatusCode::NOT_FOUND.into_response() };
        let Some(mime) = picture_mime(format).filter(|_| is_name(stem)) else { return StatusCode::NOT_FOUND.into_response() };
        serve(&self.data.join(kind).join(name), mime, headers).await
    }

    fn fonts(&self) -> Vec<(String, u64)> {
        let Ok(entries) = std::fs::read_dir(self.data.join("fonts")) else { return Vec::new() };
        entries.flatten().filter_map(|entry| Some((entry.file_name().into_string().ok()?, entry.metadata().ok()?.len()))).collect()
    }

    fn font_file(&self, id: &str) -> Option<String> {
        if id.len() != 64 || !id.bytes().all(|byte| byte.is_ascii_hexdigit()) {
            return None;
        }
        self.fonts().into_iter().map(|(name, _)| name).find(|name| name.split_once('.').is_some_and(|(stem, _)| stem == id))
    }

    /// `file_name` only names a WOFF2, whose name table is compressed.
    pub async fn import_font(&self, file_name: &str, body: Body, now_ms: i64) -> Value {
        let refused = |error: &str| json!({ "ok": false, "error": error });
        let Ok(bytes) = axum::body::to_bytes(body, MAX_FONT_BYTES as usize).await else { return refused("too_large") };
        let format = match sniff_font(&bytes) {
            Ok(format) => format,
            Err(error) => return refused(error),
        };
        let id = nuvo_crypto::sha256_hex(&bytes);
        let shown = Path::new(file_name).file_stem().and_then(|stem| stem.to_str()).unwrap_or_default();
        let family = (format != "woff2").then(|| family_of(&bytes)).flatten().or_else(|| clean_family(shown)).unwrap_or_else(|| "Font".into());
        let entry = json!({ "ok": true, "file": { "id": id, "family": family, "format": format, "bytes": bytes.len(), "addedAt": now_ms } });
        let kept = self.fonts();
        if kept.iter().any(|(name, _)| name.starts_with(&id)) {
            return entry;
        }
        if kept.len() >= MAX_FONTS || kept.iter().map(|(_, size)| size).sum::<u64>() + bytes.len() as u64 > MAX_FONT_TOTAL_BYTES {
            return refused("limit");
        }
        let dir = self.data.join("fonts");
        let written = async {
            tokio::fs::create_dir_all(&dir).await?;
            tokio::fs::create_dir_all(&self.temporary).await?;
            let temporary = self.temporary.join(new_name());
            tokio::fs::write(&temporary, &bytes).await?;
            tokio::fs::rename(temporary, dir.join(format!("{id}.{format}"))).await
        };
        if written.await.is_ok() { entry } else { refused("write") }
    }

    pub async fn font(&self, id: &str, headers: &HeaderMap) -> Response {
        let Some(name) = self.font_file(id) else { return StatusCode::NOT_FOUND.into_response() };
        let mime = match name.rsplit('.').next() {
            Some("ttf") => "font/ttf",
            Some("otf") => "font/otf",
            _ => "font/woff2",
        };
        serve(&self.data.join("fonts").join(name), mime, headers).await
    }

    pub async fn remove_font(&self, id: &str) -> bool {
        let Some(name) = self.font_file(id) else { return false };
        tokio::fs::remove_file(self.data.join("fonts").join(name)).await.is_ok()
    }

    /// A sound the page read from the user's file or recorded, for the core to listen to.
    pub async fn receive_audio(&self, body: Body) -> Result<PathBuf, SaveError> {
        let file = self.temporary.join(new_name());
        match self.receive(&file, body, MAX_AUDIO_BYTES, false).await? {
            0 => Err(SaveError::Write),
            _ => Ok(file),
        }
    }

    /// The parts of a clip being rendered: `video` arrives in pieces, `audio` whole.
    pub async fn receive_clip(&self, id: &str, part: &str, body: Body) -> bool {
        let Some(file) = self.clip_part(id, part) else { return false };
        self.receive(&file, body, MAX_CLIP_BYTES, part == "video").await.is_ok()
    }

    pub fn clip_part(&self, id: &str, part: &str) -> Option<PathBuf> {
        let extension = match part {
            "video" => "h264",
            "audio" => "wav",
            _ => return None,
        };
        is_name(id).then(|| self.temporary.join(format!("clip-{id}.{extension}")))
    }

    pub async fn forget_clip(&self, id: &str) {
        for part in ["video", "audio"] {
            if let Some(file) = self.clip_part(id, part) {
                let _ = tokio::fs::remove_file(file).await;
            }
        }
    }
}

fn is_video(format: &str) -> bool {
    matches!(format, "mp4" | "webm")
}

fn picture_mime(format: &str) -> Option<&'static str> {
    Some(match format {
        "png" => "image/png",
        "jpg" => "image/jpeg",
        "webp" => "image/webp",
        "avif" => "image/avif",
        "gif" => "image/gif",
        "mp4" => "video/mp4",
        "webm" => "video/webm",
        _ => return None,
    })
}

/// The same signatures electron/app/wallpaper.ts accepts.
pub fn sniff_picture(head: &[u8]) -> Option<&'static str> {
    let at = |from: usize, text: &[u8]| head.get(from..from + text.len()) == Some(text);
    if at(0, b"\x89PNG\r\n\x1a\n") {
        return Some("png");
    }
    if at(0, b"\xff\xd8\xff") {
        return Some("jpg");
    }
    if at(0, b"GIF87a") || at(0, b"GIF89a") {
        return Some("gif");
    }
    if at(0, b"RIFF") && at(8, b"WEBP") {
        return Some("webp");
    }
    if at(0, b"\x1a\x45\xdf\xa3") {
        return head.windows(4).any(|part| part == b"webm").then_some("webm");
    }
    if !at(4, b"ftyp") {
        return None;
    }
    if at(8, b"avif") || at(8, b"avis") {
        return Some("avif");
    }
    (!at(8, b"qt  ")).then_some("mp4")
}

fn u16_at(bytes: &[u8], at: usize) -> Option<usize> {
    Some(usize::from(u16::from_be_bytes(bytes.get(at..at + 2)?.try_into().ok()?)))
}

fn u32_at(bytes: &[u8], at: usize) -> Option<usize> {
    usize::try_from(u32::from_be_bytes(bytes.get(at..at + 4)?.try_into().ok()?)).ok()
}

/// The format from its signature, never from the extension; a truncated file is refused here instead of in the page.
pub fn sniff_font(bytes: &[u8]) -> Result<&'static str, &'static str> {
    let format = match bytes.get(..4) {
        _ if bytes.is_empty() => return Err("empty"),
        Some(b"wOFF") => return Err("woff1"),
        Some(b"ttcf") => return Err("collection"),
        Some(b"wOF2") => {
            let whole = bytes.len() >= 48 && u32_at(bytes, 8) == Some(bytes.len()) && u16_at(bytes, 12).is_some_and(|count| (1..=64).contains(&count));
            return if whole { Ok("woff2") } else { Err("damaged") };
        }
        Some(b"OTTO") => "otf",
        Some(b"\0\x01\0\0" | b"true") => "ttf",
        _ => return Err("format"),
    };
    let fits = u16_at(bytes, 4).is_some_and(|count| {
        (1..=64).contains(&count)
            && (0..count).all(|table| {
                let entry = 12 + table * 16;
                matches!((u32_at(bytes, entry + 8), u32_at(bytes, entry + 12)), (Some(from), Some(len)) if from + len <= bytes.len())
            })
    });
    if fits { Ok(format) } else { Err("damaged") }
}

fn clean_family(raw: &str) -> Option<String> {
    let name = raw.trim();
    let clean = !name.is_empty() && name.chars().count() <= 100 && !name.chars().any(|c| c.is_control() || ";{}<>\"'\\".contains(c));
    clean.then(|| name.to_string())
}

fn family_of(bytes: &[u8]) -> Option<String> {
    let entry = (0..u16_at(bytes, 4)?).map(|table| 12 + table * 16).find(|entry| bytes.get(*entry..entry + 4) == Some(b"name"))?;
    let table = u32_at(bytes, entry + 8)?;
    let strings = table + u16_at(bytes, table + 4)?;
    let records = u16_at(bytes, table + 2)?;
    [16, 1].into_iter().find_map(|wanted| {
        (0..records).find_map(|record| {
            let at = table + 6 + record * 12;
            if u16_at(bytes, at + 6)? != wanted {
                return None;
            }
            let start = strings + u16_at(bytes, at + 10)?;
            let raw = bytes.get(start..start + u16_at(bytes, at + 8)?)?;
            let name = if u16_at(bytes, at)? == 1 {
                raw.iter().map(|byte| char::from(*byte)).collect()
            } else {
                String::from_utf16(&raw.chunks_exact(2).map(|pair| u16::from_be_bytes([pair[0], pair[1]])).collect::<Vec<_>>()).ok()?
            };
            clean_family(&name)
        })
    })
}

#[derive(Debug, PartialEq)]
pub enum Range {
    Whole,
    Part(u64, u64),
    Outside,
}

pub fn parse_range(header: Option<&str>, size: u64) -> Range {
    let Some((from, to)) = header.and_then(|text| text.trim().strip_prefix("bytes=")).and_then(|text| text.split_once('-')) else { return Range::Whole };
    let (start, end) = match (from.parse::<u64>(), to.parse::<u64>()) {
        (Ok(start), Ok(end)) => (start, end.min(size.saturating_sub(1))),
        (Ok(start), Err(_)) if to.is_empty() => (start, size.saturating_sub(1)),
        (Err(_), Ok(last)) if from.is_empty() => (size.saturating_sub(last), size.saturating_sub(1)),
        _ => return Range::Whole,
    };
    if start > end || start >= size { Range::Outside } else { Range::Part(start, end) }
}

/// Byte ranges let a video seek and loop.
async fn serve(file: &Path, mime: &'static str, headers: &HeaderMap) -> Response {
    let Ok(mut open) = tokio::fs::File::open(file).await else { return StatusCode::NOT_FOUND.into_response() };
    let Ok(size) = open.metadata().await.map(|meta| meta.len()) else { return StatusCode::NOT_FOUND.into_response() };
    let (status, start, end) = match parse_range(headers.get(header::RANGE).and_then(|value| value.to_str().ok()), size) {
        Range::Outside => return (StatusCode::RANGE_NOT_SATISFIABLE, [(header::CONTENT_RANGE, format!("bytes */{size}"))]).into_response(),
        Range::Whole => (StatusCode::OK, 0, size.saturating_sub(1)),
        Range::Part(start, end) => (StatusCode::PARTIAL_CONTENT, start, end),
    };
    if open.seek(std::io::SeekFrom::Start(start)).await.is_err() {
        return StatusCode::NOT_FOUND.into_response();
    }
    let length = if size == 0 { 0 } else { end - start + 1 };
    let chunks = futures::stream::try_unfold(open.take(length), |mut reader| async move {
        let mut chunk = vec![0u8; 64 * 1024];
        let read = reader.read(&mut chunk).await?;
        chunk.truncate(read);
        Ok::<_, std::io::Error>((read > 0).then_some((chunk, reader)))
    });
    let mut response = (
        status,
        [
            (header::CONTENT_TYPE, mime.to_string()),
            (header::CONTENT_LENGTH, length.to_string()),
            (header::ACCEPT_RANGES, "bytes".into()),
            (header::X_CONTENT_TYPE_OPTIONS, "nosniff".into()),
            (header::CACHE_CONTROL, "private, max-age=31536000, immutable".into()),
        ],
        Body::from_stream(chunks),
    )
        .into_response();
    if status == StatusCode::PARTIAL_CONTENT
        && let Ok(value) = format!("bytes {start}-{end}/{size}").parse()
    {
        response.headers_mut().insert(header::CONTENT_RANGE, value);
    }
    response
}

/// Routes that need no core: pictures and fonts.
pub async fn handle(files: &Files, request: Request) -> Option<Response> {
    let path = request.uri().path().to_string();
    let method = request.method().clone();
    let headers = request.headers().clone();
    let parts: Vec<&str> = path.trim_start_matches('/').split('/').collect();
    Some(match (method, parts.as_slice()) {
        (Method::GET, [kind @ ("wallpaper" | "scene-media"), name]) => files.picture(kind, name, &headers).await,
        (Method::GET, ["fonts", id]) => files.font(id, &headers).await,
        (Method::POST, ["shell", kind @ ("wallpaper" | "scene-media")]) => Json(files.import_picture(kind, request.into_body()).await).into_response(),
        (Method::DELETE, ["shell", "wallpaper"]) => {
            files.clear_pictures("wallpaper", None).await;
            StatusCode::NO_CONTENT.into_response()
        }
        (Method::POST, ["shell", "fonts"]) => {
            let name = headers.get("x-nuvo-name").and_then(|value| value.to_str().ok()).and_then(crate::gateway::percent_decode).unwrap_or_default();
            let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |at| at.as_millis() as i64);
            Json(files.import_font(&name, request.into_body(), now).await).into_response()
        }
        (Method::DELETE, ["shell", "fonts", id]) => Json(files.remove_font(id).await).into_response(),
        _ => return None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn files() -> (tempfile::TempDir, Files) {
        let root = tempfile::tempdir().unwrap();
        let files = Files::new(root.path());
        (root, files)
    }

    #[test]
    fn pictures_are_told_by_signature() {
        assert_eq!(sniff_picture(b"\x89PNG\r\n\x1a\n..."), Some("png"));
        assert_eq!(sniff_picture(b"\0\0\0\x18ftypisom"), Some("mp4"));
        assert_eq!(sniff_picture(b"\0\0\0\x18ftypqt  "), None);
        assert_eq!(sniff_picture(b"<html>"), None);
        assert_eq!(sniff_picture(b""), None);
    }

    #[test]
    fn ranges() {
        assert_eq!(parse_range(None, 10), Range::Whole);
        assert_eq!(parse_range(Some("bytes=2-"), 10), Range::Part(2, 9));
        assert_eq!(parse_range(Some("bytes=2-99"), 10), Range::Part(2, 9));
        assert_eq!(parse_range(Some("bytes=-3"), 10), Range::Part(7, 9));
        assert_eq!(parse_range(Some("bytes=10-"), 10), Range::Outside);
        assert_eq!(parse_range(Some("bytes=-"), 10), Range::Whole);
    }

    #[test]
    fn fonts_that_would_break_the_page_are_refused() {
        assert_eq!(sniff_font(b""), Err("empty"));
        assert_eq!(sniff_font(b"wOFF...."), Err("woff1"));
        assert_eq!(sniff_font(b"\0\x01\0\0\0\x05"), Err("damaged"));
        assert_eq!(sniff_font(b"hello"), Err("format"));
    }

    #[tokio::test]
    async fn a_new_wallpaper_replaces_the_old_one_and_is_served_in_ranges() {
        let (_root, files) = files();
        let first = files.import_picture("wallpaper", Body::from(&b"\xff\xd8\xffone"[..])).await;
        let second = files.import_picture("wallpaper", Body::from(&b"\xff\xd8\xfftwo"[..])).await;
        assert_eq!(files.import_picture("wallpaper", Body::from("text")).await["error"], "format");
        assert_eq!(files.import_picture("wallpaper", Body::empty()).await["error"], "empty");
        let name = |value: &Value| value["name"].as_str().unwrap().to_string();
        assert_eq!(files.picture("wallpaper", &name(&first), &HeaderMap::new()).await.status(), StatusCode::NOT_FOUND);
        let mut headers = HeaderMap::new();
        headers.insert(header::RANGE, "bytes=3-".parse().unwrap());
        let answer = files.picture("wallpaper", &name(&second), &headers).await;
        assert_eq!(answer.status(), StatusCode::PARTIAL_CONTENT);
        assert_eq!(&axum::body::to_bytes(answer.into_body(), 100).await.unwrap()[..], b"two");
        assert_eq!(files.picture("wallpaper", "../library.db", &HeaderMap::new()).await.status(), StatusCode::NOT_FOUND);
    }

    #[tokio::test]
    async fn clip_pieces_are_joined_and_forgotten() {
        let (_root, files) = files();
        let id = new_name();
        assert!(files.receive_clip(&id, "video", Body::from("ab")).await);
        assert!(files.receive_clip(&id, "video", Body::from("cd")).await);
        let file = files.clip_part(&id, "video").unwrap();
        assert_eq!(std::fs::read(&file).unwrap(), b"abcd");
        files.forget_clip(&id).await;
        assert!(!file.exists());
        assert!(!files.receive_clip("../x", "video", Body::from("a")).await);
    }
}
