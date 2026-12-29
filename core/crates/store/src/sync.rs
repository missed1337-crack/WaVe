//! What of the library goes to the sync server, and how changes from there are merged in.
//!
//! `nuvo_sync_base` remembers every record as both sides last agreed on it: a print of its content and the server's `seq`.
//! A record that no longer matches its print was changed here; the merge never needs a clock.

use std::collections::{BTreeMap, HashMap, HashSet};

use nuvo_contracts::{TrackFields, local_hour_weekday, source_of};
use nuvo_crypto::{base64_decode, base64_encode};
use nuvo_sync::key::{self, Key};
use nuvo_sync::{Accepted, Change, MAX_CHANGES, MAX_PLAY_TRACK_BYTES, MAX_PLAYS, Play, Plays, PlaysPage, Record};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

use crate::playlists::{COVER_MIMES, MAX_COVER_BYTES, SORT_MODES};
use crate::{StoreError, events, favorites, listening, tracks};

/// Leaves room for the JSON around the values.
const PUSH_BYTES: usize = 4 * 1024 * 1024;

/// Made outside the numbered migrations: a later release of the app numbers its own ones on from the same place.
pub(crate) fn add_table(conn: &Connection) -> Result<(), StoreError> {
    conn.execute_batch("CREATE TABLE IF NOT EXISTS nuvo_sync_base (key TEXT PRIMARY KEY, print TEXT NOT NULL, seq INTEGER NOT NULL) WITHOUT ROWID;")?;
    Ok(())
}

pub struct Pending {
    pub changes: Vec<Change>,
    prints: HashMap<String, String>,
    pub more: bool,
}

#[derive(Debug, Default, PartialEq, Eq)]
pub struct Merged {
    /// The library here changed.
    pub changed: bool,
    /// Something deleted here came back changed: read everything from the start to get all of it.
    pub again: bool,
}

type Base = HashMap<String, (String, i64)>;

fn base(conn: &Connection) -> Result<Base, StoreError> {
    let mut stmt = conn.prepare("SELECT key, print, seq FROM nuvo_sync_base")?;
    Ok(stmt.query_map([], |row| Ok((row.get(0)?, (row.get(1)?, row.get(2)?))))?.collect::<Result<_, _>>()?)
}

fn set_base(conn: &Connection, key: &str, print: &str, seq: i64) -> Result<(), StoreError> {
    conn.execute("INSERT INTO nuvo_sync_base (key, print, seq) VALUES (?1, ?2, ?3) ON CONFLICT(key) DO UPDATE SET print = excluded.print, seq = excluded.seq", params![key, print, seq])?;
    Ok(())
}

fn drop_base(conn: &Connection, key: &str) -> Result<(), StoreError> {
    conn.execute("DELETE FROM nuvo_sync_base WHERE key = ?1", [key])?;
    Ok(())
}

fn drop_playlist_base(conn: &Connection, id: &str) -> Result<(), StoreError> {
    conn.execute("DELETE FROM nuvo_sync_base WHERE key IN (?1, ?2) OR (key >= ?3 AND key < ?4)", params![key::playlist(id), key::cover(id), key::item(id, ""), format!("item:{id};")])?;
    Ok(())
}

/// Forgets what was agreed with a server; the library itself stays.
pub fn forget(conn: &Connection) -> Result<(), StoreError> {
    conn.execute("DELETE FROM nuvo_sync_base", [])?;
    Ok(())
}

/// Takes the library of the account signed out of off this device before another one moves in. Only what the server
/// confirmed goes; a song or playlist changed here since then stays.
pub fn leave(conn: &Connection, now: i64) -> Result<Merged, StoreError> {
    let kept = |key: &str| matches!(key::parse(key), Some(Key::Item(..) | Key::Cover(_)) | None);
    let gone = base(conn)?.into_iter().filter(|(key, _)| !kept(key)).map(|(key, (_, seq))| Record { key, value: None, seq: seq + 1 }).collect();
    let merged = merge(conn, gone, now)?;
    forget(conn)?;
    Ok(merged)
}

/// Never equal to the print of a real record: marks one to be sent again.
const RESEND: &str = "";

fn header_print(title: &str, description: Option<&str>, public: bool, sort_mode: &str, sort_desc: bool) -> String {
    json!([title, description, public, sort_mode, sort_desc]).to_string()
}

fn item_print(track: &str, position: f64) -> String {
    json!([track, position]).to_string()
}

