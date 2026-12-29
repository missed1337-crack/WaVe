use serde::{Deserialize, Serialize};
use serde_json::Value;

/// The port the server listens on unless told otherwise, and the one a bare home address stands for.
pub const DEFAULT_PORT: u16 = 4747;
pub const MAX_KEY_BYTES: usize = 400;
/// A playlist cover (400 KB) in base64 fits; a track snapshot is capped at 64 KB by the library.
pub const MAX_VALUE_BYTES: usize = 700 * 1024;
pub const MAX_CHANGES: usize = 500;
pub const MAX_PUSH_BYTES: usize = 6 * 1024 * 1024;
pub const PAGE_RECORDS: usize = 1000;
pub const PAGE_BYTES: usize = 4 * 1024 * 1024;
pub const MIN_PASSWORD_CHARS: usize = 8;
pub const MAX_PASSWORD_BYTES: usize = 256;
/// The app sends a square of 512 pixels, which stays well below this.
pub const MAX_AVATAR_BYTES: usize = 400 * 1024;

/// What a picture is by its first bytes; nothing else is taken for one.
pub fn picture_mime(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        Some("image/jpeg")
    } else if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        Some("image/png")
    } else if bytes.len() >= 12 && &bytes[..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        Some("image/webp")
    } else {
        None
    }
}

/// `like:<track>`, `saved:<kind>:<id>`, `playlist:<id>`, `item:<playlist>:<item>`, `cover:<playlist>`,
/// `taste:artists` (the favourite artists).
pub mod key {
    pub fn like(track: &str) -> String {
        format!("like:{track}")
    }

    pub fn saved(kind: &str, id: &str) -> String {
        format!("saved:{kind}:{id}")
    }

    pub fn playlist(id: &str) -> String {
        format!("playlist:{id}")
    }

    pub fn item(playlist: &str, item: &str) -> String {
        format!("item:{playlist}:{item}")
    }

    pub fn cover(playlist: &str) -> String {
        format!("cover:{playlist}")
    }

    /// Only a server whose `Page` says `taste` takes it.
    pub const FAVORITES: &str = "taste:artists";

