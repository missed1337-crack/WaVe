mod common;

use std::collections::HashSet;

use common::{DAY, NOW, play, skip, snapshot};
use nuvo_contracts::{WaveRequest, WaveResponse};
use nuvo_recs::{pool, starters, suppress, wave};
use nuvo_store::{Connection, library, settings};
use serde_json::{Value, json};

fn request(mode: &str, recent: &[String]) -> WaveRequest {
    WaveRequest { mode: mode.into(), recent: recent.to_vec(), session_id: Some("now".into()), limit: Some(8), tz_offset_min: Some(0), ..Default::default() }
}

#[test]
fn artist_station_and_freshness() {
    let (_dir, conn) = listener();
    let mut req = request("mine", &[]);
    assert_eq!(wave::taste(&conn, NOW).unwrap().len(), 10);
    req.artists = vec!["Known 0".into()];
    req.fresh = Some(0.0);
    req.limit = Some(2);
    assert_eq!(artists(&wave::next(&conn, &req, NOW, 1).unwrap()), vec!["Known 0", "Known 0"]);
    req.fresh = Some(1.0);
    assert!(ids(&wave::next(&conn, &req, NOW, 1).unwrap()).iter().all(|id| id.starts_with('n')));
}

#[test]
fn a_wave_that_learns_anew_forgets_old_plays_and_starts_from_the_picked_artists() {
    let (_dir, conn) = listener();
    let since = NOW - DAY;
    settings::set(&conn, settings::WAVE_SINCE, &json!(since)).unwrap();
    assert!(wave::taste(&conn, NOW).unwrap().is_empty());
    // it still plays while it knows nothing
    assert_eq!(wave::next(&conn, &request("mine", &[]), NOW, 1).unwrap().items.len(), 8);

    let picks: Vec<Value> = ["Known 3", "Picked"].iter().flat_map(|a| (0..3).map(move |s| snapshot(&format!("{a}-{s}").replace(' ', "_"), &format!("{a} hit {s}"), a))).collect();
    starters::replace(&conn, &[], &picks, NOW).unwrap();
    let names = |conn: &Connection| wave::taste(conn, NOW).unwrap().iter().map(|t| t["name"].as_str().unwrap().to_string()).collect::<HashSet<_>>();
    assert_eq!(names(&conn), HashSet::from(["Known 3".to_string(), "Picked".to_string()]));
    let mut req = request("mine", &[]);
    req.fresh = Some(0.0);
    for seed in 0..20 {
        assert!(artists(&wave::next(&conn, &req, NOW, seed).unwrap()).iter().all(|a| a == "Known 3" || a == "Picked"));
    }

    play(&conn, "later", "Later", "s2", NOW - 1000, json!({}));
    assert!(names(&conn).contains("Later"));
}

fn ids(wave: &WaveResponse) -> Vec<String> {
    wave.items.iter().map(|i| i.track["id"].as_str().unwrap().to_string()).collect()
}

fn artists(wave: &WaveResponse) -> Vec<String> {
    wave.items.iter().map(|i| i.track["artists"][0]["name"].as_str().unwrap().to_string()).collect()
}

/// Ten loved artists with four songs each and thirty unheard neighbours.
fn listener() -> (tempfile::TempDir, Connection) {
    let (dir, conn) = common::open();
    settings::set(&conn, settings::WAVE_SINCE, &json!(0)).unwrap();
    for a in 0..10 {
        for s in 0..4 {
            play(&conn, &format!("k{a}-{s}"), &format!("Known {a}"), "old", NOW - 20 * DAY + a * 10 + s, json!({}));
        }
    }
    let fresh: Vec<Value> = (0..30).map(|n| snapshot(&format!("n{n}"), &format!("Fresh {n}"), &format!("New {n}"))).collect();
    pool::replace(&conn, "k0-0", pool::YT_RADIO, &fresh, NOW - DAY).unwrap();
    (dir, conn)
}

#[test]
fn my_wave_plays_loved_and_unheard_songs_by_halves_and_keeps_artists_apart() {
    let (_dir, conn) = listener();
    for seed in 0..20 {
        let wave = wave::next(&conn, &request("mine", &[]), NOW, seed).unwrap();
        let new = ids(&wave).iter().filter(|id| id.starts_with('n')).count();
        assert_eq!((wave.items.len(), new), (8, 4), "seed {seed}: every other song is new");
        assert!(ids(&wave)[0].starts_with('k'), "the station opens with a song the listener loves");
        let names = artists(&wave);
        assert!(names.windows(2).all(|w| w[0] != w[1]), "{names:?}");
        assert!(names.iter().all(|n| names.iter().filter(|m| *m == n).count() <= 2), "{names:?}");
    }
    let rows: HashSet<Vec<String>> = (0..20).map(|seed| ids(&wave::next(&conn, &request("mine", &[]), NOW, seed).unwrap())).collect();
    assert!(rows.len() > 15, "each start is another row of songs");
}