/// Songs that are files on this device stay on it: another one has nothing to play them from.
fn local_prints(conn: &Connection) -> Result<BTreeMap<String, String>, StoreError> {
    let mut out = BTreeMap::new();
    let mut stmt = conn.prepare("SELECT l.track_id, l.liked_at FROM liked_tracks l JOIN tracks t ON t.id = l.track_id WHERE t.source != 'local'")?;
    for row in stmt.query_map([], |row| Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?)))? {
        let (id, at) = row?;
        out.insert(key::like(&id), at.to_string());
    }
    let mut stmt = conn.prepare("SELECT kind, item_id FROM saved_items")?;
    for row in stmt.query_map([], |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)))? {
        let (kind, id) = row?;
        out.insert(key::saved(&kind, &id), "saved".into());
    }
    let mut stmt = conn.prepare("SELECT id, title, description, is_public, sort_mode, sort_desc FROM playlists")?;
    let mut rows = stmt.query([])?;
    while let Some(row) = rows.next()? {
        let print = header_print(&row.get::<_, String>(1)?, row.get::<_, Option<String>>(2)?.as_deref(), row.get(3)?, &row.get::<_, String>(4)?, row.get(5)?);
        out.insert(key::playlist(&row.get::<_, String>(0)?), print);
    }
    let mut stmt = conn.prepare("SELECT i.playlist_id, i.id, i.track_id, i.position FROM playlist_items i JOIN tracks t ON t.id = i.track_id WHERE t.source != 'local'")?;
    let mut rows = stmt.query([])?;
    while let Some(row) = rows.next()? {
        out.insert(key::item(&row.get::<_, String>(0)?, &row.get::<_, String>(1)?), item_print(&row.get::<_, String>(2)?, row.get(3)?));
    }
    let mut stmt = conn.prepare("SELECT playlist_id, updated_at FROM playlist_covers")?;
    for row in stmt.query_map([], |row| Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?)))? {
        let (id, at) = row?;
        out.insert(key::cover(&id), at.to_string());
    }
    if let Some(at) = favorites::read(conn)?.and_then(|value| value["updatedAt"].as_i64()) {
        out.insert(key::FAVORITES.into(), at.to_string());
    }
    out.retain(|key, _| key.len() <= nuvo_sync::MAX_KEY_BYTES && key::parse(key).is_some());
    Ok(out)
}

fn parsed(raw: String) -> rusqlite::Result<Value> {
    Ok(serde_json::from_str(&raw).unwrap_or(Value::Null))
}

fn value_of(conn: &Connection, key: Key) -> Result<Option<Value>, StoreError> {
    Ok(match key {
        Key::Like(track) => conn
            .query_row("SELECT t.snapshot_json, l.liked_at FROM liked_tracks l JOIN tracks t ON t.id = l.track_id WHERE l.track_id = ?1", [track], |row| {
                Ok(json!({ "track": parsed(row.get(0)?)?, "likedAt": row.get::<_, i64>(1)? }))
            })
            .optional()?,
        Key::Saved(kind, id) => conn
            .query_row("SELECT snapshot_json, saved_at FROM saved_items WHERE kind = ?1 AND item_id = ?2", [kind, id], |row| {
                Ok(json!({ "snapshot": parsed(row.get(0)?)?, "savedAt": row.get::<_, i64>(1)? }))
            })
            .optional()?,
        Key::Playlist(id) => conn
            .query_row("SELECT title, description, is_public, sort_mode, sort_desc, created_at, updated_at FROM playlists WHERE id = ?1", [id], |row| {
                Ok(json!({
                    "title": row.get::<_, String>(0)?, "description": row.get::<_, Option<String>>(1)?, "isPublic": row.get::<_, bool>(2)?,
                    "sortMode": row.get::<_, String>(3)?, "sortDesc": row.get::<_, bool>(4)?,
                    "createdAt": row.get::<_, i64>(5)?, "updatedAt": row.get::<_, i64>(6)?,
                }))
            })
            .optional()?,
        Key::Item(playlist, item) => conn
            .query_row(
                "SELECT t.snapshot_json, i.position, i.added_at FROM playlist_items i JOIN tracks t ON t.id = i.track_id WHERE i.playlist_id = ?1 AND i.id = ?2",
                [playlist, item],
                |row| Ok(json!({ "track": parsed(row.get(0)?)?, "position": row.get::<_, f64>(1)?, "addedAt": row.get::<_, i64>(2)? })),
            )
            .optional()?,
        Key::Cover(playlist) => conn
            .query_row("SELECT mime, bytes, updated_at FROM playlist_covers WHERE playlist_id = ?1", [playlist], |row| {
                Ok(json!({ "mime": row.get::<_, String>(0)?, "data": base64_encode(&row.get::<_, Vec<u8>>(1)?), "updatedAt": row.get::<_, i64>(2)? }))
            })
            .optional()?,
        Key::Favorites => favorites::read(conn)?,
    })
}

