// The endless station on Home: it asks nothing and reads the taste from likes, plays and skips

use std::collections::{HashMap, HashSet};

use nuvo_contracts::{RankReason, RankedItem, WaveRequest, WaveResponse};
use nuvo_store::{StoreError, settings};
use rusqlite::{Connection, params};
use serde_json::Value;

use crate::keys::{self, TrackKey};
use crate::mixes::{self, Scored};
use crate::pmi;
use crate::rank::{MAX_IDS, MAX_LIMIT, PMI_NEIGHBOUR, Rng, ids_query, session};
use crate::rewards::{self, Affinity};

const DEFAULT_LIMIT: usize = 5;
/// Half of the station is new unless the listener asked for another share.
const FRESH: f64 = 0.5;
/// What the listener plays most often leads the station: up to this much on top of the taste, which is about 0-1.5.
const OFTEN_SONG: f64 = 1.2;
const OFTEN_ARTIST: f64 = 0.8;
const OFTEN_WINDOW_MS: i64 = 90 * DAY_MS;
const TASTE_SEEDS: usize = 40;
/// A favourite picked by hand: liked from the start, and worth this many plays in the taste.
const PICKED_TASTE: f64 = 1.0;
const PICKED_PLAYS: f64 = 3.0;
/// With fewer songs than this the wave would go round in circles, so the older library helps out.
const ENOUGH_HEARD: usize = 10;
const ENOUGH_PICKED: usize = 3;
const MAX_SPACING: usize = 50;
const ARTIST_WINDOW: usize = 8;
const ARTIST_CAP: usize = 2;
const NEXT_SEEDS: usize = 3;
const SEED_REST_MS: i64 = 7 * DAY_MS;
const DAY_MS: i64 = 86_400_000;
/// Smaller keeps closer to the best scores, larger surprises more. Scores are 0-1 here.
const TEMPERATURE: f64 = 0.3;
const TIME_WEIGHT: f64 = 0.3;
const TIME_REASON: f64 = 0.15;
const JUST_PLAYED: f64 = 0.6;
const JUST_PLAYED_DAYS: f64 = 2.0;
const SKIPPED_ARTIST: f64 = 0.8;
const SKIPPED_NEIGHBOUR: f64 = 0.4;
const FINISHED_ARTIST: f64 = 0.2;
const FINISHED_NEIGHBOUR: f64 = 0.4;

struct Song {
    id: String,
    snapshot: Value,
    key: TrackKey,
    reason: RankReason,
    score: f64,
}

/// What this sitting says: the artist or a neighbour of a skipped song waits, of a finished one comes sooner.
struct Mood<'a> {
    finished: &'a [String],
    negative: &'a [String],
    keys: HashMap<String, TrackKey>,
    pmi: pmi::Pmi,
}

impl Mood<'_> {
    fn shift(&self, id: &str, key: &TrackKey) -> f64 {
        let same_artist = |ids: &[String]| ids.iter().any(|other| self.keys.get(other).is_some_and(|k| k.same_artist(key)));
        let near = |ids: &[String]| ids.iter().map(|other| self.pmi.get(other, id)).fold(0.0, f64::max);
        let mut shift = FINISHED_NEIGHBOUR * near(self.finished);
        if same_artist(self.negative) {
            shift -= SKIPPED_ARTIST;
        } else if same_artist(self.finished) {
            shift += FINISHED_ARTIST;
        }
        if near(self.negative) > PMI_NEIGHBOUR {
            shift -= SKIPPED_NEIGHBOUR;
        }
        shift
    }
}

/// Best first, but shuffled by the scores' own weight, so the station never plays the same row twice.
fn draw(mut songs: Vec<Song>, rng: &mut Rng) -> Vec<Song> {
    let (min, max) = songs.iter().fold((f64::MAX, f64::MIN), |(lo, hi), s| (lo.min(s.score), hi.max(s.score)));
    for song in &mut songs {
        let level = if max > min { (song.score - min) / (max - min) } else { 1.0 };
        let gumbel = -(-rng.next_f64().max(f64::MIN_POSITIVE).ln()).max(f64::MIN_POSITIVE).ln();
        song.score = level / TEMPERATURE + gumbel;
    }
    songs.sort_by(|a, b| b.score.total_cmp(&a.score));
    songs
}

