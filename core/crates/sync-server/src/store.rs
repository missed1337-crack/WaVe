use std::path::Path;
use std::sync::{Mutex, MutexGuard};
use std::time::{SystemTime, UNIX_EPOCH};

use argon2::password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString};
use argon2::Argon2;
use nuvo_sync::key::{self, Key};
use nuvo_sync::{
    Accepted, AdminAdded, AdminDetails, AdminOverview, AdminPlaylist, AdminTop, AdminUser, Change, Grant, MAX_AVATAR_BYTES, MAX_CHANGES, MAX_KEY_BYTES, MAX_PASSWORD_BYTES, MAX_PLAYS, MAX_VALUE_BYTES, MIN_PASSWORD_CHARS, MAX_PLAY_DETAIL_BYTES, MAX_PLAY_TRACK_BYTES, PAGE_BYTES, PAGE_RECORDS, Page, Plan, Play, Plays, PlaysPage, Profile, Pushed, Record, Removed, Session, TIERS, picture_mime,
};
use rusqlite::{Connection, OptionalExtension, params};
use sha2::{Digest, Sha256};

/// A library of 100 000 songs in playlists is about half of this.
const MAX_USER_RECORDS: i64 = 400_000;
const MAX_USER_BYTES: i64 = 512 * 1024 * 1024;
const MAX_SESSIONS: i64 = 50;
/// Years of listening; the oldest plays make room for new ones.
const MAX_USER_PLAYS: i64 = 200_000;
const DAY_MS: i64 = 24 * 60 * 60 * 1000;
/// Ten years: a longer plan is one without an end.
const MAX_PLAN_DAYS: i64 = 3660;
/// The account that sees the overview, as in `users.folded`.
const ADMIN: &str = "missed";

