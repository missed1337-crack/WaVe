mod common;

use nuvo_store::Connection;
use nuvo_store::sync::merge_plays;
use nuvo_sync::{Play, PlaysPage};
use serde_json::Value;

fn heard(conn: &Connection, started_at: i64, tracks: Vec<Value>) {
    let play = Play { track: "a".into(), title: "Title a".into(), artist: "X".into(), started_at, played_ms: 60_000, ..Play::default() };
    merge_plays(conn, &PlaysPage { plays: vec![play], tracks, removed: Vec::new(), seq: 1, latest: 1, more: false }, 5).unwrap();
}

fn cover(conn: &Connection) -> Option<String> {
    conn.query_row("SELECT cover_url FROM tracks WHERE id = 'a'", [], |row| row.get(0)).unwrap()
}

#[test]
fn a_song_that_came_by_its_name_alone_gets_its_picture_later() {
    let (_dir, conn) = common::open();
    heard(&conn, 1_000, Vec::new());
    assert_eq!(cover(&conn), None);
    // the very same play, read once more, now with the song
    heard(&conn, 1_000, vec![common::track("a", "X")]);
    assert_eq!(cover(&conn).as_deref(), Some("https://img/a.jpg"));
    let mut other = common::track("a", "X");
    other["cover"]["url"] = "https://img/other.jpg".into();
    heard(&conn, 2_000, vec![other]);
    assert_eq!(cover(&conn).as_deref(), Some("https://img/a.jpg"), "a song with a picture stays as it is here");
}
