//! `wave-web` serves the website and gives every visitor a core of their own; `wave-web core` is that core.

use std::process::ExitCode;

mod archive;
mod child;
mod door;
mod site;
mod visitors;

#[tokio::main]
async fn main() -> ExitCode {
    let result = if std::env::args().nth(1).as_deref() == Some("core") { child::run().await } else { door::run().await };
    match result {
        Ok(()) => ExitCode::SUCCESS,
        Err(err) => {
            eprintln!("wave-web: {err}");
            ExitCode::FAILURE
        }
    }
}
