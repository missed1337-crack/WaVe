/// The ffmpeg demuxer for an extension, so it never has to guess the input.
pub fn input_format(ext: &str) -> Option<&'static str> {
    match ext {
        "mp3" => Some("mp3"),
        "m4a" => Some("mov"),
        "aac" => Some("aac"),
        "flac" => Some("flac"),
        "ogg" | "opus" => Some("ogg"),
        "webm" => Some("matroska"),
        "wav" => Some("wav"),
        _ => None,
    }
}

pub fn extension_for(mime: &str, codec: Option<&str>) -> &'static str {
    let mime = mime.to_ascii_lowercase();
    let codec = codec.unwrap_or("").to_ascii_lowercase();
    if mime.starts_with("audio/mpeg") {
        "mp3"
    } else if mime.starts_with("audio/mp4") || mime.starts_with("video/mp4") {
        "m4a"
    } else if mime.starts_with("audio/aac") {
        "aac"
    } else if mime.starts_with("audio/flac") {
        "flac"
    } else if mime.starts_with("audio/ogg") {
        if codec.contains("vorbis") { "ogg" } else { "opus" }
    } else if mime.starts_with("audio/webm") || mime.starts_with("video/webm") {
        "webm"
    } else if mime.starts_with("audio/wav") || mime.starts_with("audio/x-wav") {
        "wav"
    } else {
        "bin"
    }
}
