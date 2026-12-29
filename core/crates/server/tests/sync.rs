mod common;

use std::net::SocketAddr;

use axum::body::Body;
use axum::http::{Request, StatusCode};
use common::{TOKEN, TestCore, call, core};
use http_body_util::BodyExt;
use nuvo_server::sync::sync_now;
use nuvo_sync::Registration;
use nuvo_sync_server::store::Store;
use nuvo_sync_server::{Options, router};
use serde_json::{Value, json};
use tempfile::TempDir;
use tower::ServiceExt;

struct Server {
    dir: TempDir,
    url: String,
    task: tokio::task::JoinHandle<()>,
}

async fn serve_at(dir: TempDir, port: u16, options: Options) -> Server {
    let app = router(Store::open(&dir.path().join("sync.db")).unwrap(), options);
    let listener = tokio::net::TcpListener::bind(("127.0.0.1", port)).await.unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    let task = tokio::spawn(async move { axum::serve(listener, app.into_make_service_with_connect_info::<SocketAddr>()).await.unwrap() });
    Server { dir, url, task }
}

async fn server() -> Server {
    serve_at(tempfile::tempdir().unwrap(), 0, Options { registration: Registration::Open, behind_proxy: false }).await
}

fn track(id: &str) -> Value {
    json!({ "id": id, "title": format!("Song {id}"), "artists": [{ "id": "a", "name": "Artist" }], "durationMs": 1000 })
}

async fn sign_in(device: &TestCore, server: &Server, create: bool) -> (StatusCode, Value) {
    let form = json!({ "url": server.url, "user": "Anna", "password": "a long password", "create": create });
    call(&device.app, "PUT", "/v1/sync/account", Some(form)).await
}

async fn ok(device: &TestCore, method: &str, path: &str, body: Option<Value>) -> Value {
    let (status, value) = call(&device.app, method, path, body).await;
    assert!(status.is_success(), "{method} {path}: {status} {value}");
    value
}

async fn like(device: &TestCore, id: &str) {
    ok(device, "PUT", &format!("/v1/me/library/tracks/{id}"), Some(json!({ "track": track(id), "trackSnapshot": track(id) }))).await;
}

async fn liked(device: &TestCore) -> Vec<String> {
    let mut ids: Vec<String> = serde_json::from_value(ok(device, "GET", "/v1/me/library/track-ids", None).await["ids"].clone()).unwrap();
    ids.sort();
    ids
}

async fn playlist(device: &TestCore, title: &str, tracks: &[&str]) -> String {
    let id = ok(device, "POST", "/v1/me/playlists", Some(json!({ "title": title }))).await["id"].as_str().unwrap().to_string();
    add(device, &id, tracks).await;
    id
}

async fn add(device: &TestCore, playlist: &str, tracks: &[&str]) {
    let tracks: Vec<Value> = tracks.iter().map(|id| track(id)).collect();
    ok(device, "POST", &format!("/v1/me/playlists/{playlist}/tracks"), Some(json!({ "tracks": tracks }))).await;
}

async fn songs(device: &TestCore, playlist: &str) -> Vec<String> {
    let detail = ok(device, "GET", &format!("/v1/me/playlists/{playlist}"), None).await;
    detail["items"].as_array().unwrap().iter().map(|item| item["track"]["id"].as_str().unwrap().to_string()).collect()
}

async fn titles(device: &TestCore) -> Vec<String> {
    let list = ok(device, "GET", "/v1/me/playlists", None).await;
    let list = list["items"].as_array().unwrap().clone();
    let mut titles: Vec<String> = list.iter().map(|playlist| playlist["title"].as_str().unwrap().to_string()).collect();
    titles.sort();
    titles
}

async fn sync(devices: &[&TestCore]) {
    for device in devices {
        sync_now(&device.state).await.unwrap();
    }
}

/// Two devices that share one account and have met.
async fn pair() -> (Server, TestCore, TestCore) {
    let (server, pc, phone) = (server().await, core(), core());
    let (status, body) = sign_in(&pc, &server, true).await;
    assert_eq!((status, body["account"]["user"].as_str()), (StatusCode::OK, Some("Anna")));
    assert_eq!(sign_in(&phone, &server, false).await.0, StatusCode::OK);
    sync(&[&pc, &phone]).await;
    (server, pc, phone)
}