#[derive(Debug, thiserror::Error)]
pub enum StoreError {
    #[error("{0}")]
    Invalid(&'static str),
    #[error("this name is taken")]
    Taken,
    #[error("wrong name or password")]
    WrongPassword,
    #[error("sign in again")]
    SignedOut,
    #[error("only the administrator may see this")]
    NotAdmin,
    #[error("no such account")]
    NoAccount,
    #[error("the administrator closed this account")]
    Banned,
    #[error("the account is full")]
    Full,
    #[error(transparent)]
    Sql(#[from] rusqlite::Error),
    #[error("{0}")]
    Internal(String),
}

pub struct Store {
    conn: Mutex<Connection>,
}

fn now_ms() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |at| at.as_millis() as i64)
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

pub fn random_hex<const N: usize>() -> String {
    hex(&rand::random::<[u8; N]>())
}

/// Only the hash of a session is stored: a copy of the database signs nobody in.
fn token_hash(token: &str) -> String {
    hex(&Sha256::digest(token.as_bytes()))
}

fn hash_password(password: &str) -> Result<String, StoreError> {
    let internal = |err: argon2::password_hash::Error| StoreError::Internal(err.to_string());
    let salt = SaltString::encode_b64(&rand::random::<[u8; 16]>()).map_err(internal)?;
    Ok(Argon2::default().hash_password(password.as_bytes(), &salt).map_err(internal)?.to_string())
}

fn check_password(password: &str) -> Result<(), StoreError> {
    if password.chars().count() < MIN_PASSWORD_CHARS || password.len() > MAX_PASSWORD_BYTES {
        return Err(StoreError::Invalid("the password needs at least 8 characters"));
    }
    Ok(())
}

/// Names differ by more than case: "Anna" and "anna" are one account.
fn clean_user(user: &str) -> Result<String, StoreError> {
    let user = user.trim();
    let fine = (2..=64).contains(&user.chars().count()) && user.chars().all(|c| c.is_alphanumeric() || "._-@+".contains(c));
    if fine { Ok(user.to_string()) } else { Err(StoreError::Invalid("a name is 2 to 64 letters, digits and . _ - @ +")) }
}

impl Store {
    pub fn open(path: &Path) -> Result<Self, StoreError> {
        let conn = Connection::open(path)?;
        // freed pages go back to the disk (see `tidy`); a database made before this is rewritten once
        if conn.query_row("PRAGMA auto_vacuum", [], |row| row.get::<_, i64>(0))? != 2 {
            conn.execute_batch("PRAGMA auto_vacuum = INCREMENTAL; VACUUM;")?;
        }
        conn.execute_batch(
            "PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;
             CREATE TABLE IF NOT EXISTS users (
               id INTEGER PRIMARY KEY,
               name TEXT NOT NULL,
               folded TEXT NOT NULL UNIQUE,
               password TEXT NOT NULL,
               library TEXT NOT NULL,
               seq INTEGER NOT NULL DEFAULT 0,
               created_at INTEGER NOT NULL
             );
             CREATE TABLE IF NOT EXISTS sessions (
               token_hash TEXT PRIMARY KEY,
               user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
               created_at INTEGER NOT NULL,
               used_at INTEGER NOT NULL
             );
             CREATE TABLE IF NOT EXISTS records (
               user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
               key TEXT NOT NULL,
               value TEXT,
               seq INTEGER NOT NULL,
               PRIMARY KEY (user_id, key)
             ) WITHOUT ROWID;
             CREATE INDEX IF NOT EXISTS records_seq ON records(user_id, seq);
             CREATE TABLE IF NOT EXISTS avatars (
               user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
               hash TEXT NOT NULL,
               mime TEXT NOT NULL,
               bytes BLOB NOT NULL
             );
             CREATE TABLE IF NOT EXISTS plays (
               user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
               started_at INTEGER NOT NULL,
               track TEXT NOT NULL,
               title TEXT NOT NULL,
               artist TEXT NOT NULL,
               played_ms INTEGER NOT NULL,
               PRIMARY KEY (user_id, started_at, track)
             ) WITHOUT ROWID;
             CREATE TABLE IF NOT EXISTS play_tracks (
               user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
               track TEXT NOT NULL,
               value TEXT NOT NULL,
               PRIMARY KEY (user_id, track)
             ) WITHOUT ROWID;
             CREATE TABLE IF NOT EXISTS play_removals (
               user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
               seq INTEGER NOT NULL,
               from_ms INTEGER,
               to_ms INTEGER,
               at INTEGER NOT NULL,
               PRIMARY KEY (user_id, seq)
             ) WITHOUT ROWID;",
        )?;
        // a database from before the bans
        if conn.prepare("SELECT 1 FROM pragma_table_info('users') WHERE name = 'banned_at'")?.query([])?.next()?.is_none() {
            conn.execute_batch("ALTER TABLE users ADD COLUMN banned_at INTEGER")?;
        }
        // a database from before the plans
        if conn.prepare("SELECT 1 FROM pragma_table_info('users') WHERE name = 'plan'")?.query([])?.next()?.is_none() {
            conn.execute_batch("BEGIN; ALTER TABLE users ADD COLUMN plan TEXT; ALTER TABLE users ADD COLUMN plan_until INTEGER; COMMIT;")?;
        }
        // a database from when the history was only looked at, not handed out to the account's devices
        if conn.prepare("SELECT 1 FROM pragma_table_info('plays') WHERE name = 'seq'")?.query([])?.next()?.is_none() {
            conn.execute_batch(
                "BEGIN;
                 ALTER TABLE users ADD COLUMN play_seq INTEGER NOT NULL DEFAULT 0;
                 ALTER TABLE plays ADD COLUMN seq INTEGER NOT NULL DEFAULT 0;
                 ALTER TABLE plays ADD COLUMN tz INTEGER NOT NULL DEFAULT 0;
                 ALTER TABLE plays ADD COLUMN detail TEXT;
                 CREATE TEMP TABLE numbered (user_id INTEGER, started_at INTEGER, track TEXT, n INTEGER, PRIMARY KEY (user_id, started_at, track)) WITHOUT ROWID;
                 INSERT INTO numbered SELECT user_id, started_at, track, row_number() OVER (PARTITION BY user_id ORDER BY started_at, track) FROM plays;
                 UPDATE plays SET seq = n.n FROM numbered n WHERE n.user_id = plays.user_id AND n.started_at = plays.started_at AND n.track = plays.track;
                 DROP TABLE numbered;
                 UPDATE users SET play_seq = (SELECT coalesce(max(seq), 0) FROM plays WHERE user_id = users.id);
                 COMMIT;",
            )?;
        }
        conn.execute_batch("CREATE INDEX IF NOT EXISTS plays_seq ON plays(user_id, seq)")?;
        Ok(Self { conn: Mutex::new(conn) })
    }

    fn conn(&self) -> MutexGuard<'_, Connection> {
        self.conn.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// A record has one place in the database and a new version replaces the old one. What that and deletions free,
    /// and the journal of the writes, is given back to the disk here.
    pub fn tidy(&self) -> Result<(), StoreError> {
        let conn = self.conn();
        for step in ["PRAGMA incremental_vacuum", "PRAGMA wal_checkpoint(TRUNCATE)"] {
            let mut stmt = conn.prepare(step)?;
            let mut rows = stmt.query([])?;
            while rows.next()?.is_some() {}
        }
        Ok(())
    }

    pub fn register(&self, user: &str, password: &str) -> Result<Session, StoreError> {
        let user = clean_user(user)?;
        check_password(password)?;
        // outside the lock: the hash is slow on purpose
        let hash = hash_password(password)?;
        let conn = self.conn();
        let library = random_hex::<16>();
        let added = conn.execute(
            "INSERT OR IGNORE INTO users (name, folded, password, library, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
            params![user, user.to_lowercase(), hash, library, now_ms()],
        )?;
        if added == 0 {
            return Err(StoreError::Taken);
        }
        let id = conn.last_insert_rowid();
        Ok(Session { user, token: open_session(&conn, id)?, library })
    }

