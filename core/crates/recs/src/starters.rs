use nuvo_store::{StoreError, favorites};
use rusqlite::{Connection, params};
use serde_json::Value;

use crate::savepoint;

pub fn replace(conn: &Connection, artists: &[Value], picks: &[Value], now: i64) -> Result<usize, StoreError> {
    savepoint(conn, "starters", || favorites::replace(conn, artists, picks, now))
}

pub fn fallback_seeds(conn: &Connection, limit: usize, skip: &[String]) -> Result<Vec<String>, StoreError> {
    let mut stmt = conn.prepare(
        "SELECT f.track_id FROM (
             SELECT track_id, 0 AS tier, added_at FROM rec_starters
             UNION ALL
             SELECT track_id, 1 AS tier, added_at FROM playlist_items
              WHERE playlist_id NOT IN (SELECT id FROM taste_excluded WHERE kind = 'playlist')
         ) AS f
         WHERE f.track_id NOT IN (SELECT value FROM json_each(?1))
           AND NOT EXISTS(SELECT 1 FROM taste_excluded x WHERE x.kind = 'track' AND x.id = f.track_id)
           AND NOT EXISTS(SELECT 1 FROM suppressions s WHERE s.scope = 'exact' AND s.key = f.track_id)
         GROUP BY f.track_id ORDER BY min(f.tier), max(f.added_at) DESC, f.track_id
         LIMIT ?2",
    )?;
    let rows = stmt.query_map(params![serde_json::to_string(skip)?, limit as i64], |r| r.get(0))?;
    Ok(rows.collect::<Result<_, _>>()?)
}