#[tokio::test(flavor = "multi_thread")]
async fn a_like_can_be_restored_after_both_devices_saw_its_deletion() {
    let (_server, pc, phone) = pair().await;
    like(&pc, "one").await;
    sync(&[&pc, &phone]).await;
    ok(&phone, "DELETE", "/v1/me/library/tracks/one", None).await;
    sync(&[&phone, &pc]).await;
    assert!(liked(&pc).await.is_empty());
    like(&pc, "one").await;
    sync(&[&pc, &phone, &pc]).await;
    assert_eq!(liked(&phone).await, ["one"]);
    assert!(ok(&pc, "GET", "/v1/sync/status", None).await["lastError"].is_null());
}

#[tokio::test(flavor = "multi_thread")]
async fn two_libraries_become_one_and_follow_each_other() {
    let (server, pc, phone) = (server().await, core(), core());
    like(&pc, "one").await;
    like(&pc, "both").await;
    let road = playlist(&pc, "Road", &["one", "two", "three"]).await;
    ok(&pc, "PUT", "/v1/me/library/albums/al", Some(json!({ "snapshot": { "id": "al", "title": "Album" } }))).await;
    like(&phone, "both").await;
    like(&phone, "three").await;
    playlist(&phone, "Phone", &["five"]).await;

    sign_in(&pc, &server, true).await;
    sign_in(&phone, &server, false).await;
    sync(&[&pc, &phone, &pc]).await;
    for device in [&pc, &phone] {
        assert_eq!(liked(device).await, ["both", "one", "three"]);
        assert_eq!(titles(device).await, ["Phone", "Road"]);
        assert_eq!(songs(device, &road).await, ["one", "two", "three"]);
        assert!(ok(device, "GET", "/v1/me/library/albums", None).await.to_string().contains("Album"));
    }

    ok(&phone, "DELETE", "/v1/me/library/tracks/one", None).await;
    ok(&phone, "PATCH", &format!("/v1/me/playlists/{road}"), Some(json!({ "title": "Long road" }))).await;
    add(&phone, &road, &["six"]).await;
    let detail = ok(&phone, "GET", &format!("/v1/me/playlists/{road}"), None).await;
    let first = detail["items"][0]["id"].as_str().unwrap().to_string();
    ok(&phone, "DELETE", &format!("/v1/me/playlists/{road}/items/{first}"), None).await;
    sync(&[&phone, &pc]).await;
    assert_eq!(liked(&pc).await, ["both", "three"]);
    assert_eq!(titles(&pc).await, ["Long road", "Phone"]);
    assert_eq!(songs(&pc, &road).await, ["two", "three", "six"]);

    let before = ok(&pc, "GET", "/v1/sync/status", None).await;
    sync(&[&pc, &phone]).await;
    let after = ok(&pc, "GET", "/v1/sync/status", None).await;
    assert_eq!(before["changes"], after["changes"], "nothing new, nothing to read again");
    assert_eq!(after["lastError"], Value::Null);
}

#[tokio::test(flavor = "multi_thread")]
async fn changes_on_both_sides_are_both_kept() {
    let (_server, pc, phone) = pair().await;
    let mix = playlist(&pc, "Mix", &["one"]).await;
    sync(&[&pc, &phone]).await;
    add(&pc, &mix, &["pc", "same"]).await;
    add(&phone, &mix, &["phone", "same"]).await;
    like(&pc, "x").await;
    like(&phone, "y").await;
    sync(&[&pc, &phone, &pc]).await;
    let mut merged = songs(&pc, &mix).await;
    assert_eq!(merged, songs(&phone, &mix).await, "the same order on both");
    merged.sort();
    assert_eq!(merged, ["one", "pc", "phone", "same"]);
    assert_eq!((liked(&pc).await, liked(&phone).await), (vec!["x".to_string(), "y".into()], vec!["x".to_string(), "y".into()]));
}

