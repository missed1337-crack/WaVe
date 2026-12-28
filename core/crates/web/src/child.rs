//! One visitor's core. It ends when the door closes its stdin.

use std::path::PathBuf;

use nuvo_crypto::FileKeyStore;
use nuvo_fetch::tools::ToolEnv;
use nuvo_lastfm::LASTFM_URL;
use nuvo_listenbrainz::LISTENBRAINZ_URL;
use nuvo_lyrics::{AMLL_URL, LRCLIB_URL};
use nuvo_recognize::{Pace, SHAZAM_URL};
use nuvo_server::paths::Paths;
use nuvo_server::{Config, Edition};

pub const ROOT: &str = "WAVE_CORE_ROOT";
pub const SOCKET: &str = "WAVE_CORE_SOCKET";
pub const TOKEN: &str = "WAVE_CORE_TOKEN";

pub async fn run() -> Result<(), String> {
    let need = |name: &str| std::env::var(name).map_err(|_| format!("{name} is not set"));
    let root = PathBuf::from(need(ROOT)?);
    let paths = Paths { socket: need(SOCKET)?.into(), ..Paths::under(&root) };
    let _ = nuvo_server::logging::init(&paths.log);
    let keys = FileKeyStore::new(paths.db.with_file_name("master.key"));
    let config = Config {
        env: ToolEnv { managed: None, path: std::env::var_os("PATH"), home: None },
        paths,
        edition: Edition::Plain,
        token: need(TOKEN)?,
        lrclib_url: LRCLIB_URL.into(),
        amll_url: AMLL_URL.into(),
        shazam_url: SHAZAM_URL.into(),
        lastfm_url: LASTFM_URL.into(),
        listenbrainz_url: LISTENBRAINZ_URL.into(),
        pace: Pace::SHAZAM,
        exit_on_stdin_eof: true,
        net_rewrite: None,
        tools_url: None,
        test: Default::default(),
    };
    let result = nuvo_server::run(config, Box::new(keys)).await.map_err(|err| err.to_string());
    // dropping the runtime would wait for the blocked read of stdin
    std::process::exit(i32::from(result.is_err()));
}
