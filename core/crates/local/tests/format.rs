use nuvo_local::format::{extension_for, input_format};

#[test]
fn extensions_follow_the_cached_format() {
    assert_eq!(extension_for("audio/mpeg", None), "mp3");
    assert_eq!(extension_for("audio/mp4", Some("mp4a.40.2")), "m4a");
    assert_eq!(extension_for("audio/ogg; codecs=\"opus\"", Some("opus")), "opus");
    assert_eq!(extension_for("audio/ogg", Some("vorbis")), "ogg");
    assert_eq!(extension_for("audio/webm", Some("opus")), "webm");
    assert_eq!(extension_for("audio/flac", None), "flac");
    assert_eq!(extension_for("text/html", None), "bin");
}

#[test]
fn ffmpeg_is_told_the_input_format_it_should_expect() {
    assert_eq!(input_format("mp3"), Some("mp3"));
    assert_eq!(input_format("m4a"), Some("mov"));
    assert_eq!(input_format("webm"), Some("matroska"));
    assert_eq!(input_format("opus"), Some("ogg"));
    assert_eq!(input_format("bin"), None);
}