#[tokio::test(flavor = "multi_thread")]
async fn a_deleted_playlist_goes_unless_somebody_added_to_it() {
    let (_server, pc, phone) = pair().await;
    let (old, alive) = (playlist(&pc, "Old", &["one"]).await, playlist(&pc, "Alive", &["one", "two"]).await);
    sync(&[&pc, &phone]).await;
    for id in [&old, &alive] {
        ok(&pc, "DELETE", &format!("/v1/me/playlists/{id}"), None).await;
    }
    add(&phone, &alive, &["three"]).await;
    sync(&[&pc, &phone, &pc]).await;
    for device in [&pc, &phone] {
        assert_eq!(titles(device).await, ["Alive"]);
        assert_eq!(songs(device, &alive).await, ["one", "two", "three"]);
    }
    // the other way round: the addition reaches the server first, the deletion is still on its way
    ok(&pc, "DELETE", &format!("/v1/me/playlists/{alive}"), None).await;
    add(&phone, &alive, &["four"]).await;
    sync(&[&phone, &pc, &phone]).await;
    for device in [&pc, &phone] {
        assert_eq!(songs(device, &alive).await, ["one", "two", "three", "four"]);
    }
}

#[tokio::test(flavor = "multi_thread")]
async fn a_new_device_gets_everything_and_a_new_server_deletes_nothing() {
    let (first, pc, phone) = pair().await;
    let many: Vec<Value> = (0..1300).map(|n| track(&format!("t{n}"))).collect();
    // straight into the library: the route compares every song with every other, which takes a debug build minutes
    pc.state.data().unwrap().db.call(move |conn| nuvo_store::library::like_many(conn, &many, 1)).await.unwrap();
    let big = playlist(&pc, "Big", &["one", "two"]).await;
    sync(&[&pc]).await;
    let fresh = core();
    sign_in(&fresh, &first, false).await;
    sync(&[&fresh, &phone]).await;
    assert_eq!((liked(&fresh).await.len(), liked(&phone).await.len()), (1300, 1300));
    assert_eq!(songs(&fresh, &big).await, ["one", "two"]);

    // the server's computer was wiped: the same address, an empty database
    let port = first.url.rsplit(':').next().unwrap().parse().unwrap();
    first.task.abort();
    let _ = first.task.await;
    let second = serve_at(tempfile::tempdir().unwrap(), port, Options { registration: Registration::Open, behind_proxy: false }).await;
    assert!(sync_now(&pc.state).await.is_err());
    assert_eq!(ok(&pc, "GET", "/v1/sync/status", None).await["lastError"], "signed_out");
    assert_eq!(sign_in(&pc, &second, true).await.0, StatusCode::OK);
    sync(&[&pc]).await;
    assert_eq!(liked(&pc).await.len(), 1300);
    assert_eq!(sign_in(&phone, &second, false).await.0, StatusCode::OK);
    sync(&[&phone]).await;
    assert_eq!((liked(&phone).await.len(), songs(&phone, &big).await.len()), (1300, 2));
    drop((first.dir, second));
}

#[tokio::test(flavor = "multi_thread")]
async fn signing_in_says_what_is_wrong_and_signing_out_keeps_the_library() {
    let (server, pc, _phone) = pair().await;
    let code = |answer: (StatusCode, Value)| answer.1["code"].as_str().unwrap_or_default().to_string();
    let form = |user: &str, password: &str, create: bool| Some(json!({ "url": server.url, "user": user, "password": password, "create": create }));
    let other = core();
    assert_eq!(code(call(&other.app, "PUT", "/v1/sync/account", form("anna", "wrong password", false)).await), "SYNC_WRONG_PASSWORD");
    assert_eq!(code(call(&other.app, "PUT", "/v1/sync/account", form("ANNA", "a long password", true)).await), "SYNC_TAKEN");
    assert_eq!(code(call(&other.app, "PUT", "/v1/sync/account", form("bob", "short", true)).await), "SYNC_INVALID");
    let gone = Some(json!({ "url": "http://127.0.0.1:9", "user": "a", "password": "b" }));
    assert_eq!(code(call(&other.app, "PUT", "/v1/sync/account", gone).await), "SYNC_UNREACHABLE");
    assert_eq!(ok(&other, "GET", "/v1/sync/status", None).await["account"], Value::Null);

    like(&pc, "one").await;
    sync(&[&pc]).await;
    assert_eq!(ok(&pc, "DELETE", "/v1/sync/account", None).await["account"], Value::Null);
    assert_eq!(liked(&pc).await, ["one"]);
    sync(&[&pc]).await;
    sign_in(&pc, &server, false).await;
    sync(&[&pc]).await;
    assert_eq!(liked(&pc).await, ["one"]);
}

