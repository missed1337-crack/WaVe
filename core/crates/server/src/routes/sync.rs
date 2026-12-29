use axum::body::Bytes;
use axum::extract::rejection::BytesRejection;
use axum::extract::{DefaultBodyLimit, Path, State};
use axum::http::{HeaderValue, StatusCode, header};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post, put};
use axum::{Json, Router};
use nuvo_contracts::{SyncPassword, SyncPause, SyncPlays, SyncRename, SyncSignIn, SyncStatus};
use nuvo_sync::{AdminDetails, AdminOverview, Ban, Grant, MAX_AVATAR_BYTES};

use crate::error::ApiError;
use crate::extract::{JsonBody, body_error};
use crate::state::AppState;
use crate::sync;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/v1/sync/status", get(status))
        .route("/v1/sync/release", post(release))
        .route("/v1/sync/admin", get(admin_overview))
        .route("/v1/sync/admin/{id}", get(admin_details).delete(admin_delete))
        .route("/v1/sync/admin/{id}/ban", put(admin_ban))
        .route("/v1/sync/admin/{id}/plan", put(admin_plan))
        .route("/v1/sync/plays", put(share_plays))
        .route("/v1/sync/account", put(sign_in).delete(sign_out))
        .route("/v1/sync/name", put(rename))
        .route("/v1/sync/password", put(change_password))
        .route("/v1/sync/avatar", get(avatar).put(set_avatar).delete(remove_avatar).layer(DefaultBodyLimit::max(MAX_AVATAR_BYTES)))
        .route("/v1/sync/now", post(now))
        .route("/v1/sync/pause", post(pause))
}

async fn status(State(state): State<AppState>) -> Result<Json<SyncStatus>, ApiError> {
    state.sync.seen();
    Ok(Json(sync::status(&state).await?))
}

async fn release(State(state): State<AppState>, JsonBody(url): JsonBody<String>) -> Result<Json<serde_json::Value>, ApiError> {
    Ok(Json(sync::latest_release(&state, &url).await?))
}

async fn admin_overview(State(state): State<AppState>) -> Result<Json<AdminOverview>, ApiError> {
    Ok(Json(sync::admin_overview(&state).await?))
}

async fn admin_details(State(state): State<AppState>, Path(id): Path<i64>) -> Result<Json<AdminDetails>, ApiError> {
    Ok(Json(sync::admin_details(&state, id).await?))
}

async fn admin_ban(State(state): State<AppState>, Path(id): Path<i64>, JsonBody(ban): JsonBody<Ban>) -> Result<StatusCode, ApiError> {
    sync::admin_ban(&state, id, ban).await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn admin_plan(State(state): State<AppState>, Path(id): Path<i64>, JsonBody(grant): JsonBody<Grant>) -> Result<StatusCode, ApiError> {
    sync::admin_plan(&state, id, grant).await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn admin_delete(State(state): State<AppState>, Path(id): Path<i64>) -> Result<StatusCode, ApiError> {
    sync::admin_delete(&state, id).await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn share_plays(State(state): State<AppState>, JsonBody(body): JsonBody<SyncPlays>) -> Result<Json<SyncStatus>, ApiError> {
    let status = sync::share_plays(&state, body.share, body.past).await?;
    state.sync.wake();
    Ok(Json(status))
}

async fn sign_in(State(state): State<AppState>, JsonBody(form): JsonBody<SyncSignIn>) -> Result<Json<SyncStatus>, ApiError> {
    Ok(Json(sync::sign_in(&state, form).await?))
}

async fn sign_out(State(state): State<AppState>) -> Result<Json<SyncStatus>, ApiError> {
    Ok(Json(sync::sign_out(&state).await?))
}

async fn rename(State(state): State<AppState>, JsonBody(form): JsonBody<SyncRename>) -> Result<Json<SyncStatus>, ApiError> {
    Ok(Json(sync::rename(&state, form.user).await?))
}

async fn change_password(State(state): State<AppState>, JsonBody(form): JsonBody<SyncPassword>) -> Result<StatusCode, ApiError> {
    sync::change_password(&state, form.current, form.password).await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn avatar(State(state): State<AppState>) -> Result<Response, ApiError> {
    let (mime, bytes) = sync::avatar(&state).await?.ok_or_else(|| ApiError::NotFound("no picture".into()))?;
    // the page asks with ?v=<hash>, so a cached copy can never be stale
    let headers = [
        (header::CONTENT_TYPE, HeaderValue::from_static(mime)),
        (header::CACHE_CONTROL, HeaderValue::from_static("private, max-age=31536000, immutable")),
        (header::X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff")),
    ];
    Ok((headers, bytes).into_response())
}

async fn set_avatar(State(state): State<AppState>, body: Result<Bytes, BytesRejection>) -> Result<Json<SyncStatus>, ApiError> {
    Ok(Json(sync::set_avatar(&state, body.map_err(body_error)?).await?))
}

async fn remove_avatar(State(state): State<AppState>) -> Result<Json<SyncStatus>, ApiError> {
    Ok(Json(sync::remove_avatar(&state).await?))
}

/// Answers at once: a first upload can take minutes. The status tells when it is over.
async fn now(State(state): State<AppState>) -> StatusCode {
    tokio::spawn(async move { sync::sync_now(&state).await });
    StatusCode::ACCEPTED
}

async fn pause(State(state): State<AppState>, JsonBody(body): JsonBody<SyncPause>) -> StatusCode {
    state.sync.pause(body.paused);
    StatusCode::NO_CONTENT
}