pub fn last_play(conn: &Connection) -> Result<i64, StoreError> {
    Ok(conn.query_row("SELECT coalesce(max(id), 0) FROM play_events", [], |row| row.get(0))?)
}

/// What was listened to after the event `after` and not before the user agreed to share it, and the last event looked at.
/// Songs from files stay on this device, and so does what the history itself hides.
pub fn plays_after(conn: &Connection, after: i64, since: i64) -> Result<(Plays, i64), StoreError> {
    // a cleared history counts its events from one again
    let after = if last_play(conn)? < after { 0 } else { after };
    let mut stmt = conn.prepare(
        "SELECT e.id, e.track_id, t.title, t.artist, e.started_at, e.played_ms, e.tz_offset_min, t.snapshot_json,
           e.session_id, e.duration_ms, e.end_reason, e.context, e.context_id, e.position_in_session, e.loop_count, e.seek_back, e.seek_forward_ms, e.source,
           e.started_at >= ?2 AND t.source != 'local' AND coalesce(e.source, '') != 'local' AND (e.played_ms >= 3000 OR e.end_reason = 'complete')
         FROM play_events e JOIN tracks t ON t.id = e.track_id WHERE e.id > ?1 ORDER BY e.id LIMIT ?3",
    )?;
    let (mut plays, mut songs, mut last) = (Vec::new(), BTreeMap::new(), after);
    let mut rows = stmt.query(params![after, since, MAX_PLAYS as i64])?;
    while let Some(row) = rows.next()? {
        last = row.get(0)?;
        if !row.get::<_, bool>(18)? {
            continue;
        }
        let (track, snapshot): (String, String) = (row.get(1)?, row.get(7)?);
        if snapshot.len() <= MAX_PLAY_TRACK_BYTES && !songs.contains_key(&track) {
            songs.insert(track.clone(), parsed(snapshot)?);
        }
        let detail = json!({
            "session": row.get::<_, String>(8)?, "durationMs": row.get::<_, Option<i64>>(9)?, "endReason": row.get::<_, String>(10)?,
            "context": row.get::<_, Option<String>>(11)?, "contextId": row.get::<_, Option<String>>(12)?, "position": row.get::<_, Option<i64>>(13)?,
            "loops": row.get::<_, i64>(14)?, "seekBack": row.get::<_, bool>(15)?, "seekForwardMs": row.get::<_, i64>(16)?, "source": row.get::<_, Option<String>>(17)?,
        });
        let (title, artist) = (row.get(2)?, row.get(3)?);
        plays.push(Play { track, title, artist, started_at: row.get(4)?, played_ms: row.get(5)?, tz_offset_min: row.get(6)?, detail: Some(detail) });
    }
    Ok((Plays { plays, tracks: songs.into_values().collect() }, last))
}

#[derive(Debug, Default, PartialEq, Eq)]
pub struct Heard {
    pub added: usize,
    pub removed: i64,
}