#[tokio::test(flavor = "multi_thread")]
async fn accounts_do_not_see_each_other() {
    let (server, pc, _phone) = pair().await;
    like(&pc, "secret").await;
    sync(&[&pc]).await;
    let bob = core();
    let form = json!({ "url": server.url, "user": "bob", "password": "another password", "create": true });
    assert_eq!(call(&bob.app, "PUT", "/v1/sync/account", Some(form)).await.0, StatusCode::OK);
    sync(&[&bob]).await;
    assert!(liked(&bob).await.is_empty());
    // and nobody reads anything without a session
    let client = reqwest::Client::new();
    for token in ["", "0000"] {
        let answer = client.get(format!("{}/v1/records", server.url)).bearer_auth(token).send().await.unwrap();
        assert_eq!(answer.status().as_u16(), 401);
    }
}

const PNG: &[u8] = b"\x89PNG\r\n\x1a\nfirst";

async fn raw(device: &TestCore, method: &str, path: &str, body: &[u8]) -> (StatusCode, Vec<u8>) {
    let request = Request::builder().method(method).uri(path).header("authorization", format!("Bearer {TOKEN}")).body(Body::from(body.to_vec())).unwrap();
    let answer = device.app.clone().oneshot(request).await.unwrap();
    (answer.status(), answer.into_body().collect().await.unwrap().to_bytes().to_vec())
}

fn code(answer: &(StatusCode, Value)) -> &str {
    answer.1["code"].as_str().unwrap_or_default()
}

#[tokio::test(flavor = "multi_thread")]
async fn a_new_name_and_picture_reach_the_other_device() {
    let (server, pc, phone) = pair().await;
    let bob = core();
    let form = json!({ "url": server.url, "user": "bob", "password": "another password", "create": true });
    assert_eq!(call(&bob.app, "PUT", "/v1/sync/account", Some(form)).await.0, StatusCode::OK);
    assert_eq!(code(&call(&pc.app, "PUT", "/v1/sync/name", Some(json!({ "user": "BOB" }))).await), "SYNC_TAKEN");
    assert_eq!(code(&call(&pc.app, "PUT", "/v1/sync/name", Some(json!({ "user": "a b" }))).await), "SYNC_INVALID");
    like(&pc, "one").await;
    let renamed = ok(&pc, "PUT", "/v1/sync/name", Some(json!({ "user": "Annie" }))).await;
    assert_eq!(renamed["account"]["user"], "Annie");

    assert_eq!(raw(&pc, "PUT", "/v1/sync/avatar", b"<svg/>").await.0, StatusCode::BAD_REQUEST);
    assert_eq!(raw(&pc, "GET", "/v1/sync/avatar", b"").await.0, StatusCode::NOT_FOUND);
    assert_eq!(raw(&pc, "PUT", "/v1/sync/avatar", PNG).await.0, StatusCode::OK);
    sync(&[&pc, &phone]).await;
    let there = ok(&phone, "GET", "/v1/sync/status", None).await["account"].clone();
    assert_eq!(there, ok(&pc, "GET", "/v1/sync/status", None).await["account"]);
    assert_eq!(there["user"], "Annie");
    assert!(there["avatar"].is_string());
    assert_eq!(raw(&phone, "GET", "/v1/sync/avatar", b"").await, (StatusCode::OK, PNG.to_vec()));
    assert_eq!(liked(&phone).await, ["one"]);

    ok(&phone, "DELETE", "/v1/sync/avatar", None).await;
    sync(&[&pc]).await;
    assert_eq!(ok(&pc, "GET", "/v1/sync/status", None).await["account"]["avatar"], Value::Null);
    assert_eq!(raw(&pc, "GET", "/v1/sync/avatar", b"").await.0, StatusCode::NOT_FOUND);

    // the old name is free again, the new one signs in
    let anna = core();
    assert_eq!(sign_in(&anna, &server, true).await.0, StatusCode::OK);
    let annie = json!({ "url": server.url, "user": "annie", "password": "a long password" });
    assert_eq!(call(&core().app, "PUT", "/v1/sync/account", Some(annie)).await.0, StatusCode::OK);
}

