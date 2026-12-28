use nuvo_contracts::catalog::ArtistRef;
use nuvo_net::Url;
use serde_json::{Value, json};

use crate::catalog::{collection, linked};
use crate::client::SoundCloud;
use crate::link::{self, Link};
use crate::{ScError, ids, map};

#[derive(Debug, Clone, PartialEq)]
pub struct ImportListing {
    pub label: String,
    pub likes_of: Option<String>,
    pub rows: Vec<Value>,
    pub partial: bool,
}

/// One thing a profile offers for a transfer. `url` is what `import_listing` reads.
#[derive(Debug, Clone, PartialEq)]
pub struct ProfileList {
    pub url: String,
    pub title: String,
    pub count: Option<i64>,
    pub cover: Option<String>,
    pub album: bool,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Profile {
    pub name: String,
    pub likes_url: String,
    pub likes: Option<i64>,
    pub lists: Vec<ProfileList>,
}

const SETS_PER_PAGE: usize = 50;
/// Enough for 1,000 sets of each kind.
const SET_PAGES: usize = 20;

fn profile_list(set: &Value) -> Option<ProfileList> {
    let url = text(set, "/permalink_url")?;
    let summary = map::set_summary(set)?;
    Some(ProfileList { url, title: summary.title, count: summary.track_count, cover: summary.cover.map(|c| c.url), album: map::is_album(set) })
}

/// A profile's name or any link into it, as the profile's own address.
fn profile_name(input: &str) -> Option<String> {
    let value = input.trim().trim_start_matches('@');
    let name = match link::parse(value) {
        Some(Link::Canonical(url)) => Url::parse(&url).ok()?.path_segments()?.find(|p| !p.is_empty())?.to_string(),
        Some(Link::Short(_)) => return None,
        None => value.to_string(),
    };
    (!name.is_empty() && name.len() <= 64 && name.bytes().all(|b| b.is_ascii_alphanumeric() || b"-_".contains(&b))).then_some(name)
}

/// Pages of 50 likes: enough for the daemon's 20,000-row import cap.
const LIKES_PAGES: usize = 400;

fn text(record: &Value, pointer: &str) -> Option<String> {
    record.pointer(pointer)?.as_str().map(str::trim).filter(|s| !s.is_empty()).map(str::to_string)
}

pub fn strip_artist(title: &str, artist: &str) -> String {
    for separator in [" - ", " – ", " — "] {
        if let Some((head, rest)) = title.split_once(separator)
            && !rest.trim().is_empty()
            && head.trim().to_lowercase() == artist.trim().to_lowercase()
        {
            return rest.trim().to_string();
        }
    }
    title.trim().to_string()
}

pub fn import_row(record: &Value, set_artwork: Option<&str>) -> Option<Value> {
    let mut track = map::track(record)?;
    let artist = text(record, "/publisher_metadata/artist").or_else(|| text(record, "/user/username"));
    if let Some(artist) = &artist {
        track.title = strip_artist(&track.title, artist);
        track.artists = vec![ArtistRef { id: track.artists.first().map(|a| a.id.clone()).unwrap_or_default(), name: artist.clone() }];
    }
    let artwork = text(record, "/artwork_url");
    let avatar = text(record, "/user/avatar_url");
    track.cover = map::cover(artwork.as_deref().or(set_artwork).or(avatar.as_deref()));
    let album = text(record, "/publisher_metadata/release_title");
    let mut row = json!({ "title": track.title, "artists": artist.into_iter().collect::<Vec<_>>() });
    if let Some(album) = album {
        row["album"] = json!(album);
    }
    if track.duration_ms > 0 {
        row["durationMs"] = json!(track.duration_ms);
    }
    row["track"] = serde_json::to_value(&track).ok()?;
    Some(row)
}

impl SoundCloud {
    // Short links are followed and must land on SoundCloud again
    async fn canonical_link(&self, input: &str) -> Result<String, ScError> {
        let invalid = || ScError::Invalid(input.trim().to_string());
        match link::parse(input).ok_or_else(invalid)? {
            Link::Canonical(url) => Ok(url),
            Link::Short(short) => match self.follow_short(&short).await.and_then(|url| link::parse(&url)) {
                Some(Link::Canonical(url)) => Ok(url),
                _ => Err(invalid()),
            },
        }
    }

