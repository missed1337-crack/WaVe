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
    server.add_plays(user, &nuvo_sync::Plays { plays: vec![nuvo_sync::Play { track: "t".into(), title: "T".into(), artist: "A".into(), started_at: 1, played_ms: 1, ..Default::default() }], tracks: vec![json!({ "id": "t" })] }).unwrap();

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
    for table in ["records", "plays", "play_tracks", "play_removals", "sessions", "avatars"] {
        let left: i64 = conn.query_row(&format!("SELECT count(*) FROM {table} WHERE user_id = ?1"), [user], |row| row.get(0)).unwrap();
        assert_eq!(left, 0, "{table}");
    }
}

#[test]
fn the_history_is_handed_out_in_order_and_a_removal_reaches_everyone() {
    let store = tempfile::tempdir().unwrap();
    let path = store.path().join("sync.db");
    let play = |track: &str, started_at: i64, detail: Option<Value>| nuvo_sync::Play { track: track.into(), title: track.into(), started_at, played_ms: 40_000, detail, ..Default::default() };
    // plays from before the devices could read them are numbered, too
    rusqlite::Connection::open(&path)
        .unwrap()
        .execute_batch(&format!(
            "{OLD} CREATE TABLE plays (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, started_at INTEGER NOT NULL, track TEXT NOT NULL,
               title TEXT NOT NULL, artist TEXT NOT NULL, played_ms INTEGER NOT NULL, PRIMARY KEY (user_id, started_at, track)) WITHOUT ROWID;
             INSERT INTO plays VALUES (1, 100, 'a', 'a', '', 5), (1, 200, 'b', 'b', '', 5);"
        ))
        .unwrap();
    let server = Store::open(&path).unwrap();
    drop(Store::open(&path).unwrap());
    let old = server.plays(1, 0).unwrap();
    assert_eq!((old.plays.len(), old.seq, old.latest, old.more), (2, 2, 2, false));

    // the same play with its details replaces the bare one, a play already complete is not handed out again
    let sent = nuvo_sync::Plays { plays: vec![play("a", 100, Some(json!({ "loops": 1 }))), play("c", 300, None)], tracks: vec![json!({ "id": "c", "title": "C" }), json!({ "id": "stranger" })] };
    server.add_plays(1, &sent).unwrap();
    server.add_plays(1, &sent).unwrap();
    let new = server.plays(1, 2).unwrap();
    assert_eq!(new.plays.iter().map(|play| play.track.as_str()).collect::<Vec<_>>(), ["a", "c"]);
    assert_eq!((new.tracks, new.latest), (vec![json!({ "id": "c", "title": "C" })], 4));

    let gone = nuvo_sync::Removed { from: Some(150), to: None, at: 1_000 };
    server.remove_some_plays(1, &gone).unwrap();
    server.add_plays(1, &nuvo_sync::Plays { plays: vec![play("late", 900, None), play("after", 1_100, None)], tracks: vec![] }).unwrap();
    let left = server.plays(1, 4).unwrap();
    assert_eq!((left.removed, left.plays.iter().map(|play| play.track.as_str()).collect::<Vec<_>>()), (vec![gone], vec!["after"]), "what was heard before the removal does not come back");
    assert_eq!(server.plays(1, 0).unwrap().plays.len(), 2);

    server.remove_plays(1).unwrap();
    assert_eq!((server.plays(1, 0).unwrap().plays.len(), server.plays(1, 0).unwrap().latest), (0, 6));
}