#[test]
fn the_halves_hold_over_a_long_sitting() {
    let (_dir, conn) = listener();
    let (mut recent, mut new) = (Vec::new(), 0);
    for batch in 0..8 {
        let mut req = request("mine", &recent);
        req.limit = Some(5);
        let wave = wave::next(&conn, &req, NOW, batch).unwrap();
        new += wave.items.iter().filter(|i| i.reason.kind == "new").count();
        recent.extend(ids(&wave));
    }
    assert!((17..=23).contains(&new), "{new} of {} are new", recent.len());
}

#[test]
fn what_is_played_most_often_comes_first() {
    let (_dir, conn) = listener();
    for n in 0..30 {
        play(&conn, &format!("k7-{}", n % 4), "Known 7", "often", NOW - 30 * DAY + n * 1000, json!({}));
    }
    // liked, but hardly ever played
    library::like(&conn, "k1-0", Some(snapshot("k1-0", "Song k1-0", "Known 1")), NOW - 30 * DAY).unwrap();
    let count = |name: &str| (0..80).filter(|seed| artists(&wave::next(&conn, &request("mine", &[]), NOW, *seed).unwrap()).iter().any(|n| n == name)).count();
    let (often, liked) = (count("Known 7"), count("Known 2"));
    assert!(often > liked * 3 / 2, "often {often}, seldom {liked}");
    let taste = wave::taste(&conn, NOW).unwrap();
    assert_eq!((taste[0]["name"].as_str(), taste[0]["weight"].as_f64()), (Some("Known 7"), Some(34.0)));
}

#[test]
fn something_new_plays_only_unheard_songs_and_says_when_they_run_out() {
    let (_dir, conn) = listener();
    let mut recent = Vec::new();
    for batch in 0..3 {
        let wave = wave::next(&conn, &request("new", &recent), NOW, batch).unwrap();
        assert_eq!(wave.items.len(), 8);
        assert!(wave.items.iter().all(|i| i.reason.kind == "new"));
        assert!(!wave.seeds.is_empty() && !wave.seeds.contains(&"k0-0".to_string()), "k0-0 was asked yesterday: {:?}", wave.seeds);
        recent.extend(ids(&wave));
    }
    assert_eq!(recent.iter().collect::<HashSet<_>>().len(), 24, "no song twice");
    let last = wave::next(&conn, &request("new", &recent), NOW, 9).unwrap();
    assert_eq!((last.items.len(), last.unheard), (6, 0));
}

#[test]
fn the_station_goes_on_when_a_small_library_has_been_played() {
    let (_dir, conn) = common::open();
    for n in 0..6 {
        library::like(&conn, &format!("l{n}"), Some(snapshot(&format!("l{n}"), &format!("Liked {n}"), &format!("Artist {n}"))), NOW - DAY).unwrap();
    }
    let mut recent: Vec<String> = Vec::new();
    for batch in 0..12 {
        let mut req = request("mine", &recent);
        req.limit = Some(3);
        let wave = wave::next(&conn, &req, NOW, batch).unwrap();
        assert_eq!(wave.items.len(), 3, "batch {batch}");
        for id in ids(&wave) {
            play(&conn, &id, "Artist", "now", NOW + recent.len() as i64, json!({}));
            recent.push(id);
        }
    }
    assert!(recent.windows(2).all(|w| w[0] != w[1]), "{recent:?}");
}

#[test]
fn a_skip_moves_the_artist_away_and_hidden_songs_never_play() {
    let (_dir, conn) = listener();
    for a in 1..=3 {
        play(&conn, &format!("k{a}-0"), &format!("Known {a}"), "now", NOW - 60_000 + a, skip(4_000));
    }
    suppress::not_interested(&conn, "k9-0", "artist_forever", NOW).unwrap();
    suppress::not_interested(&conn, "n5", "exact", NOW).unwrap();
    let (mut skipped, mut others) = (0, 0);
    for seed in 0..60 {
        let wave = wave::next(&conn, &request("mine", &[]), NOW, seed).unwrap();
        for (id, name) in ids(&wave).iter().zip(artists(&wave)) {
            assert!(name != "Known 9" && id != "n5", "{id} is hidden");
            match name.as_str() {
                "Known 1" | "Known 2" | "Known 3" => skipped += 1,
                "Known 4" | "Known 5" | "Known 6" => others += 1,
                _ => {}
            }
        }
    }
    assert!(skipped * 3 < others, "skipped artists {skipped}, others {others}");
}

#[test]
fn an_empty_library_and_a_wrong_mode() {
    let (_dir, conn) = common::open();
    let wave = wave::next(&conn, &request("mine", &[]), NOW, 1).unwrap();
    assert!(wave.items.is_empty() && wave.seeds.is_empty());
    assert!(wave::next(&conn, &request("jazz", &[]), NOW, 1).is_err());
}