#[tokio::test(flavor = "multi_thread")]
async fn a_new_password_puts_the_other_devices_out() {
    let (server, pc, phone) = pair().await;
    let change = |current: &str, password: &str| Some(json!({ "current": current, "password": password }));
    assert_eq!(code(&call(&pc.app, "PUT", "/v1/sync/password", change("wrong password", "the next password")).await), "SYNC_WRONG_PASSWORD");
    assert_eq!(code(&call(&pc.app, "PUT", "/v1/sync/password", change("a long password", "short")).await), "SYNC_INVALID");
    ok(&pc, "PUT", "/v1/sync/password", change("a long password", "the next password")).await;
    like(&pc, "one").await;
    sync(&[&pc]).await;
    assert!(sync_now(&phone.state).await.is_err());
    assert_eq!(ok(&phone, "GET", "/v1/sync/status", None).await["lastError"], "signed_out");
    assert_eq!(code(&sign_in(&phone, &server, false).await), "SYNC_WRONG_PASSWORD");
    let form = json!({ "url": server.url, "user": "Anna", "password": "the next password" });
    ok(&phone, "PUT", "/v1/sync/account", Some(form)).await;
    sync(&[&phone]).await;
    assert_eq!(liked(&phone).await, ["one"]);
}

#[tokio::test(flavor = "multi_thread")]
async fn two_accounts_on_one_device_do_not_mix() {
    let (server, pc, phone) = pair().await;
    like(&pc, "annas").await;
    let mix = playlist(&pc, "Annas", &["one", "two"]).await;
    ok(&pc, "DELETE", "/v1/sync/account", None).await;
    assert_eq!(liked(&pc).await, ["annas"], "signing out alone takes nothing away");

    let bob = json!({ "url": server.url, "user": "bob", "password": "another password", "create": true });
    ok(&pc, "PUT", "/v1/sync/account", Some(bob.clone())).await;
    assert!(liked(&pc).await.is_empty() && titles(&pc).await.is_empty());
    like(&pc, "bobs").await;
    sync(&[&pc]).await;
    ok(&pc, "DELETE", "/v1/sync/account", None).await;

    sign_in(&pc, &server, false).await;
    sync(&[&pc, &phone]).await;
    for device in [&pc, &phone] {
        assert_eq!(liked(device).await, ["annas"]);
        assert_eq!(songs(device, &mix).await, ["one", "two"]);
    }

    // signed out while the server was away: nothing says the last song is safe there, so nothing is taken off
    like(&pc, "late").await;
    server.task.abort();
    let _ = server.task.await;
    ok(&pc, "DELETE", "/v1/sync/account", None).await;
    let other = self::server().await;
    ok(&pc, "PUT", "/v1/sync/account", Some(json!({ "url": other.url, "user": "bob", "password": "another password", "create": true }))).await;
    sync(&[&pc]).await;
    assert_eq!(liked(&pc).await, ["annas", "late"]);
}

#[tokio::test(flavor = "multi_thread")]
async fn a_closed_server_takes_no_new_accounts() {
    let server = serve_at(tempfile::tempdir().unwrap(), 0, Options { registration: Registration::Closed, behind_proxy: false }).await;
    assert_eq!(code(&sign_in(&core(), &server, true).await), "SYNC_CLOSED");
}

async fn enter(device: &TestCore, server: &Server, user: &str) {
    let form = json!({ "url": server.url, "user": user, "password": "a long password", "create": true });
    ok(device, "PUT", "/v1/sync/account", Some(form)).await;
}

async fn listen(device: &TestCore, id: &str, at: i64, ms: i64) {
    let event = json!({ "trackId": id, "trackSnapshot": track(id), "listeningSessionId": "s", "startedAt": at, "playedDurationMs": ms, "endReason": "complete", "completed": true });
    ok(device, "POST", "/v1/me/playback/events", Some(event)).await;
}