/// What the account's other devices played, and what was taken off the history on one of them.
/// A play of this device comes back as well: it is known by its song and moment.
pub fn merge_plays(conn: &Connection, page: &PlaysPage, now: i64) -> Result<Heard, StoreError> {
    let mut out = Heard::default();
    for part in &page.removed {
        out.removed += listening::remove(conn, part.from, part.to, part.at)?;
    }
    let songs: HashMap<&str, &Value> = page.tracks.iter().filter_map(|song| Some((song["id"].as_str()?, song))).collect();
    let tx = conn.unchecked_transaction()?;
    for play in &page.plays {
        let song = songs.get(play.track.as_str()).copied();
        // the song may have come by its name alone before
        if song.is_some() && source_of(&play.track) != "local" && tracks::snapshot_exists(&tx, &play.track)? && !tracks::complete(&tx, &play.track, song)? {
            let _ = tracks::upsert(&tx, song.unwrap_or(&Value::Null), now);
        }
        let known: bool = tx.query_row("SELECT EXISTS(SELECT 1 FROM play_events WHERE track_id = ?1 AND started_at = ?2)", params![play.track, play.started_at], |row| row.get(0))?;
        if known || source_of(&play.track) == "local" {
            continue;
        }
        let detail = play.detail.clone().unwrap_or_default();
        let (text, number) = (|name: &str| detail[name].as_str(), |name: &str| detail[name].as_i64());
        if !tracks::snapshot_exists(&tx, &play.track)? {
            // an older version of the app sent only the names
            let plain = json!({ "id": play.track, "title": play.title, "artists": [{ "id": "", "name": play.artist }], "durationMs": number("durationMs").unwrap_or(play.played_ms) });
            if tracks::upsert(&tx, song.unwrap_or(&plain), now).is_err() {
                continue;
            }
        }
        let (hour, weekday) = local_hour_weekday(play.started_at, play.tz_offset_min);
        let day = play.started_at.div_euclid(86_400_000);
        out.added += tx.execute(
            "INSERT OR IGNORE INTO play_events (track_id, session_id, started_at, played_ms, duration_ms, end_reason, context, context_id,
                                      position_in_session, hour, weekday, loop_count, seek_back, seek_forward_ms, tz_offset_min, source)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)",
            params![
                play.track,
                text("session").map_or_else(|| format!("account:{day}"), str::to_string),
                play.started_at,
                play.played_ms.max(0),
                number("durationMs"),
                text("endReason").filter(|reason| events::END_REASONS.contains(reason)).unwrap_or("stop"),
                text("context"),
                text("contextId"),
                number("position"),
                hour,
                weekday,
                number("loops").unwrap_or(0).max(0),
                detail["seekBack"].as_bool().unwrap_or(false),
                number("seekForwardMs").unwrap_or(0).max(0),
                play.tz_offset_min,
                text("source").filter(|source| events::SOURCES.contains(source)).unwrap_or(source_of(&play.track)),
            ],
        )?;
    }
    tx.commit()?;
    Ok(out)
}

/// Playlists go first: a song arriving before its playlist has nowhere to go.
fn rank(key: &str) -> u8 {
    match key::parse(key) {
        Some(Key::Playlist(_)) => 0,
        Some(Key::Item(..)) => 1,
        Some(Key::Cover(_)) => 2,
        _ => 3,
    }
}

/// The next batch of changes made here since both sides last agreed. `taste`: the server takes the favourite artists.
pub fn pending(conn: &Connection, taste: bool) -> Result<Pending, StoreError> {
    let (local, base) = (local_prints(conn)?, base(conn)?);
    let mut keys: Vec<(&String, i64)> = local
        .iter()
        .filter_map(|(key, print)| match base.get(key) {
            None => Some((key, 0)),
            Some((agreed, seq)) => (agreed != print).then_some((key, *seq)),
        })
        .collect();
    keys.extend(base.iter().filter(|(key, _)| !local.contains_key(*key)).map(|(key, (_, seq))| (key, *seq)).filter(|(key, _)| match key::parse(key) {
        // the deletion of the playlist covers them
        Some(Key::Item(playlist, _) | Key::Cover(playlist)) => local.contains_key(&key::playlist(playlist)),
        _ => true,
    }));
    keys.retain(|(key, _)| taste || key.as_str() != key::FAVORITES);
    keys.sort_by(|a, b| (rank(a.0), a.0).cmp(&(rank(b.0), b.0)));
    let total = keys.len();
    let mut out = Pending { changes: Vec::new(), prints: HashMap::new(), more: false };
    let mut bytes = 0;
    for (key, seq) in keys {
        if out.changes.len() == MAX_CHANGES || bytes > PUSH_BYTES {
            break;
        }
        let Some(kind) = key::parse(key) else { continue };
        let value = if local.contains_key(key) { value_of(conn, kind)? } else { None };
        bytes += value.as_ref().map_or(0, |value| value.to_string().len());
        if let Some(print) = local.get(key) {
            out.prints.insert(key.clone(), print.clone());
        }
        out.changes.push(Change { key: key.clone(), value, base: seq });
    }
    out.more = out.changes.len() < total;
    Ok(out)
}