/// `before` ends with the song just picked; only its last `apart_by` songs may not come again in another version.
fn take(songs: &mut Vec<Song>, before: &[TrackKey], apart_by: usize) -> Option<Song> {
    let tail = |most: usize| &before[before.len().saturating_sub(most)..];
    let (window, works) = (tail(ARTIST_WINDOW), tail(apart_by));
    let new_work = |s: &Song| !works.iter().any(|k| k.same_work(&s.key) >= 1.0);
    let apart = |s: &Song| !before.last().is_some_and(|k| k.same_artist(&s.key));
    let rare = |s: &Song| window.iter().filter(|k| k.same_artist(&s.key)).count() < ARTIST_CAP;
    let at = songs
        .iter()
        .position(|s| new_work(s) && apart(s) && rare(s))
        .or_else(|| songs.iter().position(|s| new_work(s) && apart(s)))
        .or_else(|| songs.iter().position(new_work))?;
    Some(songs.remove(at))
}

/// What the wave knows of the listener since it began to learn anew.
struct Loved {
    since: i64,
    /// Heard, liked or picked since then, and the older songs of the picked artists.
    own: Vec<Scored>,
    /// The rest of the library.
    older: Vec<Scored>,
    picked: HashSet<String>,
    /// Heard or liked since then.
    recent: HashSet<String>,
}

fn loved(conn: &Connection, now: i64, affinity: &Affinity) -> Result<Loved, StoreError> {
    let since = settings::get(conn, settings::WAVE_SINCE)?.and_then(|v| v.as_i64()).unwrap_or(0);
    let mut own = mixes::picked(conn, now, affinity, since)?;
    // an old dislike of the same artist does not outweigh the choice
    own.iter_mut().for_each(|t| t.taste = t.taste.max(0.0) + PICKED_TASTE);
    let picked: HashSet<String> = own.iter().map(|t| t.id.clone()).collect();
    let artists: HashSet<String> = own.iter().map(|t| t.artist_key.clone()).filter(|key| !key.is_empty()).collect();
    let recent: HashSet<String> = ids_query(
        conn,
        "SELECT track_id FROM play_events WHERE started_at >= ?1 AND (end_reason = 'complete' OR played_ms >= 30000)
         UNION SELECT track_id FROM liked_tracks WHERE liked_at >= ?1",
        [since],
    )?
    .into_iter()
    .collect();
    let library = mixes::library(conn, now, affinity, &HashSet::new())?.into_iter().filter(|t| t.taste > 0.0 && !picked.contains(&t.id));
    let (known, older): (Vec<_>, Vec<_>) = library.partition(|t| recent.contains(&t.id) || artists.contains(&t.artist_key));
    own.extend(known);
    Ok(Loved { since, own, older, picked, recent })
}