    pub fn login(&self, user: &str, password: &str) -> Result<Session, StoreError> {
        let found: Option<(i64, String, String, String, Option<i64>)> = self
            .conn()
            .query_row("SELECT id, name, password, library, banned_at FROM users WHERE folded = ?1", [user.trim().to_lowercase()], |row| {
                Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?, row.get(4)?))
            })
            .optional()?;
        let Some((id, name, hash, library, banned)) = found else {
            // as slow as a wrong password, so the answer does not tell which names exist
            let _ = hash_password(password);
            return Err(StoreError::WrongPassword);
        };
        verify_password(password, &hash)?;
        // told only to whoever knows the password
        if banned.is_some() {
            return Err(StoreError::Banned);
        }
        Ok(Session { user: name, token: open_session(&self.conn(), id)?, library })
    }

    pub fn rename(&self, id: i64, user: &str) -> Result<Profile, StoreError> {
        let user = clean_user(user)?;
        let conn = self.conn();
        let folded: String = conn.query_row("SELECT folded FROM users WHERE id = ?1", [id], |row| row.get(0))?;
        // the rights go by the name: once it is free, whoever takes it would have them
        if folded == ADMIN && user.to_lowercase() != ADMIN {
            return Err(StoreError::Invalid("the administrator keeps the name"));
        }
        // the unique column decides, so two people asking for one name at once cannot both get it
        if conn.execute("UPDATE OR IGNORE users SET name = ?2, folded = ?3 WHERE id = ?1", params![id, user, user.to_lowercase()])? == 0 {
            return Err(StoreError::Taken);
        }
        Ok(profile(&conn, id)?)
    }

    /// Every other device has to sign in again: whoever knew the old password is out.
    pub fn change_password(&self, id: i64, token: &str, current: &str, password: &str) -> Result<(), StoreError> {
        check_password(password)?;
        let old: String = self.conn().query_row("SELECT password FROM users WHERE id = ?1", [id], |row| row.get(0))?;
        verify_password(current, &old)?;
        let hash = hash_password(password)?;
        let mut conn = self.conn();
        let tx = conn.transaction()?;
        tx.execute("UPDATE users SET password = ?2 WHERE id = ?1", params![id, hash])?;
        tx.execute("DELETE FROM sessions WHERE user_id = ?1 AND token_hash <> ?2", params![id, token_hash(token)])?;
        tx.commit()?;
        Ok(())
    }

    /// One picture per account: the new one takes the place of the old one.
    pub fn set_avatar(&self, id: i64, bytes: &[u8]) -> Result<Profile, StoreError> {
        if bytes.len() > MAX_AVATAR_BYTES {
            return Err(StoreError::Invalid("the picture is too large"));
        }
        let mime = picture_mime(bytes).ok_or(StoreError::Invalid("not a JPEG, PNG or WebP picture"))?;
        let conn = self.conn();
        conn.execute(
            "INSERT INTO avatars (user_id, hash, mime, bytes) VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(user_id) DO UPDATE SET hash = excluded.hash, mime = excluded.mime, bytes = excluded.bytes",
            params![id, hex(&Sha256::digest(bytes)[..16]), mime, bytes],
        )?;
        Ok(profile(&conn, id)?)
    }

    pub fn remove_avatar(&self, id: i64) -> Result<Profile, StoreError> {
        let conn = self.conn();
        conn.execute("DELETE FROM avatars WHERE user_id = ?1", [id])?;
        Ok(profile(&conn, id)?)
    }

    pub fn avatar(&self, id: i64) -> Result<Option<(String, Vec<u8>)>, StoreError> {
        Ok(self.conn().query_row("SELECT mime, bytes FROM avatars WHERE user_id = ?1", [id], |row| Ok((row.get(0)?, row.get(1)?))).optional()?)
    }

    pub fn session(&self, token: &str) -> Result<i64, StoreError> {
        let conn = self.conn();
        let hash = token_hash(token);
        let found: Option<(i64, Option<i64>)> = conn
            .query_row("SELECT s.user_id, u.banned_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?1", [&hash], |row| Ok((row.get(0)?, row.get(1)?)))
            .optional()?;
        let (id, banned) = found.ok_or(StoreError::SignedOut)?;
        if banned.is_some() {
            return Err(StoreError::Banned);
        }
        conn.execute("UPDATE sessions SET used_at = ?2 WHERE token_hash = ?1 AND used_at < ?2 - 3600000", params![hash, now_ms()])?;
        Ok(id)
    }

    pub fn logout(&self, token: &str) -> Result<(), StoreError> {
        self.conn().execute("DELETE FROM sessions WHERE token_hash = ?1", [token_hash(token)])?;
        Ok(())
    }

    /// For a forgotten password; every device has to sign in again.
    pub fn reset_password(&self, user: &str, password: &str) -> Result<bool, StoreError> {
        check_password(password)?;
        let hash = hash_password(password)?;
        let conn = self.conn();
        let folded = user.trim().to_lowercase();
        let changed = conn.execute("UPDATE users SET password = ?2 WHERE folded = ?1", params![folded, hash])?;
        conn.execute("DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE folded = ?1)", [folded])?;
        Ok(changed > 0)
    }

    pub fn users(&self) -> Result<Vec<(String, i64)>, StoreError> {
        let conn = self.conn();
        let mut stmt = conn.prepare("SELECT u.name, (SELECT count(*) FROM records r WHERE r.user_id = u.id AND r.value IS NOT NULL) FROM users u ORDER BY u.folded")?;
        Ok(stmt.query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?.collect::<Result<_, _>>()?)
    }

    /// The account behind the session, if it is the administrator's.
    pub fn admin(&self, token: &str) -> Result<(), StoreError> {
        let id = self.session(token)?;
        let folded: String = self.conn().query_row("SELECT folded FROM users WHERE id = ?1", [id], |row| row.get(0))?;
        if folded == ADMIN { Ok(()) } else { Err(StoreError::NotAdmin) }
    }

    /// The sessions stay: once the ban is lifted, every device goes on by itself.
    pub fn set_plan(&self, id: i64, grant: &Grant) -> Result<(), StoreError> {
        let conn = self.conn();
        let held = conn.query_row("SELECT plan, plan_until FROM users WHERE id = ?1", [id], |row| plan(row, 0, 1)).optional()?.ok_or(StoreError::NoAccount)?;
        let Some(tier) = &grant.tier else {
            conn.execute("UPDATE users SET plan = NULL, plan_until = NULL WHERE id = ?1", [id])?;
            return Ok(());
        };
        if !TIERS.contains(&tier.as_str()) || grant.days.is_some_and(|days| !(1..=MAX_PLAN_DAYS).contains(&days)) {
            return Err(StoreError::Invalid("no such plan"));
        }
        let left = held.filter(|plan| plan.tier == *tier).and_then(|plan| plan.until);
        let until = grant.days.map(|days| left.unwrap_or_else(now_ms) + days * DAY_MS);
        conn.execute("UPDATE users SET plan = ?2, plan_until = ?3 WHERE id = ?1", params![id, tier, until])?;
        Ok(())
    }

    pub fn set_banned(&self, id: i64, banned: bool) -> Result<(), StoreError> {
        let conn = self.conn();
        not_the_admin(&conn, id)?;
        conn.execute("UPDATE users SET banned_at = CASE WHEN ?2 THEN coalesce(banned_at, ?3) END WHERE id = ?1", params![id, banned, now_ms()])?;
        Ok(())
    }

    /// The account with its songs, playlists, listening, picture and sessions; the room goes back to the disk.
    pub fn delete_user(&self, id: i64) -> Result<(), StoreError> {
        {
            let conn = self.conn();
            not_the_admin(&conn, id)?;
            conn.execute("DELETE FROM users WHERE id = ?1", [id])?;
        }
        self.tidy()
    }

    pub fn add_plays(&self, user: i64, sent: &Plays) -> Result<(), StoreError> {
        let Plays { plays, tracks } = sent;
        if plays.len() > MAX_PLAYS || tracks.len() > MAX_PLAYS {
            return Err(StoreError::Invalid("too many plays in one request"));
        }
        let latest = now_ms() + DAY_MS;
        let mut conn = self.conn();
        let tx = conn.transaction()?;
        let mut seq: i64 = tx.query_row("SELECT play_seq FROM users WHERE id = ?1", [user], |row| row.get(0))?;
        for play in plays {
            // a clock gone wrong is no reason to refuse the rest
            if play.track.is_empty() || !(1..=latest).contains(&play.started_at) {
                continue;
            }
            let tz = play.tz_offset_min.clamp(-24 * 60, 24 * 60);
            // heard without a connection before the listener took that time off the history on another device
            let removed: bool = tx.query_row(
                &format!("SELECT EXISTS(SELECT 1 FROM play_removals r WHERE r.user_id = ?1 AND {})", within("?2", "?3")),
                params![user, play.started_at, tz],
                |row| row.get(0),
            )?;
            if removed {
                continue;
            }
            let detail = play.detail.as_ref().map(ToString::to_string).filter(|text| text.len() <= MAX_PLAY_DETAIL_BYTES);
            let new = tx.execute(
                "INSERT INTO plays (user_id, started_at, track, title, artist, played_ms, seq, tz, detail) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
                 ON CONFLICT DO UPDATE SET seq = excluded.seq, tz = excluded.tz, detail = excluded.detail WHERE detail IS NULL AND excluded.detail IS NOT NULL",
                params![user, play.started_at, short(&play.track), short(&play.title), short(&play.artist), play.played_ms.clamp(0, DAY_MS), seq + 1, tz, detail],
            )?;
            seq += new as i64;
        }
        for track in tracks {
            let (Some(id), text) = (track["id"].as_str(), track.to_string()) else { continue };
            if text.len() > MAX_PLAY_TRACK_BYTES {
                continue;
            }
            tx.execute(
                "INSERT INTO play_tracks (user_id, track, value) SELECT ?1, ?2, ?3 WHERE EXISTS(SELECT 1 FROM plays WHERE user_id = ?1 AND track = ?2)
                 ON CONFLICT DO UPDATE SET value = excluded.value WHERE value <> excluded.value",
                params![user, id, text],
            )?;
        }
        tx.execute("UPDATE users SET play_seq = ?2 WHERE id = ?1", params![user, seq])?;
        tx.execute(
            "DELETE FROM plays WHERE user_id = ?1 AND started_at < (SELECT started_at FROM plays WHERE user_id = ?1 ORDER BY started_at DESC LIMIT 1 OFFSET ?2)",
            params![user, MAX_USER_PLAYS - 1],
        )?;
        tx.commit()?;
        Ok(())
    }

    /// The numbering goes on from where it was: a device that has read this far must not miss what comes next.
    pub fn remove_plays(&self, user: i64) -> Result<(), StoreError> {
        let mut conn = self.conn();
        let tx = conn.transaction()?;
        for table in ["plays", "play_tracks", "play_removals"] {
            tx.execute(&format!("DELETE FROM {table} WHERE user_id = ?1"), [user])?;
        }
        tx.commit()?;
        Ok(())
    }

    /// The account's other devices take the same part off when they read on.
    pub fn remove_some_plays(&self, user: i64, removed: &Removed) -> Result<(), StoreError> {
        let mut conn = self.conn();
        let tx = conn.transaction()?;
        let seq: i64 = tx.query_row("UPDATE users SET play_seq = play_seq + 1 WHERE id = ?1 RETURNING play_seq", [user], |row| row.get(0))?;
        // everything up to now covers every smaller part asked for before
        if removed.from.is_none() && removed.to.is_none() {
            tx.execute("DELETE FROM play_removals WHERE user_id = ?1 AND at <= ?2", params![user, removed.at])?;
        }
        tx.execute("INSERT INTO play_removals (user_id, seq, from_ms, to_ms, at) VALUES (?1, ?2, ?3, ?4, ?5)", params![user, seq, removed.from, removed.to, removed.at])?;
        tx.execute(
            &format!("DELETE FROM plays WHERE user_id = ?1 AND EXISTS(SELECT 1 FROM play_removals r WHERE r.user_id = ?1 AND r.seq = ?2 AND {})", within("plays.started_at", "plays.tz")),
            params![user, seq],
        )?;
        tx.execute("DELETE FROM play_tracks WHERE user_id = ?1 AND track NOT IN (SELECT track FROM plays WHERE user_id = ?1)", [user])?;
        tx.commit()?;
        Ok(())
    }

    pub fn plays(&self, user: i64, after: i64) -> Result<PlaysPage, StoreError> {
        let conn = self.conn();
        let latest: i64 = conn.query_row("SELECT play_seq FROM users WHERE id = ?1", [user], |row| row.get(0))?;
        let mut rows: Vec<(i64, Play)> = conn
            .prepare("SELECT seq, track, title, artist, started_at, played_ms, tz, detail FROM plays WHERE user_id = ?1 AND seq > ?2 ORDER BY seq LIMIT ?3")?
            .query_map(params![user, after, MAX_PLAYS as i64 + 1], |row| {
                let detail: Option<String> = row.get(7)?;
                let play = Play {
                    track: row.get(1)?,
                    title: row.get(2)?,
                    artist: row.get(3)?,
                    started_at: row.get(4)?,
                    played_ms: row.get(5)?,
                    tz_offset_min: row.get(6)?,
                    detail: detail.and_then(|text| serde_json::from_str(&text).ok()),
                };
                Ok((row.get(0)?, play))
            })?
            .collect::<Result<_, _>>()?;
        let more = rows.len() > MAX_PLAYS;
        rows.truncate(MAX_PLAYS);
        let seq = if more { rows.last().map_or(latest, |(seq, _)| *seq) } else { latest };
        let removed = conn
            .prepare("SELECT from_ms, to_ms, at FROM play_removals WHERE user_id = ?1 AND seq > ?2 AND seq <= ?3 ORDER BY seq")?
            .query_map(params![user, after, seq], |row| Ok(Removed { from: row.get(0)?, to: row.get(1)?, at: row.get(2)? }))?
            .collect::<Result<_, _>>()?;
        let mut known = conn.prepare("SELECT value FROM play_tracks WHERE user_id = ?1 AND track = ?2")?;
        let ids: std::collections::BTreeSet<&str> = rows.iter().map(|(_, play)| play.track.as_str()).collect();
        let mut tracks = Vec::new();
        for id in ids {
            let text: Option<String> = known.query_row(params![user, id], |row| row.get(0)).optional()?;
            tracks.extend(text.and_then(|text| serde_json::from_str(&text).ok()));
        }
        Ok(PlaysPage { plays: rows.into_iter().map(|(_, play)| play).collect(), tracks, removed, seq, latest, more })
    }

    pub fn admin_overview(&self) -> Result<AdminOverview, StoreError> {
        let conn = self.conn();
        let mut stmt = conn.prepare(&format!("{ADMIN_USER} ORDER BY u.folded"))?;
        let users = stmt.query_map([], admin_user)?.collect::<Result<Vec<_>, _>>()?;
        let sum = |of: fn(&AdminUser) -> i64| users.iter().map(of).sum();
        Ok(AdminOverview {
            total_users: users.len() as i64,
            total_records: sum(|user| user.records),
            total_plays: sum(|user| user.plays),
            total_listened_ms: sum(|user| user.listened_ms),
            users,
        })
    }

    pub fn admin_details(&self, id: i64) -> Result<AdminDetails, StoreError> {
        let conn = self.conn();
        let user = conn.query_row(&format!("{ADMIN_USER} WHERE u.id = ?1"), [id], admin_user).optional()?.ok_or(StoreError::NoAccount)?;
        let (week_plays, week_listened_ms) = conn.query_row(
            "SELECT count(*), coalesce(sum(played_ms), 0) FROM plays WHERE user_id = ?1 AND started_at >= ?2",
            params![id, now_ms() - 7 * DAY_MS],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )?;
        let recent = conn
            .prepare("SELECT track, title, artist, started_at, played_ms FROM plays WHERE user_id = ?1 ORDER BY started_at DESC LIMIT 100")?
            .query_map([id], |row| Ok(Play { track: row.get(0)?, title: row.get(1)?, artist: row.get(2)?, started_at: row.get(3)?, played_ms: row.get(4)?, ..Play::default() }))?
            .collect::<Result<_, _>>()?;
        let top = |sql: &str| -> Result<Vec<AdminTop>, StoreError> {
            let mut stmt = conn.prepare(sql)?;
            let rows = stmt.query_map([id], |row| Ok(AdminTop { title: row.get(0)?, artist: row.get(1)?, plays: row.get(2)?, listened_ms: row.get(3)? }))?;
            Ok(rows.collect::<Result<_, _>>()?)
        };
        let top_tracks = top("SELECT title, artist, count(*) AS n, sum(played_ms) AS ms FROM plays WHERE user_id = ?1 GROUP BY track ORDER BY n DESC, ms DESC LIMIT 20")?;
        let top_artists = top("SELECT artist, '', count(*) AS n, sum(played_ms) AS ms FROM plays WHERE user_id = ?1 AND artist <> '' GROUP BY artist ORDER BY n DESC, ms DESC LIMIT 20")?;
        // the values are the app's own JSON: a field that is missing or of another type reads as empty
        let added = conn
            .prepare(
                "SELECT coalesce(json_extract(r.value, '$.track.title'), ''),
                   coalesce((SELECT group_concat(json_extract(a.value, '$.name'), ', ') FROM json_each(r.value, '$.track.artists') a WHERE a.type = 'object'), ''),
                   CASE WHEN r.key < 'like:' THEN (SELECT json_extract(p.value, '$.title') FROM records p
                     WHERE p.user_id = r.user_id AND p.key = 'playlist:' || substr(r.key, 6, instr(substr(r.key, 6), ':') - 1)) END,
                   CAST(coalesce(json_extract(r.value, '$.likedAt'), json_extract(r.value, '$.addedAt'), 0) AS INTEGER) AS at
                 FROM records r
                 WHERE r.user_id = ?1 AND r.value IS NOT NULL AND ((r.key >= 'like:' AND r.key < 'like;') OR (r.key >= 'item:' AND r.key < 'item;'))
                 ORDER BY at DESC LIMIT 100",
            )?
            .query_map([id], |row| Ok(AdminAdded { title: text(row, 0)?.unwrap_or_default(), artist: text(row, 1)?.unwrap_or_default(), playlist: text(row, 2)?, at: row.get(3)? }))?
            .collect::<Result<_, _>>()?;
        let playlists = conn
            .prepare(
                "SELECT json_extract(p.value, '$.title'),
                   (SELECT count(*) FROM records i WHERE i.user_id = p.user_id AND i.value IS NOT NULL
                     AND i.key >= 'item:' || substr(p.key, 10) || ':' AND i.key < 'item:' || substr(p.key, 10) || ';') AS songs
                 FROM records p WHERE p.user_id = ?1 AND p.value IS NOT NULL AND p.key >= 'playlist:' AND p.key < 'playlist;'
                 ORDER BY songs DESC LIMIT 100",
            )?
            .query_map([id], |row| Ok(AdminPlaylist { title: text(row, 0)?.unwrap_or_default(), songs: row.get(1)? }))?
            .collect::<Result<_, _>>()?;
        Ok(AdminDetails { user, week_plays, week_listened_ms, recent, top_tracks, top_artists, added, playlists })
    }

    pub fn page(&self, user: i64, after: i64) -> Result<Page, StoreError> {
        let conn = self.conn();
        let (library, latest, plays): (String, i64, i64) =
            conn.query_row("SELECT library, seq, play_seq FROM users WHERE id = ?1", [user], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?;
        let mut stmt = conn.prepare("SELECT key, value, seq FROM records WHERE user_id = ?1 AND seq > ?2 ORDER BY seq")?;
        let mut rows = stmt.query(params![user, after])?;
        let (mut records, mut bytes, mut more) = (Vec::new(), 0, false);
        while let Some(row) = rows.next()? {
            if records.len() == PAGE_RECORDS || bytes > PAGE_BYTES {
                more = true;
                break;
            }
            let raw: Option<String> = row.get(1)?;
            bytes += raw.as_ref().map_or(0, String::len);
            let value = raw.map(|text| serde_json::from_str(&text)).transpose().map_err(|err| StoreError::Internal(err.to_string()))?;
            records.push(Record { key: row.get(0)?, value, seq: row.get(2)? });
        }
        Ok(Page { library, latest, records, more, profile: Some(profile(&conn, user)?), plays: Some(plays), taste: true })
    }

    pub fn push(&self, user: i64, changes: &[Change]) -> Result<Pushed, StoreError> {
        if changes.len() > MAX_CHANGES {
            return Err(StoreError::Invalid("too many changes in one request"));
        }
        let mut conn = self.conn();
        let tx = conn.transaction()?;
        let before: i64 = tx.query_row("SELECT seq FROM users WHERE id = ?1", [user], |row| row.get(0))?;
        let mut latest = before;
        let (mut accepted, mut conflicts) = (Vec::new(), Vec::new());
        for change in changes {
            let parsed = if change.key.len() <= MAX_KEY_BYTES { key::parse(&change.key) } else { None };
            let parsed = parsed.ok_or(StoreError::Invalid("unknown kind of record"))?;
            let value = change.value.as_ref().map(ToString::to_string);
            if value.as_ref().is_some_and(|value| value.len() > MAX_VALUE_BYTES) {
                return Err(StoreError::Invalid("a record is too large"));
            }
            let current: Option<(Option<String>, i64)> = tx
                .query_row("SELECT value, seq FROM records WHERE user_id = ?1 AND key = ?2", params![user, change.key], |row| Ok((row.get(0)?, row.get(1)?)))
                .optional()?;
            let seq = current.as_ref().map_or(0, |(_, seq)| *seq);
            if seq != change.base {
                let value = current.and_then(|(value, _)| value).map(|text| serde_json::from_str(&text)).transpose().map_err(|err| StoreError::Internal(err.to_string()))?;
                conflicts.push(Record { key: change.key.clone(), value, seq });
                continue;
            }
            latest += 1;
            tx.execute(
                "INSERT INTO records (user_id, key, value, seq) VALUES (?1, ?2, ?3, ?4)
                 ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value, seq = excluded.seq",
                params![user, change.key, value, latest],
            )?;
            // a deleted playlist takes its songs along; the one deletion says it all
            if let (Key::Playlist(id), None) = (parsed, &value) {
                let prefix = key::item(id, "");
                tx.execute("DELETE FROM records WHERE user_id = ?1 AND key >= ?2 AND key < ?3", params![user, prefix, format!("item:{id};")])?;
                tx.execute("DELETE FROM records WHERE user_id = ?1 AND key = ?2", params![user, key::cover(id)])?;
            }
            accepted.push(Accepted { key: change.key.clone(), seq: latest });
        }
        let (count, bytes): (i64, i64) = tx.query_row(
            "SELECT count(*), coalesce(sum(length(CAST(value AS BLOB)) + length(key)), 0) FROM records WHERE user_id = ?1",
            [user],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )?;
        if count > MAX_USER_RECORDS || bytes > MAX_USER_BYTES {
            return Err(StoreError::Full);
        }
        tx.execute("UPDATE users SET seq = ?2 WHERE id = ?1", params![user, latest])?;
        tx.commit()?;
        Ok(Pushed { before, latest, accepted, conflicts })
    }
}