    /// What a public profile shows without an account: its likes, its own playlists and the ones it liked.
    pub async fn profile(&self, input: &str) -> Result<Profile, ScError> {
        let short = match link::parse(input) {
            Some(Link::Short(_)) => Some(self.canonical_link(input).await?),
            _ => None,
        };
        let name = profile_name(short.as_deref().unwrap_or(input)).ok_or_else(|| ScError::Invalid(input.trim().to_string()))?;
        let user = self.api("resolve", &[("url", format!("https://soundcloud.com/{name}"))]).await?;
        let num = map::num(&user).filter(|_| user.get("kind").and_then(Value::as_str) == Some("user")).ok_or(ScError::NotFound)?;
        let (own, liked) = tokio::join!(self.sets(num, "playlists_without_albums"), self.sets(num, "playlist_likes"));
        let mut lists: Vec<ProfileList> = Vec::new();
        for list in own?.iter().chain(&liked?).filter_map(|item| profile_list(item.get("playlist").unwrap_or(item))) {
            if !lists.iter().any(|known| known.url == list.url) {
                lists.push(list);
            }
        }
        Ok(Profile {
            name: text(&user, "/username").unwrap_or_else(|| name.clone()),
            likes_url: format!("https://soundcloud.com/{name}/likes"),
            likes: user.get("likes_count").and_then(Value::as_i64),
            lists,
        })
    }

    async fn sets(&self, user: u64, listing: &str) -> Result<Vec<Value>, ScError> {
        let (mut items, mut next) = collection(&self.api(&format!("users/{user}/{listing}"), &linked(SETS_PER_PAGE)).await?);
        for _ in 1..SET_PAGES {
            let Some(cursor) = next.take() else { break };
            let Ok((more, after)) = self.page(&ids::user_id(user), listing, &cursor).await else { break };
            if more.is_empty() {
                break;
            }
            items.extend(more);
            next = after;
        }
        Ok(items)
    }

    /// Records the signed-in page read, as import rows; songs named by number only are looked up.
    pub async fn import_rows(&self, records: Vec<Value>, set_artwork: Option<&str>) -> Vec<Value> {
        self.filled(records).await.iter().filter_map(|record| import_row(record, set_artwork)).collect()
    }

    pub async fn import_listing(&self, input: &str) -> Result<ImportListing, ScError> {
        let canonical = self.canonical_link(input).await?;
        let url = Url::parse(&canonical).map_err(|_| ScError::Invalid(canonical.clone()))?;
        let parts: Vec<&str> = url.path_segments().map(|s| s.filter(|p| !p.is_empty()).collect()).unwrap_or_default();
        if let [user, "likes"] = parts[..] {
            return self.likes_listing(user).await;
        }
        let entity = self.api("resolve", &[("url", canonical.clone())]).await?;
        match entity.get("kind").and_then(Value::as_str) {
            Some("track") => {
                let row = import_row(&entity, None).ok_or(ScError::NotFound)?;
                Ok(ImportListing { label: row["title"].as_str().unwrap_or_default().to_string(), likes_of: None, rows: vec![row], partial: false })
            }
            Some("playlist") => {
                let num = map::num(&entity).ok_or(ScError::NotFound)?;
                let (set, tracks) = self.set_record(&ids::set_id(num)).await?;
                let artwork = text(&set, "/artwork_url");
                Ok(ImportListing {
                    label: text(&set, "/title").unwrap_or_default(),
                    likes_of: None,
                    rows: tracks.iter().filter_map(|t| import_row(t, artwork.as_deref())).collect(),
                    partial: false,
                })
            }
            _ => Err(ScError::Invalid(canonical)),
        }
    }

    async fn likes_listing(&self, user: &str) -> Result<ImportListing, ScError> {
        let profile = self.api("resolve", &[("url", format!("https://soundcloud.com/{user}"))]).await?;
        let num = map::num(&profile).filter(|_| profile.get("kind").and_then(Value::as_str) == Some("user")).ok_or(ScError::NotFound)?;
        let name = text(&profile, "/username").unwrap_or_else(|| user.to_string());
        let mut rows = Vec::new();
        let mut next: Option<String> = None;
        let mut partial = false;
        for _ in 0..LIKES_PAGES {
            let page = match self.likes_page(num, next.as_deref()).await {
                Ok(page) => page,
                Err(_) if !rows.is_empty() => {
                    partial = true;
                    break;
                }
                Err(error) => return Err(error),
            };
            rows.extend(page.tracks.iter().filter_map(|t| import_row(t, None)));
            match page.next {
                Some(more) => next = Some(more),
                None => break,
            }
        }
        Ok(ImportListing { label: name.clone(), likes_of: Some(name), rows, partial })
    }
}
