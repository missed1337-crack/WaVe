use std::collections::{HashMap, HashSet};
use std::path::PathBuf;

use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::routing::{delete, get, post};
use axum::{Json, Router};
use nuvo_contracts::{DownloadSummary, Items, StartDownload};
use nuvo_store::downloads::{self, NewDownload};
use nuvo_store::now_ms;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::error::ApiError;
use crate::extract::JsonBody;
use crate::routes::local::{canonical_or_same, refused_target};
use crate::state::AppState;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/v1/fs/downloads", post(start))
        .route("/v1/downloads", get(list))
        .route("/v1/downloads/{id}", delete(cancel))
        .route("/v1/downloads/waiting", get(waiting))
        .route("/v1/downloads/saved", get(saved))
        .route("/v1/downloads/items/{track_id}/failed", post(failed))
}

async fn start(State(state): State<AppState>, JsonBody(body): JsonBody<StartDownload>) -> Result<(StatusCode, Json<DownloadSummary>), ApiError> {
    let data = state.data()?;
    let format = body.format.clone().unwrap_or_else(|| "original".into());
    if format != "original" && format != "mp3" {
        return Err(ApiError::Invalid("format is original or mp3".into()));
    }
    if format == "mp3" && state.env.find("ffmpeg").is_none() {
        crate::tool_update::request(&state, None);
        return Err(ApiError::Conflict("ffmpeg is still downloading; try MP3 again in a minute".into()));
    }
    let raw = PathBuf::from(&body.dir);
    if !raw.is_absolute() {
        return Err(ApiError::Invalid("dir must be absolute".into()));
    }
    let dir = tokio::fs::canonicalize(&raw).await.map_err(|_| ApiError::Invalid("the folder is gone".into()))?;
    if !tokio::fs::metadata(&dir).await.is_ok_and(|m| m.is_dir()) {
        return Err(ApiError::Invalid("pick a folder".into()));
    }
    let data_dir = canonical_or_same(state.paths.db.parent()).await;
    let cache_dir = canonical_or_same(state.paths.audio.parent()).await;
    if let Some(why) = refused_target(&dir, &[&data_dir, &cache_dir]) {
        return Err(ApiError::Invalid(why.into()));
    }
    let dir = dir.to_str().ok_or_else(|| ApiError::Invalid("the folder name is not valid UTF-8".into()))?.to_string();
    let label = body.label.clone().filter(|l| !l.trim().is_empty()).unwrap_or_else(|| "WaVe".into());
    let summary = data
        .db
        .call(move |c| {
            for snapshot in &body.tracks {
                nuvo_store::tracks::upsert(c, snapshot, now_ms())?;
            }
            let mut track_ids = downloads::track_ids_for(c, body.playlist_id.as_deref(), body.liked, &body.track_ids)?;
            let mut playlist_file = body.playlist_file;
            if body.only_new && !track_ids.is_empty() {
                let folder = std::path::Path::new(&dir);
                let there: std::collections::HashSet<String> =
                    downloads::saved_in(c, &dir, &format)?.into_iter().filter(|(_, name)| std::fs::metadata(folder.join(name)).is_ok_and(|meta| meta.len() > 0)).map(|(id, _)| id).collect();
                let wanted = track_ids.len();
                track_ids.retain(|id| !there.contains(id));
                if track_ids.is_empty() {
                    return Err(nuvo_store::StoreError::Conflict("every song is already saved in this folder"));
                }
                // a list of the new songs alone would pass for the whole playlist
                playlist_file &= track_ids.len() == wanted;
            }
            downloads::create(c, &NewDownload { dir, format, label, playlist_file, track_ids }, now_ms())
        })
        .await?;
    crate::downloads::poke(&state);
    Ok((StatusCode::ACCEPTED, Json(summary)))
}

async fn list(State(state): State<AppState>) -> Result<Json<Items<DownloadSummary>>, ApiError> {
    let data = state.data()?;
    Ok(Json(Items { items: data.db.call(downloads::list).await? }))
}

async fn cancel(State(state): State<AppState>, Path(id): Path<String>) -> Result<StatusCode, ApiError> {
    let data = state.data()?;
    data.db.call(move |c| downloads::cancel(c, &id)).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
struct Limit {
    limit: Option<usize>,
}

async fn waiting(State(state): State<AppState>, Query(q): Query<Limit>) -> Result<Json<Items<Value>>, ApiError> {
    let data = state.data()?;
    Ok(Json(Items { items: data.db.call(move |c| downloads::waiting(c, q.limit.unwrap_or(1))).await? }))
}

#[derive(Deserialize)]
struct Which {
    /// The files were handed on, so a finished save counts without them.
    #[serde(default)]
    any: bool,
}

#[derive(Serialize)]
struct Saved {
    saved: Vec<String>,
    waiting: Vec<String>,
    failed: Vec<String>,
}

/// What became of the songs asked for: a song whose file was deleted is not saved any more.
async fn saved(State(state): State<AppState>, Query(q): Query<Which>) -> Result<Json<Saved>, ApiError> {
    let data = state.data()?;
    let attempts = data.db.call(downloads::attempts).await?;
    let sorted = tokio::task::spawn_blocking(move || {
        // one look into each folder instead of one at every file
        let mut folders: HashMap<String, HashSet<String>> = HashMap::new();
        let mut states: HashMap<String, &'static str> = HashMap::new();
        for item in attempts {
            let known = states.get(&item.track_id).copied();
            let next = match item.state.as_str() {
                "queued" => "waiting",
                "failed" if known != Some("saved") => "failed",
                "done" => {
                    let there = if q.any {
                        !item.cancelled
                    } else {
                        let names = folders.entry(item.dir).or_insert_with_key(|dir| names_in(dir));
                        item.file_name.is_some_and(|name| names.contains(&name))
                    };
                    if !there {
                        continue;
                    }
                    "saved"
                }
                _ => continue,
            };
            states.insert(item.track_id, next);
        }
        let of = |wanted: &str| states.iter().filter(|(_, state)| **state == wanted).map(|(id, _)| id.clone()).collect::<Vec<_>>();
        Saved { saved: of("saved"), waiting: of("waiting"), failed: of("failed") }
    })
    .await
    .map_err(|_| ApiError::Conflict("the folders could not be read".into()))?;
    Ok(Json(sorted))
}

fn names_in(dir: &str) -> HashSet<String> {
    std::fs::read_dir(dir).into_iter().flatten().flatten().filter_map(|entry| entry.file_name().into_string().ok()).collect()
}

async fn failed(State(state): State<AppState>, Path(track_id): Path<String>) -> Result<StatusCode, ApiError> {
    let data = state.data()?;
    data.db.call(move |c| downloads::fail_track(c, &track_id, "the track could not be fetched")).await?;
    Ok(StatusCode::NO_CONTENT)
}