fn not_the_admin(conn: &Connection, id: i64) -> Result<(), StoreError> {
    let folded: Option<String> = conn.query_row("SELECT folded FROM users WHERE id = ?1", [id], |row| row.get(0)).optional()?;
    if folded.ok_or(StoreError::NoAccount)? == ADMIN { Err(StoreError::Invalid("the administrator's account stays")) } else { Ok(()) }
}

fn verify_password(password: &str, hash: &str) -> Result<(), StoreError> {
    let parsed = PasswordHash::new(hash).map_err(|err| StoreError::Internal(err.to_string()))?;
    Argon2::default().verify_password(password.as_bytes(), &parsed).map_err(|_| StoreError::WrongPassword)
}

const ADMIN_USER: &str = "SELECT u.id, u.name, u.created_at,
    (SELECT count(*) FROM records r WHERE r.user_id = u.id AND r.value IS NOT NULL),
    (SELECT count(*) FROM records r WHERE r.user_id = u.id AND r.value IS NOT NULL AND r.key >= 'like:' AND r.key < 'like;'),
    (SELECT count(*) FROM records r WHERE r.user_id = u.id AND r.value IS NOT NULL AND r.key >= 'playlist:' AND r.key < 'playlist;'),
    (SELECT count(*) FROM plays p WHERE p.user_id = u.id),
    (SELECT coalesce(sum(p.played_ms), 0) FROM plays p WHERE p.user_id = u.id),
    (SELECT max(p.started_at) FROM plays p WHERE p.user_id = u.id),
    (SELECT max(s.used_at) FROM sessions s WHERE s.user_id = u.id),
    u.banned_at, u.folded, u.plan, u.plan_until
  FROM users u";