#[tokio::test]
async fn the_administrator_closes_opens_and_deletes_an_account() {
    let server = server().await;
    let (anna, boss) = (core(), core());
    enter(&anna, &server, "Anna").await;
    enter(&boss, &server, "missed").await;
    like(&anna, "liked").await;
    sync_now(&anna.state).await.unwrap();
    sync_now(&boss.state).await.unwrap();
    let users = ok(&boss, "GET", "/v1/sync/admin", None).await["users"].clone();
    let of = |name: &str| users.as_array().unwrap().iter().find(|user| user["name"] == name).unwrap().clone();
    let (id, own) = (of("Anna")["id"].clone(), of("missed")["id"].clone());
    let (path, ban) = (format!("/v1/sync/admin/{id}"), format!("/v1/sync/admin/{id}/ban"));

    assert!(!call(&anna.app, "PUT", &format!("/v1/sync/admin/{own}/ban"), Some(json!({ "banned": true }))).await.0.is_success(), "an ordinary account bans nobody");
    assert!(!call(&anna.app, "DELETE", &path, None).await.0.is_success());
    for (method, path, body) in [("PUT", format!("/v1/sync/admin/{own}/ban"), Some(json!({ "banned": true }))), ("DELETE", format!("/v1/sync/admin/{own}"), None)] {
        assert!(!call(&boss.app, method, &path, body).await.0.is_success(), "the administrator's account stays");
    }

    assert!(call(&boss.app, "PUT", &ban, Some(json!({ "banned": true }))).await.0.is_success());
    assert!(sync_now(&anna.state).await.is_err());
    assert_eq!(ok(&anna, "GET", "/v1/sync/status", None).await["lastError"], "banned");
    assert!(ok(&boss, "GET", &path, None).await["user"]["bannedAt"].is_i64());

    assert!(call(&boss.app, "PUT", &ban, Some(json!({ "banned": false }))).await.0.is_success());
    sync_now(&anna.state).await.unwrap();
    assert_eq!(ok(&anna, "GET", "/v1/sync/status", None).await["lastError"], Value::Null, "the device goes on by itself");

    assert!(call(&boss.app, "DELETE", &path, None).await.0.is_success());
    let left = ok(&boss, "GET", "/v1/sync/admin", None).await;
    assert_eq!((&left["totalUsers"], &left["totalRecords"]), (&json!(1), &json!(0)), "nothing of the account is left");
    assert!(sync_now(&anna.state).await.is_err());
    server.task.abort();
}

#[tokio::test]
async fn a_plan_is_given_seen_and_taken_by_the_administrator_alone() {
    let server = server().await;
    let (anna, boss) = (core(), core());
    enter(&anna, &server, "Anna").await;
    enter(&boss, &server, "missed").await;
    sync_now(&anna.state).await.unwrap();
    sync_now(&boss.state).await.unwrap();
    let users = ok(&boss, "GET", "/v1/sync/admin", None).await["users"].clone();
    let id = users.as_array().unwrap().iter().find(|user| user["name"] == "Anna").unwrap()["id"].clone();
    let path = format!("/v1/sync/admin/{id}/plan");
    let give = |tier: Value, days: Value| Some(json!({ "tier": tier, "days": days }));

    assert!(!call(&anna.app, "PUT", &path, give(json!("pro"), Value::Null)).await.0.is_success(), "nobody gives a plan to themselves");
    assert!(!call(&boss.app, "PUT", &path, give(json!("gold"), Value::Null)).await.0.is_success());
    assert!(!call(&boss.app, "PUT", &path, give(json!("pro"), json!(0))).await.0.is_success());

    assert!(call(&boss.app, "PUT", &path, give(json!("plus"), json!(30))).await.0.is_success());
    sync_now(&anna.state).await.unwrap();
    let account = ok(&anna, "GET", "/v1/sync/status", None).await["account"].clone();
    let month = account["planUntil"].as_i64().unwrap();
    assert_eq!(account["plan"], "plus");
    assert!(call(&boss.app, "PUT", &path, give(json!("plus"), json!(30))).await.0.is_success());
    let seen = ok(&boss, "GET", &format!("/v1/sync/admin/{id}"), None).await["user"]["plan"].clone();
    assert_eq!(seen["until"].as_i64().unwrap() - month, 30 * 24 * 60 * 60 * 1000, "a second month follows the first");

    assert!(call(&boss.app, "PUT", &path, give(json!("pro"), Value::Null)).await.0.is_success());
    sync_now(&anna.state).await.unwrap();
    let account = ok(&anna, "GET", "/v1/sync/status", None).await["account"].clone();
    assert_eq!((&account["plan"], &account["planUntil"]), (&json!("pro"), &Value::Null));

    assert!(call(&boss.app, "PUT", &path, give(Value::Null, Value::Null)).await.0.is_success());
    sync_now(&anna.state).await.unwrap();
    assert_eq!(ok(&anna, "GET", "/v1/sync/status", None).await["account"]["plan"], Value::Null);
    server.task.abort();
}