/// The server took these. A change made here since `pending` still differs from the print and goes with the next batch.
pub fn accepted(conn: &Connection, sent: &Pending, accepted: &[Accepted]) -> Result<(), StoreError> {
    let tx = conn.unchecked_transaction()?;
    for Accepted { key, seq } in accepted {
        match (sent.prints.get(key), key::parse(key)) {
            (Some(print), _) => set_base(&tx, key, print, *seq)?,
            (None, Some(Key::Playlist(id))) => drop_playlist_base(&tx, id)?,
            (None, _) => drop_base(&tx, key)?,
        }
    }
    tx.commit()?;
    Ok(())
}

/// The server does not know these any more: they are sent as new.
pub fn unknown(conn: &Connection, keys: &[String]) -> Result<(), StoreError> {
    keys.iter().try_for_each(|key| drop_base(conn, key))
}

struct Merge<'a> {
    conn: &'a Connection,
    local: BTreeMap<String, String>,
    base: Base,
    now: i64,
    out: Merged,
    /// Playlists whose songs changed.
    touched: HashSet<String>,
}

/// Merges what changed on the server since the last look. Additions win over deletions; a change here wins over the same
/// one there, except in the first meeting of two libraries, when the server's version is kept.
pub fn merge(conn: &Connection, mut records: Vec<Record>, now: i64) -> Result<Merged, StoreError> {
    records.sort_by_key(|record| (rank(&record.key), record.seq));
    let tx = conn.unchecked_transaction()?;
    let (local, base) = (local_prints(&tx)?, base(&tx)?);
    let mut merge = Merge { conn: &tx, local, base, now, out: Merged::default(), touched: HashSet::new() };
    for record in &records {
        if merge.base.get(&record.key).is_some_and(|(_, seq)| *seq >= record.seq) {
            continue;
        }
        let Some(kind) = key::parse(&record.key) else { continue };
        match (kind, &record.value) {
            (Key::Playlist(id), None) => merge.playlist_deleted(id, record)?,
            (Key::Playlist(id), Some(value)) => merge.playlist(id, record, value)?,
            (Key::Item(playlist, _) | Key::Cover(playlist), Some(_)) if !merge.local.contains_key(&key::playlist(playlist)) => merge.homeless(playlist)?,
            (_, None) => merge.deleted(kind, record)?,
            (_, Some(value)) => merge.changed(kind, record, value)?,
        }
    }
    for id in &merge.touched {
        tx.execute("UPDATE playlists SET revision = revision + 1 WHERE id = ?1", [id])?;
    }
    let out = merge.out;
    tx.commit()?;
    Ok(out)
}