fn admin_user(row: &rusqlite::Row) -> rusqlite::Result<AdminUser> {
    Ok(AdminUser {
        id: row.get(0)?,
        name: row.get(1)?,
        created_at: row.get(2)?,
        records: row.get(3)?,
        likes: row.get(4)?,
        playlists: row.get(5)?,
        plays: row.get(6)?,
        listened_ms: row.get(7)?,
        last_play_at: row.get(8)?,
        last_seen_at: row.get(9)?,
        banned_at: row.get(10)?,
        admin: row.get::<_, String>(11)? == ADMIN,
        plan: plan(row, 12, 13)?,
    })
}

/// What an account sent is not trusted to be text.
fn text(row: &rusqlite::Row, at: usize) -> rusqlite::Result<Option<String>> {
    Ok(match row.get_ref(at)? {
        rusqlite::types::ValueRef::Text(bytes) => Some(String::from_utf8_lossy(bytes).into_owned()),
        _ => None,
    })
}

/// Whether a removal `r` covers a play; its days are those of the clock the play was heard by.
fn within(started_at: &str, tz: &str) -> String {
    format!("{started_at} <= r.at AND (r.from_ms IS NULL OR {started_at} - {tz} * 60000 >= r.from_ms) AND (r.to_ms IS NULL OR {started_at} - {tz} * 60000 < r.to_ms)")
}