    #[derive(Debug, Clone, Copy, PartialEq, Eq)]
    pub enum Key<'a> {
        Like(&'a str),
        Saved(&'a str, &'a str),
        Playlist(&'a str),
        Item(&'a str, &'a str),
        Cover(&'a str),
        Favorites,
    }

    pub fn parse(key: &str) -> Option<Key<'_>> {
        if key == FAVORITES {
            return Some(Key::Favorites);
        }
        let (family, rest) = key.split_once(':')?;
        if rest.is_empty() {
            return None;
        }
        let pair = || rest.split_once(':').filter(|(a, b)| !a.is_empty() && !b.is_empty());
        match family {
            "like" => Some(Key::Like(rest)),
            "saved" => pair().filter(|(kind, _)| matches!(*kind, "album" | "artist" | "playlist")).map(|(kind, id)| Key::Saved(kind, id)),
            // a playlist id never holds a colon: its items are found by the prefix "item:<playlist>:"
            "playlist" if !rest.contains(':') => Some(Key::Playlist(rest)),
            "cover" if !rest.contains(':') => Some(Key::Cover(rest)),
            "item" => pair().map(|(playlist, item)| Key::Item(playlist, item)),
            _ => None,
        }
    }
}

/// One thing of the library as the server holds it. `value: None` means it was deleted.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Record {
    pub key: String,
    pub value: Option<Value>,
    pub seq: i64,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct Page {
    /// Changes when the server's data is not the data of last time: the app then compares everything anew.
    pub library: String,
    pub latest: i64,
    pub records: Vec<Record>,
    pub more: bool,
    /// The name and picture as they are now: another device may have changed them.
    #[serde(default)]
    pub profile: Option<Profile>,
    /// The newest `seq` of the history of listening; none from a server that does not hand it out.
    #[serde(default)]
    pub plays: Option<i64>,
    /// The server takes the favourite artists; one from before them refuses the whole push.
    #[serde(default)]
    pub taste: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Profile {
    pub user: String,
    /// The hash of the picture, which changes with it; none without a picture.
    pub avatar: Option<String>,
    /// May open the overview of all accounts.
    #[serde(default)]
    pub admin: bool,
    /// What the administrator gave this account; none once it ran out.
    #[serde(default)]
    pub plan: Option<Plan>,
}

/// The tiers there are. A plan carries its tier as text: an app from before a new tier still reads the page.
pub const TIERS: [&str; 2] = ["plus", "pro"];

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Plan {
    pub tier: String,
    /// When it runs out; none for one without an end.
    #[serde(default)]
    pub until: Option<i64>,
}

/// `tier: None` takes the plan away. `days` are added to what is left of the same tier; none gives it without an end.
#[derive(Debug, Serialize, Deserialize)]
pub struct Grant {
    pub tier: Option<String>,
    #[serde(default)]
    pub days: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Change {
    pub key: String,
    pub value: Option<Value>,
    /// The `seq` this change builds on, 0 for something the app never saw on the server.
    pub base: i64,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct Push {
    pub changes: Vec<Change>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct Accepted {
    pub key: String,
    pub seq: i64,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct Pushed {
    /// The newest `seq` before and after this push: an app that had seen `before` has now seen `latest`.
    pub before: i64,
    pub latest: i64,
    pub accepted: Vec<Accepted>,
    /// Changed on the server meanwhile, as it is there now; `seq: 0` when the server knows no such record.
    pub conflicts: Vec<Record>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct Credentials {
    pub user: String,
    pub password: String,
}

/// One listening of a song, sent only by an account that agreed to it.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Play {
    pub track: String,
    pub title: String,
    pub artist: String,
    pub started_at: i64,
    pub played_ms: i64,
    #[serde(default)]
    pub tz_offset_min: i64,
    /// The rest of the event for the other devices of the account; the server does not look inside.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub detail: Option<Value>,
}

pub const MAX_PLAYS: usize = 500;
pub const MAX_PLAY_DETAIL_BYTES: usize = 2 * 1024;
/// A song described longer than this travels by its name alone.
pub const MAX_PLAY_TRACK_BYTES: usize = 8 * 1024;

#[derive(Debug, Serialize, Deserialize)]
pub struct Plays {
    pub plays: Vec<Play>,
    /// The songs of these plays as the library knows them, each with its `id`.
    #[serde(default)]
    pub tracks: Vec<Value>,
}

/// A part of the history taken off everywhere: what started up to `at`, between two moments of the listener's own clock.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Removed {
    pub from: Option<i64>,
    pub to: Option<i64>,
    pub at: i64,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct PlaysPage {
    pub plays: Vec<Play>,
    pub tracks: Vec<Value>,
    pub removed: Vec<Removed>,
    /// Where the next page starts.
    pub seq: i64,
    pub latest: i64,
    pub more: bool,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AdminUser {
    pub id: i64,
    pub name: String,
    pub records: i64,
    pub likes: i64,
    pub playlists: i64,
    pub plays: i64,
    pub listened_ms: i64,
    pub last_play_at: Option<i64>,
    pub created_at: i64,
    pub last_seen_at: Option<i64>,
    /// Since when the account is closed to its owner.
    #[serde(default)]
    pub banned_at: Option<i64>,
    /// The administrator's own account, which is neither banned nor deleted.
    #[serde(default)]
    pub admin: bool,
    #[serde(default)]
    pub plan: Option<Plan>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct Ban {
    pub banned: bool,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AdminOverview {
    pub total_users: i64,
    pub total_records: i64,
    pub total_plays: i64,
    pub total_listened_ms: i64,
    pub users: Vec<AdminUser>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AdminTop {
    pub title: String,
    /// Empty in the list of artists.
    pub artist: String,
    pub plays: i64,
    pub listened_ms: i64,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AdminAdded {
    pub title: String,
    pub artist: String,
    /// The playlist the song went to; none for a like.
    pub playlist: Option<String>,
    pub at: i64,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct AdminPlaylist {
    pub title: String,
    pub songs: i64,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AdminDetails {
    pub user: AdminUser,
    pub week_plays: i64,
    pub week_listened_ms: i64,
    pub recent: Vec<Play>,
    pub top_tracks: Vec<AdminTop>,
    pub top_artists: Vec<AdminTop>,
    pub added: Vec<AdminAdded>,
    pub playlists: Vec<AdminPlaylist>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct Rename {
    pub user: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct NewPassword {
    pub current: String,
    pub password: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct Session {
    pub user: String,
    pub token: String,
    /// The same as in `Page`: tells an account from another one, whatever it is called now.
    #[serde(default)]
    pub library: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct Hello {
    pub nuvo_sync: u32,
    pub registration: Registration,
}

pub const PROTOCOL: u32 = 1;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Registration {
    Open,
    Closed,
}

/// `code` is what the app acts on.
#[derive(Debug, Serialize, Deserialize)]
pub struct Problem {
    pub code: String,
    pub message: String,
}
