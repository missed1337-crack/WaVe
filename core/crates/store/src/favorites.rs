//! The artists the listener named as favourites: My Wave starts from their songs, and the account carries them to its other devices.

use rusqlite::{Connection, params};
use serde_json::{Value, json};

use crate::{StoreError, settings, tracks};

pub const MAX_PICKS: usize = 15;
const MAX_NAME_LEN: usize = 300;
const MAX_ARTISTS: usize = 16;
const MAX_ARTIST_ID_LEN: usize = 128;
const MAX_COVER_LEN: usize = 2048;
/// Well below what the sync server takes for one record.
const MAX_BYTES: usize = 400 * 1024;
/// A YouTube id is 11 characters; the bound leaves room without admitting paths or spaces.
const MAX_YT_ID_LEN: usize = 32;

fn invalid<T>(what: &str) -> Result<T, StoreError> {
    Err(StoreError::Invalid(format!("starter {what}")))
}

// Picks come from the renderer or another device: only sc:<digits> or a plain YouTube id, with bounded names
pub fn check_track(pick: &Value) -> Result<(), StoreError> {
    let id = pick["id"].as_str().unwrap_or("");
    let valid_id = match id.strip_prefix("sc:") {
        Some(digits) => !digits.is_empty() && digits.len() <= 20 && digits.bytes().all(|b| b.is_ascii_digit()),
        None => !id.is_empty() && id.len() <= MAX_YT_ID_LEN && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-'),
    };
    if !valid_id {
        return invalid("id is not a YouTube or SoundCloud id");
    }
    if pick["title"].as_str().is_some_and(|t| t.chars().count() > MAX_NAME_LEN) {
        return invalid("title is too long");
    }
    let artists = pick["artists"].as_array().map_or(&[][..], Vec::as_slice);
    if artists.len() > MAX_ARTISTS || artists.iter().any(|a| a["name"].as_str().is_some_and(|n| n.chars().count() > MAX_NAME_LEN)) {
        return invalid("artists are too many or too long");
    }
    Ok(())
}

/// Only what is shown of an artist is kept.
fn artist(value: &Value) -> Result<Value, StoreError> {
    let text = |name: &str| value[name].as_str().unwrap_or("").trim();
    let (id, title, cover) = (text("id"), text("title"), text("cover"));
    if id.is_empty() || id.len() > MAX_ARTIST_ID_LEN || title.is_empty() || title.chars().count() > MAX_NAME_LEN {
        return invalid("artist needs an id and a name");
    }
    let cover = if cover.starts_with("https://") && cover.len() <= MAX_COVER_LEN { cover } else { "" };
    Ok(json!({ "id": id, "title": title, "cover": cover }))
}

/// `{artists, tracks, updatedAt}` when it makes sense.
fn checked(artists: &[Value], songs: &[Value], updated_at: i64) -> Result<Value, StoreError> {
    if songs.is_empty() || songs.len() > MAX_PICKS || artists.len() > MAX_PICKS {
        return Err(StoreError::Invalid(format!("1-{MAX_PICKS} tracks")));
    }
    songs.iter().try_for_each(check_track)?;
    let artists = artists.iter().map(artist).collect::<Result<Vec<_>, _>>()?;
    let value = json!({ "artists": artists, "tracks": songs, "updatedAt": updated_at });
    if value.to_string().len() > MAX_BYTES { invalid("list is too large") } else { Ok(value) }
}

/// What another device chose, read from its record.
pub(crate) fn from_record(value: &Value) -> Option<Value> {
    let list = |name: &str| value[name].as_array().map(Vec::as_slice);
    checked(list("artists")?, list("tracks")?, value["updatedAt"].as_i64()?).ok()
}

/// Call inside a transaction or savepoint.
pub(crate) fn store(conn: &Connection, value: &Value, now: i64) -> Result<usize, StoreError> {
    conn.execute("DELETE FROM rec_starters", [])?;
    let mut stored = 0;
    for song in value["tracks"].as_array().into_iter().flatten() {
        let id = tracks::upsert(conn, song, now)?.id;
        stored += conn.execute("INSERT OR IGNORE INTO rec_starters (track_id, added_at) VALUES (?1, ?2)", params![id, now])?;
    }
    settings::set(conn, settings::WAVE_FAVORITES, value)?;
    Ok(stored)
}

/// Call inside a transaction or savepoint.
pub fn replace(conn: &Connection, artists: &[Value], songs: &[Value], now: i64) -> Result<usize, StoreError> {
    // two choices within one millisecond are still two
    let before = read(conn)?.and_then(|value| value["updatedAt"].as_i64()).unwrap_or(0);
    store(conn, &checked(artists, songs, now.max(before + 1))?, now)
}

pub(crate) fn clear(conn: &Connection) -> Result<usize, StoreError> {
    conn.execute("DELETE FROM rec_starters", [])?;
    Ok(conn.execute("DELETE FROM settings_kv WHERE key = ?1", [settings::WAVE_FAVORITES])?)
}

pub fn read(conn: &Connection) -> Result<Option<Value>, StoreError> {
    Ok(settings::get(conn, settings::WAVE_FAVORITES)?.filter(|value| value["updatedAt"].is_i64()))
}

/// Versions 1.0.24 and 1.0.25 kept only the songs: their artists are read back from them, once.
pub fn adopt(conn: &Connection, now: i64) -> Result<Option<Value>, StoreError> {
    if let Some(value) = read(conn)? {
        return Ok(Some(value));
    }
    let since = settings::get(conn, settings::WAVE_SINCE)?.and_then(|v| v.as_i64()).unwrap_or(0);
    let songs: Vec<Value> = conn
        .prepare("SELECT t.snapshot_json FROM rec_starters s JOIN tracks t ON t.id = s.track_id WHERE s.added_at >= ?1 ORDER BY s.rowid")?
        .query_map([since], |row| row.get::<_, String>(0))?
        .collect::<Result<Vec<_>, _>>()?
        .iter()
        .filter_map(|raw| serde_json::from_str(raw).ok())
        .collect();
    let mut found: Vec<(Value, usize)> = Vec::new();
    for song in &songs {
        let first = &song["artists"][0];
        let Ok(one) = artist(&json!({ "id": first["id"], "title": first["name"], "cover": song["cover"] })) else { continue };
        match found.iter_mut().find(|(known, _)| known["id"] == one["id"]) {
            Some((_, count)) => *count += 1,
            None => found.push((one, 1)),
        }
    }
    // a guest on one song was hardly the one who was picked
    if found.iter().filter(|(_, count)| *count > 1).count() >= 3 {
        found.retain(|(_, count)| *count > 1);
    }
    let artists: Vec<Value> = found.into_iter().map(|(one, _)| one).collect();
    let Some(value) = (!artists.is_empty()).then(|| checked(&artists, &songs, now).ok()).flatten() else { return Ok(None) };
    settings::set(conn, settings::WAVE_FAVORITES, &value)?;
    Ok(Some(value))
}