fn short(text: &str) -> String {
    text.chars().take(300).collect()
}

/// A plan that ran out is none.
fn plan(row: &rusqlite::Row<'_>, tier: usize, until: usize) -> rusqlite::Result<Option<Plan>> {
    let (tier, until): (Option<String>, Option<i64>) = (row.get(tier)?, row.get(until)?);
    Ok(tier.filter(|_| until.is_none_or(|at| at > now_ms())).map(|tier| Plan { tier, until }))
}

fn profile(conn: &Connection, id: i64) -> rusqlite::Result<Profile> {
    conn.query_row("SELECT u.name, a.hash, u.folded, u.plan, u.plan_until FROM users u LEFT JOIN avatars a ON a.user_id = u.id WHERE u.id = ?1", [id], |row| {
        Ok(Profile { user: row.get(0)?, avatar: row.get(1)?, admin: row.get::<_, String>(2)? == ADMIN, plan: plan(row, 3, 4)? })
    })
}

fn open_session(conn: &Connection, user: i64) -> Result<String, StoreError> {
    let token = random_hex::<32>();
    let now = now_ms();
    conn.execute("INSERT INTO sessions (token_hash, user_id, created_at, used_at) VALUES (?1, ?2, ?3, ?3)", params![token_hash(&token), user, now])?;
    conn.execute(
        "DELETE FROM sessions WHERE user_id = ?1 AND token_hash NOT IN (SELECT token_hash FROM sessions WHERE user_id = ?1 ORDER BY used_at DESC, created_at DESC LIMIT ?2)",
        params![user, MAX_SESSIONS],
    )?;
    Ok(token)
}
