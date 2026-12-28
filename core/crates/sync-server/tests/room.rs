use nuvo_sync_server::store::{Store, StoreError};
use serde_json::{Value, json};

const OLD: &str = "PRAGMA journal_mode = WAL;
  CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT NOT NULL, folded TEXT NOT NULL UNIQUE, password TEXT NOT NULL,
    library TEXT NOT NULL, seq INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
  INSERT INTO users VALUES (1, 'Anna', 'anna', 'x', 'l', 0, 0);";

#[test]
fn old_versions_take_no_room_on_the_server() {
    let store = tempfile::tempdir().unwrap();
    let path = store.path().join("sync.db");
    let server = Store::open(&path).unwrap();
    let user = server.session(&server.register("anna", "a long password").unwrap().token).unwrap();
    let size = || std::fs::read_dir(store.path()).unwrap().map(|file| file.unwrap().metadata().unwrap().len()).sum::<u64>();
    let mut seq = 0;
    let mut send = |value: Option<Value>| {
        let change = nuvo_sync::Change { key: "cover:p".into(), value, base: seq };
        let answer = server.push(user, &[change]).unwrap();
        assert!(answer.conflicts.is_empty());
        seq = answer.latest;
    };
    // two digits, so every version is as long as the others
    let picture = |round: usize| Some(json!({ "data": (10 + round).to_string().repeat(150_000) }));
    send(picture(0));
    server.tidy().unwrap();
    let once = size();
    (1..60).for_each(|round| send(picture(round)));
    server.tidy().unwrap();
    assert!(size() <= once + 64 * 1024, "{} after one, {} after sixty", once, size());
    assert_eq!(server.page(user, 0).unwrap().records.len(), 1);
    send(None);
    server.tidy().unwrap();
    assert!(size() < once - 200_000, "{} after the deletion", size());

    // a database from before the clean-up existed
    drop(server);
    let old = store.path().join("old.db");
    rusqlite::Connection::open(&old).unwrap().execute_batch(OLD).unwrap();
    drop(Store::open(&old).unwrap());
    let mode: i64 = rusqlite::Connection::open(&old).unwrap().query_row("PRAGMA auto_vacuum", [], |row| row.get(0)).unwrap();
    assert_eq!((mode, Store::open(&old).unwrap().users().unwrap()), (2, vec![("Anna".to_string(), 0)]));
}

#[test]
fn a_ban_keeps_the_account_and_a_deletion_leaves_nothing() {
    let store = tempfile::tempdir().unwrap();
    let path = store.path().join("sync.db");
    let server = Store::open(&path).unwrap();
    let token = server.register("anna", "a long password").unwrap().token;
    let user = server.session(&token).unwrap();
    let boss = server.session(&server.register("missed", "a long password").unwrap().token).unwrap();
    server.push(user, &[nuvo_sync::Change { key: "cover:p".into(), value: Some(json!({ "data": "x" })), base: 0 }]).unwrap();
    server.add_plays(user, &[nuvo_sync::Play { track: "t".into(), title: "T".into(), artist: "A".into(), started_at: 1, played_ms: 1 }]).unwrap();

    server.set_banned(user, true).unwrap();
    assert!(matches!(server.session(&token), Err(StoreError::Banned)));
    assert!(matches!(server.login("anna", "a long password"), Err(StoreError::Banned)));
    assert!(matches!(server.login("anna", "another password"), Err(StoreError::WrongPassword)), "a stranger does not learn of the ban");
    server.set_banned(user, false).unwrap();
    assert_eq!(server.session(&token).unwrap(), user);
    assert!(matches!(server.set_banned(boss, true), Err(StoreError::Invalid(_))));
    assert!(matches!(server.delete_user(boss), Err(StoreError::Invalid(_))));

    server.delete_user(user).unwrap();
    assert!(matches!(server.session(&token), Err(StoreError::SignedOut)));
    assert!(matches!(server.delete_user(user), Err(StoreError::NoAccount)));
    drop(server);
    let conn = rusqlite::Connection::open(&path).unwrap();
    for table in ["records", "plays", "sessions", "avatars"] {
        let left: i64 = conn.query_row(&format!("SELECT count(*) FROM {table} WHERE user_id = ?1"), [user], |row| row.get(0)).unwrap();
        assert_eq!(left, 0, "{table}");
    }
}