/// How many times each song was listened to of late.
fn listens(conn: &Connection, now: i64, since: i64) -> Result<HashMap<String, f64>, StoreError> {
    let mut stmt = conn.prepare(
        "SELECT track_id, sum(max(loop_count, 1)) FROM play_events
         WHERE started_at >= ?1 AND (end_reason = 'complete' OR played_ms >= 30000) GROUP BY track_id",
    )?;
    Ok(stmt.query_map([since.max(now - OFTEN_WINDOW_MS)], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<Result<_, _>>()?)
}

/// Moves the songs and artists played most often to the front; a hundred plays do not outweigh ten by ten times.
fn by_listening(library: &mut [Scored], listens: &HashMap<String, f64>) {
    let mut artists = HashMap::<String, f64>::new();
    for t in library.iter().filter(|t| !t.artist_key.is_empty()) {
        *artists.entry(t.artist_key.clone()).or_default() += listens.get(&t.id).copied().unwrap_or(0.0);
    }
    let most = |counts: &HashMap<String, f64>| counts.values().copied().fold(1.0, f64::max).ln_1p();
    let (top_song, top_artist) = (most(listens), most(&artists));
    let share = |count: Option<&f64>, top: f64| count.copied().unwrap_or(0.0).ln_1p() / top;
    for t in library.iter_mut() {
        t.taste += OFTEN_SONG * share(listens.get(&t.id), top_song) + OFTEN_ARTIST * share(artists.get(&t.artist_key), top_artist);
    }
    library.sort_by(|a, b| b.taste.total_cmp(&a.taste).then_with(|| a.id.cmp(&b.id)));
}

/// The artists by how much they are listened to; a like without a play yet weighs as one.
pub fn taste(conn: &Connection, now: i64) -> Result<Vec<Value>, StoreError> {
    keys::refresh(conn)?;
    let affinity = rewards::affinity(conn, now)?;
    let loved = loved(conn, now, &affinity)?;
    let listens = listens(conn, now, loved.since)?;
    let mut scores = HashMap::<String, (f64, HashSet<String>)>::new();
    for t in loved.own {
        if t.artist_name.trim().is_empty() { continue; }
        let picked = if loved.picked.contains(&t.id) { PICKED_PLAYS } else { 0.0 };
        let heard = listens.get(&t.id).copied().unwrap_or(if loved.recent.contains(&t.id) { 1.0 } else { 0.0 });
        if picked + heard <= 0.0 { continue; }
        let row = scores.entry(t.artist_name).or_default();
        row.0 += picked + heard;
        for tag in [&t.snapshot["local"]["genre"], &t.snapshot["genre"]] {
            if let Some(name) = tag.as_str() {
                row.1.insert(name.trim().to_lowercase());
            }
        }
    }
    let mut top: Vec<_> = scores.into_iter().collect();
    top.sort_by(|a,b| b.1.0.total_cmp(&a.1.0).then(a.0.cmp(&b.0)));
    Ok(top.into_iter().take(24).map(|(name,(weight, genres))| serde_json::json!({"name":name,"weight":weight,"genres":genres})).collect())
}

pub fn next(conn: &Connection, req: &WaveRequest, now: i64, seed: u64) -> Result<WaveResponse, StoreError> {
    let only_new = match req.mode.as_str() {
        "mine" => false,
        "new" => true,
        _ => return Err(StoreError::Invalid("mode must be mine or new".into())),
    };
    if req.artists.len() > 24 || req.fresh.is_some_and(|x| !(0.0..=1.0).contains(&x)) {
        return Err(StoreError::Invalid("invalid wave selection".into()));
    }
    if req.recent.len() > MAX_IDS {
        return Err(StoreError::Invalid(format!("at most {MAX_IDS} recent ids")));
    }
    let limit = req.limit.unwrap_or(DEFAULT_LIMIT).clamp(1, MAX_LIMIT);
    let mut rng = Rng::new(seed);
    keys::refresh(conn)?;
    let affinity = rewards::affinity(conn, now)?;
    let bucket = rewards::bucket_now(now, req.tz_offset_min.unwrap_or(0));
    let Loved { since, own: mut library, older, picked, .. } = loved(conn, now, &affinity)?;
    if !req.artists.is_empty() || library.len() < if picked.is_empty() { ENOUGH_HEARD } else { ENOUGH_PICKED } {
        library.extend(older);
    }
    let gone: HashSet<String> = ids_query(conn, "SELECT id FROM tracks WHERE source = 'local' AND id NOT IN (SELECT track_id FROM local_files)", [])?.into_iter().collect();
    library.retain(|t| (req.artists.is_empty() || req.artists.contains(&t.artist_name)) && !gone.contains(&t.id));
    by_listening(&mut library, &listens(conn, now, since)?);
    let unheard = mixes::unheard(conn, now, &affinity, &library, &HashSet::new(), if req.artists.is_empty() { TASTE_SEEDS } else { library.len().min(TASTE_SEEDS) })?;

    // A small library comes round again sooner than a large one
    let spacing = (library.len() / 2).min(MAX_SPACING);
    let mut rested: HashSet<String> = req.recent.iter().rev().take(spacing).cloned().collect();
    rested.extend(ids_query(
        conn,
        "SELECT track_id FROM play_events GROUP BY track_id ORDER BY max(started_at) DESC, track_id LIMIT ?1",
        [(spacing / 2) as i64],
    )?);
    let queued: HashSet<&String> = req.recent.iter().collect();

    let sitting = session(conn, req.session_id.as_deref(), now)?;
    let anchors: Vec<String> = sitting.finished.iter().chain(&sitting.negative).cloned().collect();
    let song_ids: Vec<String> = library.iter().map(|t| t.id.clone()).chain(unheard.iter().map(|t| t.id.clone())).collect();
    let all_ids: Vec<String> = song_ids.iter().chain(&anchors).chain(&req.recent).cloned().collect();
    let all_keys = keys::load(conn, &all_ids)?;
    let mood = Mood { finished: &sitting.finished, negative: &sitting.negative, pmi: pmi::compute(conn, &anchors, &song_ids)?, keys: keys::load(conn, &anchors)? };
    let last_played: HashMap<String, i64> = {
        let mut stmt = conn.prepare("SELECT track_id, max(started_at) FROM play_events WHERE started_at >= ?1 GROUP BY track_id")?;
        stmt.query_map([now - 14 * DAY_MS], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<Result<_, _>>()?
    };

    let mut known = Vec::new();
    for t in &library {
        let Some(key) = all_keys.get(&t.id).filter(|_| !rested.contains(&t.id)) else { continue };
        let time = affinity.bucket(&t.artist_key, bucket);
        let just = last_played.get(&t.id).map_or(0.0, |at| JUST_PLAYED * (-((now - at).max(0) as f64 / DAY_MS as f64) / JUST_PLAYED_DAYS).exp());
        let reason = if time > TIME_REASON {
            RankReason { kind: "time", name: None }
        } else {
            RankReason { kind: "artist", name: Some(t.artist_name.clone()) }
        };
        known.push(Song { id: t.id.clone(), snapshot: t.snapshot.clone(), key: key.clone(), reason, score: t.taste + TIME_WEIGHT * time - just + mood.shift(&t.id, key) });
    }
    let mut new = Vec::new();
    for t in unheard {
        let Some(key) = all_keys.get(&t.id).filter(|_| !queued.contains(&t.id)) else { continue };
        let Ok(snapshot) = serde_json::from_str(&t.raw) else { continue };
        let score = t.score + mood.shift(&t.id, key);
        new.push(Song { key: key.clone(), reason: RankReason { kind: "new", name: None }, score, id: t.id, snapshot });
    }
    let (mut known, mut new) = (draw(known, &mut rng), draw(new, &mut rng));
    let seeds = seeds(conn, if req.artists.is_empty() { &sitting.finished } else { &[] }, &known, now)?;

    let mut before: Vec<TrackKey> = req.recent.iter().filter_map(|id| all_keys.get(id).cloned()).collect();
    let fresh = req.fresh.unwrap_or(FRESH);
    // the new songs are spread evenly, and a station just started opens with a loved one
    let phase = if req.recent.is_empty() { 0.0 } else { rng.next_f64() };
    let is_new = |slot: usize| (phase + (slot + 1) as f64 * fresh).floor() > (phase + slot as f64 * fresh).floor();
    let mut items = Vec::new();
    for slot in 0..limit {
        let apart_by = spacing + slot;
        let picked = if only_new {
            take(&mut new, &before, apart_by)
        } else if is_new(slot) {
            take(&mut new, &before, apart_by).or_else(|| take(&mut known, &before, apart_by))
        } else {
            take(&mut known, &before, apart_by).or_else(|| take(&mut new, &before, apart_by))
        };
        let Some(song) = picked else { break };
        before.push(song.key);
        items.push(RankedItem { track: song.snapshot, reason: song.reason });
    }
    Ok(WaveResponse { items, unheard: new.len(), seeds })
}

/// Liked songs whose neighbours were not looked up this week.
fn seeds(conn: &Connection, finished: &[String], known: &[Song], now: i64) -> Result<Vec<String>, StoreError> {
    let asked: HashSet<String> = ids_query(conn, "SELECT DISTINCT seed_id FROM pool_fetches WHERE fetched_at >= ?1", params![now - SEED_REST_MS])?.into_iter().collect();
    let mut seeds: Vec<String> = Vec::new();
    for id in finished.iter().rev().chain(known.iter().map(|s| &s.id)) {
        if seeds.len() < NEXT_SEEDS && !id.starts_with("local:") && !asked.contains(id) && !seeds.contains(id) {
            seeds.push(id.clone());
        }
    }
    Ok(seeds)
}
