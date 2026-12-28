use std::net::{IpAddr, SocketAddr, UdpSocket};
use std::path::PathBuf;
use std::process::ExitCode;

use nuvo_sync::{DEFAULT_PORT, Registration};
use nuvo_sync_server::store::{Store, random_hex};
use nuvo_sync_server::{Options, router};

const HELP: &str = "nuvo-sync-server: keeps the liked songs and playlists of WaVe and gives them to your other devices.

Usage: nuvo-sync-server [options]
  --port N              port to listen on (NUVO_SYNC_PORT, default 4747)
  --host ADDRESS        address to listen on (NUVO_SYNC_HOST, default 0.0.0.0)
  --data FILE           the database, or a folder for it (NUVO_SYNC_DATA, default nuvo-sync.db next to the program)
  --closed              no new accounts (NUVO_SYNC_CLOSED=1)
  --behind-proxy        a reverse proxy stands in front (NUVO_SYNC_BEHIND_PROXY=1)
  --users               list the accounts and exit
  --reset-password NAME give the account a new random password and exit
";

struct Args {
    port: u16,
    host: IpAddr,
    data: PathBuf,
    closed: bool,
    behind_proxy: bool,
    users: bool,
    reset: Option<String>,
}

fn setting(name: &str) -> Option<String> {
    std::env::var(name).ok().filter(|value| !value.trim().is_empty())
}

fn parse(mut args: impl Iterator<Item = String>) -> Result<Args, String> {
    let beside = std::env::current_exe().ok().and_then(|exe| exe.parent().map(|dir| dir.join("nuvo-sync.db")));
    let number = |text: String| text.parse::<u16>().map_err(|_| format!("bad port: {text}"));
    let address = |text: String| text.parse::<IpAddr>().map_err(|_| format!("bad address: {text}"));
    let mut out = Args {
        port: setting("NUVO_SYNC_PORT").map(number).transpose()?.unwrap_or(DEFAULT_PORT),
        host: setting("NUVO_SYNC_HOST").map(address).transpose()?.unwrap_or(IpAddr::from([0, 0, 0, 0])),
        data: setting("NUVO_SYNC_DATA").map(PathBuf::from).or(beside).unwrap_or_else(|| "nuvo-sync.db".into()),
        closed: setting("NUVO_SYNC_CLOSED").is_some_and(|value| value == "1"),
        behind_proxy: setting("NUVO_SYNC_BEHIND_PROXY").is_some_and(|value| value == "1"),
        users: false,
        reset: None,
    };
    while let Some(arg) = args.next() {
        let mut value = || args.next().ok_or(format!("{arg} needs a value"));
        match arg.as_str() {
            "--port" => out.port = number(value()?)?,
            "--host" => out.host = address(value()?)?,
            "--data" => out.data = value()?.into(),
            "--closed" => out.closed = true,
            "--behind-proxy" => out.behind_proxy = true,
            "--users" => out.users = true,
            "--reset-password" => out.reset = Some(value()?),
            _ => return Err(HELP.into()),
        }
    }
    Ok(out)
}

/// The address other devices at home reach this computer by. Connecting a UDP socket sends nothing.
fn home_address() -> Option<IpAddr> {
    let socket = UdpSocket::bind("0.0.0.0:0").ok()?;
    socket.connect("192.0.2.1:9").ok()?;
    socket.local_addr().ok().map(|at| at.ip())
}

async fn serve(mut args: Args) -> Result<(), String> {
    if args.data.is_dir() {
        args.data.push("nuvo-sync.db");
    }
    if let Some(dir) = args.data.parent().filter(|dir| !dir.as_os_str().is_empty()) {
        std::fs::create_dir_all(dir).map_err(|err| format!("{}: {err}", dir.display()))?;
    }
    let store = Store::open(&args.data).map_err(|err| format!("{}: {err}", args.data.display()))?;
    if args.users {
        for (name, records) in store.users().map_err(|err| err.to_string())? {
            println!("{name}: {records}");
        }
        return Ok(());
    }
    if let Some(user) = &args.reset {
        let password = random_hex::<8>();
        if !store.reset_password(user, &password).map_err(|err| err.to_string())? {
            return Err(format!("no account named {user}"));
        }
        println!("New password of {user}: {password}");
        return Ok(());
    }
    store.tidy().map_err(|err| err.to_string())?;
    let registration = if args.closed { Registration::Closed } else { Registration::Open };
    let app = router(store, Options { registration, behind_proxy: args.behind_proxy });
    let at = SocketAddr::new(args.host, args.port);
    let listener = tokio::net::TcpListener::bind(at).await.map_err(|err| format!("cannot listen on {at}: {err}"))?;
    println!("WaVe sync server / сервер синхронизации WaVe");
    println!("  database / база:            {}", args.data.display());
    println!("  this computer / этот ПК:    http://127.0.0.1:{}", args.port);
    if args.host.is_unspecified()
        && let Some(ip) = home_address()
    {
        println!("  phone at home / телефон:    http://{ip}:{}", args.port);
    }
    println!("Keep this window open. / Не закрывайте это окно, пока нужна синхронизация.");
    axum::serve(listener, app.into_make_service_with_connect_info::<SocketAddr>())
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
        })
        .await
        .map_err(|err| err.to_string())
}

#[tokio::main]
async fn main() -> ExitCode {
    let result = match parse(std::env::args().skip(1)) {
        Ok(args) => serve(args).await,
        Err(message) => Err(message),
    };
    match result {
        Ok(()) => ExitCode::SUCCESS,
        Err(message) => {
            eprintln!("{message}");
            ExitCode::FAILURE
        }
    }
}