#[tokio::test]
async fn listening_goes_to_the_administrator_only_after_a_yes() {
    let server = server().await;
    let (anna, boss) = (core(), core());
    enter(&anna, &server, "Anna").await;
    enter(&boss, &server, "missed").await;
    let now = nuvo_store::now_ms();
    like(&anna, "liked").await;
    playlist(&anna, "Road", &["p1", "p2"]).await;
    listen(&anna, "before", now - 60_000, 30_000).await;
    sync_now(&anna.state).await.unwrap();
    sync_now(&boss.state).await.unwrap();

    let status = ok(&anna, "GET", "/v1/sync/status", None).await;
    assert_eq!((&status["account"]["sharePlays"], &status["account"]["admin"]), (&Value::Null, &json!(false)));
    assert_eq!(ok(&boss, "GET", "/v1/sync/status", None).await["account"]["admin"], true);
    assert!(!call(&anna.app, "GET", "/v1/sync/admin", None).await.0.is_success(), "an ordinary account sees nobody");

    let anna_of = |overview: &Value| overview["users"].as_array().unwrap().iter().find(|user| user["name"] == "Anna").unwrap().clone();
    let seen = anna_of(&ok(&boss, "GET", "/v1/sync/admin", None).await);
    assert_eq!((&seen["plays"], &seen["likes"], &seen["playlists"]), (&json!(0), &json!(1), &json!(1)));

    assert_eq!(ok(&anna, "PUT", "/v1/sync/plays", Some(json!({ "share": true }))).await["account"]["sharePlays"], true);
    listen(&anna, "x", now + 60_000, 40_000).await;
    listen(&anna, "x", now + 120_000, 50_000).await;
    sync_now(&anna.state).await.unwrap();
    sync_now(&anna.state).await.unwrap();
    let overview = ok(&boss, "GET", "/v1/sync/admin", None).await;
    let seen = anna_of(&overview);
    assert_eq!((&seen["plays"], &seen["listenedMs"], &overview["totalPlays"]), (&json!(2), &json!(90_000), &json!(2)), "nothing from before the yes, nothing twice");

    let details = ok(&boss, "GET", &format!("/v1/sync/admin/{}", seen["id"]), None).await;
    assert_eq!((&details["recent"][0]["title"], &details["recent"][0]["playedMs"]), (&json!("Song x"), &json!(50_000)));
    assert_eq!((&details["topTracks"][0]["plays"], &details["topArtists"][0]["title"]), (&json!(2), &json!("Artist")));
    assert_eq!(details["playlists"], json!([{ "title": "Road", "songs": 2 }]));
    let added = details["added"].as_array().unwrap();
    assert_eq!(added.len(), 3);
    let one = |title: &str| added.iter().find(|song| song["title"] == title).unwrap();
    assert_eq!((&one("Song liked")["playlist"], &one("Song p1")["playlist"], &one("Song p1")["artist"]), (&Value::Null, &json!("Road"), &json!("Artist")));

    // the rights go by the name, so it cannot be let go
    assert!(!call(&boss.app, "PUT", "/v1/sync/name", Some(json!({ "user": "other" }))).await.0.is_success());

    ok(&anna, "PUT", "/v1/sync/plays", Some(json!({ "share": false }))).await;
    listen(&anna, "y", now + 180_000, 40_000).await;
    sync_now(&anna.state).await.unwrap();
    assert_eq!(anna_of(&ok(&boss, "GET", "/v1/sync/admin", None).await)["plays"], 0, "off takes it back");
    server.task.abort();
}

async fn heard(device: &TestCore) -> (i64, i64) {
    let totals = ok(device, "GET", "/v1/stats/overview", None).await["totals"].clone();
    (totals["plays"].as_i64().unwrap(), totals["listenedMs"].as_i64().unwrap())
}