impl Merge<'_> {
    fn agree(&mut self, key: &str, print: String, seq: i64) -> Result<(), StoreError> {
        set_base(self.conn, key, &print, seq)?;
        self.base.insert(key.to_string(), (print, seq));
        Ok(())
    }

    fn forget_playlist(&mut self, id: &str) -> Result<(), StoreError> {
        drop_playlist_base(self.conn, id)?;
        let prefix = key::item(id, "");
        let (header, cover) = (key::playlist(id), key::cover(id));
        self.base.retain(|key, _| *key != header && *key != cover && !key.starts_with(&prefix));
        Ok(())
    }

    fn dirty(&self, key: &str) -> bool {
        self.local.get(key).is_some_and(|print| self.base.get(key).is_none_or(|(agreed, _)| agreed != print))
    }

    fn playlist_deleted(&mut self, id: &str, record: &Record) -> Result<(), StoreError> {
        if !self.local.contains_key(&record.key) {
            return self.forget_playlist(id);
        }
        let prefix = key::item(id, "");
        let added = self.local.range(prefix.clone()..).take_while(|(key, _)| key.starts_with(&prefix)).any(|(key, _)| !self.base.contains_key(key));
        let edited = added || self.dirty(&record.key);
        self.forget_playlist(id)?;
        if edited {
            // someone here still works on it: the whole playlist goes back to the server
            return self.agree(&record.key, RESEND.into(), record.seq);
        }
        self.conn.execute("DELETE FROM playlists WHERE id = ?1", [id])?;
        self.conn.execute("DELETE FROM library_flags WHERE kind = 'playlist' AND id = ?1", [id])?;
        let cover = key::cover(id);
        self.local.retain(|key, _| *key != record.key && *key != cover && !key.starts_with(&prefix));
        self.out.changed = true;
        Ok(())
    }

    fn playlist(&mut self, id: &str, record: &Record, value: &Value) -> Result<(), StoreError> {
        let text = |name: &str| value[name].as_str().map(str::to_string);
        let title = text("title").map(|title| title.trim().chars().take(200).collect::<String>()).filter(|title| !title.is_empty()).unwrap_or_else(|| "—".into());
        let description = text("description");
        let (public, sort_desc) = (value["isPublic"].as_bool().unwrap_or(false), value["sortDesc"].as_bool().unwrap_or(false));
        let sort_mode = text("sortMode").filter(|mode| SORT_MODES.contains(&mode.as_str())).unwrap_or_else(|| "manual".into());
        let print = header_print(&title, description.as_deref(), public, &sort_mode, sort_desc);
        if !self.local.contains_key(&record.key) && self.base.contains_key(&record.key) {
            return self.homeless(id);
        }
        if self.base.contains_key(&record.key) && self.dirty(&record.key) {
            return self.agree(&record.key, print, record.seq);
        }
        let at = |name: &str| value[name].as_i64().unwrap_or(self.now);
        self.conn.execute(
            "INSERT INTO playlists (id, title, description, is_public, sort_mode, sort_desc, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
             ON CONFLICT(id) DO UPDATE SET title = excluded.title, description = excluded.description, is_public = excluded.is_public,
               sort_mode = excluded.sort_mode, sort_desc = excluded.sort_desc, updated_at = max(updated_at, excluded.updated_at)",
            params![id, title, description, public, sort_mode, sort_desc, at("createdAt"), at("updatedAt")],
        )?;
        self.local.insert(record.key.clone(), print.clone());
        self.out.changed = true;
        self.agree(&record.key, print, record.seq)
    }

    /// A song or a new name for a playlist this device deleted and has not told the server yet: the playlist lives on.
    /// One the server does not have either (its songs are leftovers) is skipped.
    fn homeless(&mut self, playlist: &str) -> Result<(), StoreError> {
        if self.base.contains_key(&key::playlist(playlist)) {
            self.forget_playlist(playlist)?;
            self.out.again = true;
        }
        Ok(())
    }

    fn deleted(&mut self, kind: Key, record: &Record) -> Result<(), StoreError> {
        let key = record.key.as_str();
        if !self.local.contains_key(key) {
            self.base.remove(key);
            return drop_base(self.conn, key);
        }
        // a song moved here and removed there is removed; everything else changed here stays and is sent again
        let keep = self.dirty(key) && !(matches!(kind, Key::Item(..)) && self.base.contains_key(key));
        if keep {
            return self.agree(key, RESEND.into(), record.seq);
        }
        match kind {
            Key::Like(track) => self.conn.execute("DELETE FROM liked_tracks WHERE track_id = ?1", [track])?,
            Key::Saved(kind, id) => self.conn.execute("DELETE FROM saved_items WHERE kind = ?1 AND item_id = ?2", [kind, id])?,
            Key::Item(playlist, item) => {
                self.touched.insert(playlist.to_string());
                self.conn.execute("DELETE FROM playlist_items WHERE playlist_id = ?1 AND id = ?2", [playlist, item])?
            }
            Key::Cover(playlist) => self.conn.execute("DELETE FROM playlist_covers WHERE playlist_id = ?1", [playlist])?,
            Key::Favorites => favorites::clear(self.conn)?,
            Key::Playlist(_) => 0,
        };
        self.local.remove(key);
        self.base.remove(key);
        self.out.changed = true;
        drop_base(self.conn, key)
    }

    fn changed(&mut self, kind: Key, record: &Record, value: &Value) -> Result<(), StoreError> {
        // what this version cannot read is left alone, here and on the server
        let Some(print) = self.print_of(kind, value) else { return Ok(()) };
        let key = record.key.as_str();
        if (self.base.contains_key(key) && self.dirty(key)) || self.local.get(key) == Some(&print) {
            return self.agree(key, print, record.seq);
        }
        let now = self.now;
        let at = |name: &str| value[name].as_i64().unwrap_or(now);
        match kind {
            Key::Like(track) => {
                self.keep_track(track, &value["track"])?;
                self.conn.execute("INSERT INTO liked_tracks (track_id, liked_at) VALUES (?1, ?2) ON CONFLICT(track_id) DO UPDATE SET liked_at = excluded.liked_at", params![track, at("likedAt")])?;
            }
            Key::Saved(kind, id) => {
                self.conn.execute(
                    "INSERT INTO saved_items (kind, item_id, snapshot_json, saved_at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(kind, item_id) DO NOTHING",
                    params![kind, id, value["snapshot"].to_string(), at("savedAt")],
                )?;
            }
            Key::Item(playlist, item) => {
                let track = value["track"]["id"].as_str().unwrap_or_default();
                self.keep_track(track, &value["track"])?;
                self.drop_same_song(playlist, item, track)?;
                self.conn.execute(
                    "INSERT INTO playlist_items (id, playlist_id, track_id, position, added_at) VALUES (?1, ?2, ?3, ?4, ?5)
                     ON CONFLICT(id) DO UPDATE SET track_id = excluded.track_id, position = excluded.position WHERE playlist_id = excluded.playlist_id",
                    params![item, playlist, track, value["position"].as_f64(), at("addedAt")],
                )?;
                self.touched.insert(playlist.to_string());
                self.conn.execute("UPDATE playlists SET updated_at = max(updated_at, ?2) WHERE id = ?1", params![playlist, at("addedAt")])?;
            }
            Key::Cover(playlist) => {
                let bytes = value["data"].as_str().and_then(base64_decode).unwrap_or_default();
                self.conn.execute(
                    "INSERT INTO playlist_covers (playlist_id, mime, bytes, updated_at) VALUES (?1, ?2, ?3, ?4)
                     ON CONFLICT(playlist_id) DO UPDATE SET mime = excluded.mime, bytes = excluded.bytes, updated_at = excluded.updated_at",
                    params![playlist, value["mime"].as_str(), bytes, at("updatedAt")],
                )?;
            }
            Key::Favorites => {
                if let Some(chosen) = favorites::from_record(value) {
                    favorites::store(self.conn, &chosen, now)?;
                }
            }
            Key::Playlist(_) => {}
        }
        self.local.insert(key.to_string(), print.clone());
        self.out.changed = true;
        self.agree(key, print, record.seq)
    }

    /// The print the record has once it is stored here; `None` for one that does not make sense.
    fn print_of(&self, kind: Key, value: &Value) -> Option<String> {
        let song = |id: &str| TrackFields::from_snapshot(&value["track"]).ok().filter(|fields| fields.id == id && fields.source != "local" && value["track"].to_string().len() <= tracks::MAX_SNAPSHOT_BYTES);
        match kind {
            Key::Like(track) => song(track).and(value["likedAt"].as_i64()).map(|at| at.to_string()),
            Key::Saved(_, id) => (value["snapshot"]["id"].as_str() == Some(id)).then(|| "saved".into()),
            Key::Item(..) => {
                let track = value["track"]["id"].as_str()?;
                song(track)?;
                value["position"].as_f64().filter(|at| at.is_finite()).map(|at| item_print(track, at))
            }
            Key::Cover(_) => {
                let fine = value["mime"].as_str().is_some_and(|mime| COVER_MIMES.contains(&mime))
                    && value["data"].as_str().and_then(base64_decode).is_some_and(|bytes| !bytes.is_empty() && bytes.len() <= MAX_COVER_BYTES);
                value["updatedAt"].as_i64().filter(|_| fine).map(|at| at.to_string())
            }
            Key::Favorites => favorites::from_record(value).map(|chosen| chosen["updatedAt"].to_string()),
            Key::Playlist(_) => None,
        }
    }

    /// This device's own snapshot of a song is as good as the other one's.
    fn keep_track(&self, id: &str, snapshot: &Value) -> Result<(), StoreError> {
        if !tracks::complete(self.conn, id, Some(snapshot))? {
            tracks::upsert(self.conn, snapshot, self.now)?;
        }
        Ok(())
    }

    /// Both devices added the same song before they met: one of the two is enough.
    fn drop_same_song(&mut self, playlist: &str, item: &str, track: &str) -> Result<(), StoreError> {
        let mut stmt = self.conn.prepare_cached("SELECT id FROM playlist_items WHERE playlist_id = ?1 AND track_id = ?2 AND id != ?3")?;
        let same = stmt.query_map([playlist, track, item], |row| row.get::<_, String>(0))?.collect::<Result<Vec<_>, _>>()?;
        for id in same {
            let key = key::item(playlist, &id);
            if !self.base.contains_key(&key) {
                self.conn.execute("DELETE FROM playlist_items WHERE id = ?1", [id])?;
                self.local.remove(&key);
            }
        }
        Ok(())
    }
}
