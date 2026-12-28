use std::path::PathBuf;
use std::sync::Mutex;
use std::sync::mpsc;
use std::time::Duration;

use nuvo_crypto::FileKeyStore;
use nuvo_fetch::tools::ToolEnv;
use nuvo_lastfm::LASTFM_URL;
use nuvo_listenbrainz::LISTENBRAINZ_URL;
use nuvo_lyrics::{AMLL_URL, LRCLIB_URL};
use nuvo_recognize::{Pace, SHAZAM_URL};
use nuvo_server::paths::{Paths, ensure_private_dir};
use nuvo_server::{Config, Edition, logging, run};
use serde::Deserialize;

use crate::files::Files;
use crate::gateway::{Gateway, Options, bind};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct StartOptions {
    /// The app's private folder.
    root: PathBuf,
    /// Holds links to the helper programs shipped inside the app; Android runs nothing downloaded.
    tools: PathBuf,
    token: String,
    page_key: String,
    native_key: String,
    movies: PathBuf,
    /// The port of the last run, or 0.
    port: u16,
}

static FAILURE: Mutex<String> = Mutex::new(String::new());

pub fn note_failure(text: &str) {
    *FAILURE.lock().expect("failure lock") = text.to_string();
}

pub fn failure() -> String {
    FAILURE.lock().expect("failure lock").clone()
}

pub fn start(options: &str) -> Result<u16, String> {
    let options: StartOptions = serde_json::from_str(options).map_err(|err| format!("bad start options: {err}"))?;
    if options.token.len() < 32 || options.page_key.len() < 32 || options.native_key.len() < 32 {
        return Err("the keys are too short".into());
    }
    let paths = Paths::under(&options.root);
    if let Some(dir) = paths.log.parent() {
        ensure_private_dir(dir).map_err(|err| err.to_string())?;
    }
    if let Err(err) = logging::init(&paths.log) {
        eprintln!("nuvo-core: cannot open the log: {err}");
    }
    let files = Files::new(&options.root);
    let runtime = tokio::runtime::Builder::new_multi_thread().enable_all().thread_name("nuvo-core").build().map_err(|err| err.to_string())?;
    let (told, port) = mpsc::channel();
    let socket = paths.socket.clone();
    let config = Config {
        env: ToolEnv { managed: Some(options.tools), path: None, home: None },
        paths,
        edition: Edition::Plain,
        token: options.token.clone(),
        lrclib_url: LRCLIB_URL.into(),
        amll_url: AMLL_URL.into(),
        shazam_url: SHAZAM_URL.into(),
        lastfm_url: LASTFM_URL.into(),
        listenbrainz_url: LISTENBRAINZ_URL.into(),
        pace: Pace::SHAZAM,
        exit_on_stdin_eof: false,
        net_rewrite: None,
        tools_url: None,
        test: Default::default(),
    };
    let key_file = config.paths.db.with_file_name("master.key");
    std::thread::Builder::new()
        .name("nuvo-core-main".into())
        .spawn(move || {
            runtime.block_on(async move {
                let listener = match bind(options.port).await {
                    Ok(listener) => listener,
                    Err(err) => return drop(told.send(Err(err.to_string()))),
                };
                let port = listener.local_addr().map(|at| at.port()).unwrap_or_default();
                let gateway = Gateway::new(Options { socket, token: options.token, page_key: options.page_key, native_key: options.native_key, port, files, movies: options.movies });
                let gateway = match gateway {
                    Ok(gateway) => gateway,
                    Err(err) => return drop(told.send(Err(err.to_string()))),
                };
                let _ = told.send(Ok(port));
                let core = run(config, Box::new(FileKeyStore::new(key_file)));
                tokio::select! {
                    result = core => if let Err(err) = result {
                        tracing::error!(%err, "nuvo-core stopped");
                        note_failure(&err.to_string());
                    },
                    result = axum::serve(listener, gateway.router()) => if let Err(err) = result {
                        tracing::error!(%err, "the page's door closed");
                    },
                }
            });
        })
        .map_err(|err| err.to_string())?;
    port.recv_timeout(Duration::from_secs(20)).map_err(|_| "the core did not start in time".to_string())?
}