#[tokio::test]
async fn the_history_is_one_for_all_devices_of_an_account() {
    let server = server().await;
    let (pc, phone) = (core(), core());
    let now = nuvo_store::now_ms();
    listen(&pc, "before", now - 3_600_000, 40_000).await;
    assert_eq!(sign_in(&pc, &server, true).await.0, StatusCode::OK);
    assert_eq!(sign_in(&phone, &server, false).await.0, StatusCode::OK);
    for device in [&pc, &phone] {
        ok(device, "PUT", "/v1/sync/plays", Some(json!({ "share": true }))).await;
    }
    listen(&pc, "a", now + 10_000, 40_000).await;
    listen(&phone, "b", now + 60_000, 50_000).await;
    for device in [&pc, &phone, &pc, &phone] {
        sync_now(&device.state).await.unwrap();
    }
    assert_eq!((heard(&pc).await, heard(&phone).await), ((3, 130_000), (2, 90_000)), "each has the other's, nothing twice, nothing from before the yes");

    assert_eq!(ok(&pc, "PUT", "/v1/sync/plays", Some(json!({ "share": true, "past": true }))).await["account"]["sharePast"], true);
    for device in [&pc, &phone, &pc] {
        sync_now(&device.state).await.unwrap();
    }
    assert_eq!((heard(&pc).await, heard(&phone).await), ((3, 130_000), (3, 130_000)), "the older history joined");
    let top = ok(&phone, "GET", "/v1/stats/overview", None).await["top"]["tracks"].clone();
    assert!(top.as_array().unwrap().iter().any(|row| row["title"] == "Song before"), "{top}");

    // taken off on the phone: gone on the computer, and what comes later stays
    ok(&phone, "POST", "/v1/stats/delete", Some(json!({}))).await;
    for device in [&phone, &pc, &phone] {
        sync_now(&device.state).await.unwrap();
    }
    assert_eq!((heard(&pc).await.0, heard(&phone).await.0), (2, 0), "the past is gone, the plays dated after the deletion are not");
    server.task.abort();
}

async fn choose(device: &TestCore, names: &[&str]) {
    let artists: Vec<Value> = names.iter().map(|name| json!({ "id": format!("id-{name}"), "title": name, "cover": "https://example.com/a.jpg" })).collect();
    let tracks: Vec<Value> = names.iter().map(|name| json!({ "id": format!("hit-{name}"), "title": "Hit", "artists": [{ "id": format!("id-{name}"), "name": name }], "durationMs": 1000 })).collect();
    ok(device, "PUT", "/v1/recs/starters", Some(json!({ "artists": artists, "tracks": tracks }))).await;
}

async fn chosen(device: &TestCore) -> Vec<String> {
    let list = ok(device, "GET", "/v1/recs/starters", None).await;
    list["artists"].as_array().unwrap().iter().map(|artist| artist["title"].as_str().unwrap().to_string()).collect()
}

#[tokio::test(flavor = "multi_thread")]
async fn favourite_artists_are_the_same_on_all_devices_of_an_account() {
    let (server, pc, phone) = pair().await;
    assert!(chosen(&pc).await.is_empty());
    choose(&pc, &["Ann", "Bob", "Cid"]).await;
    sync(&[&pc, &phone]).await;
    assert_eq!(chosen(&phone).await, ["Ann", "Bob", "Cid"]);
    // the wave of the other device goes by them as well
    let taste = ok(&phone, "GET", "/v1/recs/wave/taste", None).await;
    assert_eq!(taste.as_array().unwrap().len(), 3);

    choose(&phone, &["Dan", "Bob", "Eve"]).await;
    sync(&[&phone, &pc]).await;
    assert_eq!(chosen(&pc).await, ["Dan", "Bob", "Eve"]);

    // a new device takes the account's choice over its own
    let tablet = core();
    choose(&tablet, &["Zed"]).await;
    sign_in(&tablet, &server, false).await;
    sync(&[&tablet, &pc]).await;
    assert_eq!(chosen(&tablet).await, ["Dan", "Bob", "Eve"]);
    assert_eq!(chosen(&pc).await, ["Dan", "Bob", "Eve"]);
    assert!(ok(&pc, "GET", "/v1/sync/status", None).await["lastError"].is_null());
}

#[tokio::test(flavor = "multi_thread")]
async fn a_server_that_does_not_know_favourite_artists_is_not_sent_them() {
    let device = core();
    choose(&device, &["Ann"]).await;
    let data = device.state.data().unwrap();
    let keys = |taste: bool| {
        let data = data.clone();
        async move { data.db.call(move |c| nuvo_store::sync::pending(c, taste)).await.unwrap().changes.into_iter().map(|change| change.key).collect::<Vec<_>>() }
    };
    assert!(keys(false).await.is_empty());
    assert_eq!(keys(true).await, ["taste:artists"]);
}
