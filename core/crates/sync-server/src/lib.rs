pub mod limit;
pub mod store;

use std::net::{IpAddr, Ipv4Addr, SocketAddr};
use std::sync::Arc;
use std::time::Duration;

use axum::body::Bytes;
use axum::extract::{ConnectInfo, DefaultBodyLimit, Path, Query, State};
use axum::http::header::{AUTHORIZATION, CONTENT_TYPE};
use axum::http::{Extensions, HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post, put};
use axum::{Json, Router};
use nuvo_sync::{AdminDetails, AdminOverview, Ban, Credentials, Grant, Hello, MAX_PUSH_BYTES, NewPassword, PROTOCOL, Page, Plays, PlaysPage, Problem, Profile, Push, Pushed, Registration, Removed, Rename, Session};
use tokio::sync::Semaphore;

use limit::Attempts;
use store::{Store, StoreError};

pub struct Options {
    pub registration: Registration,
    /// Behind a reverse proxy every caller has the proxy's address; the last `X-Forwarded-For` entry is the one it added.
    pub behind_proxy: bool,
}

struct Shared {
    store: Store,
    options: Options,
    attempts: Attempts,
    /// A password hash takes 19 MB and a core: a crowd at the door waits instead of filling the memory.
    hashing: Semaphore,
}

type App = Arc<Shared>;

pub enum ApiError {
    Store(StoreError),
    Closed,
    NoPicture,
    SlowDown,
}

impl From<StoreError> for ApiError {
    fn from(err: StoreError) -> Self {
        Self::Store(err)
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let (status, code, message) = match self {
            Self::NoPicture => (StatusCode::NOT_FOUND, "no_picture", "this account has no picture".into()),
            Self::Closed => (StatusCode::FORBIDDEN, "closed", "this server takes no new accounts".into()),
            Self::SlowDown => (StatusCode::TOO_MANY_REQUESTS, "slow_down", "too many attempts, wait a few minutes".into()),
            Self::Store(err) => match err {
                StoreError::Invalid(message) => (StatusCode::BAD_REQUEST, "invalid", message.to_string()),
                StoreError::Taken => (StatusCode::CONFLICT, "taken", err.to_string()),
                StoreError::WrongPassword => (StatusCode::FORBIDDEN, "wrong_password", err.to_string()),
                StoreError::NotAdmin => (StatusCode::FORBIDDEN, "not_admin", err.to_string()),
                StoreError::Banned => (StatusCode::FORBIDDEN, "banned", err.to_string()),
                StoreError::NoAccount => (StatusCode::NOT_FOUND, "no_account", err.to_string()),
                StoreError::SignedOut => (StatusCode::UNAUTHORIZED, "signed_out", err.to_string()),
                StoreError::Full => (StatusCode::INSUFFICIENT_STORAGE, "full", err.to_string()),
                StoreError::Sql(_) | StoreError::Internal(_) => {
                    eprintln!("error: {err}");
                    (StatusCode::INTERNAL_SERVER_ERROR, "internal", "internal error".into())
                }
            },
        };
        (status, Json(Problem { code: code.into(), message })).into_response()
    }
}

const TIDY_EVERY: Duration = Duration::from_secs(60 * 60);

/// Needs a running tokio: the hourly clean-up starts here.
pub fn router(store: Store, options: Options) -> Router {
    let shared = Arc::new(Shared { store, options, attempts: Attempts::default(), hashing: Semaphore::new(2) });
    let weak = Arc::downgrade(&shared);
    tokio::spawn(async move {
        loop {
            tokio::time::sleep(TIDY_EVERY).await;
            let Some(app) = weak.upgrade() else { return };
            if let Err(ApiError::Store(err)) = blocking(&app, Store::tidy).await {
                eprintln!("error: {err}");
            }
        }
    });
    Router::new()
        .route("/", get(|| async { "WaVe sync server. Sign in from the WaVe app." }))
        .route("/v1/hello", get(hello))
        .route("/v1/register", post(register))
        .route("/v1/login", post(login))
        .route("/v1/admin/overview", get(admin_overview))
        .route("/v1/admin/users/{id}", get(admin_details).delete(admin_delete))
        .route("/v1/admin/users/{id}/ban", put(admin_ban))
        .route("/v1/admin/users/{id}/plan", put(admin_plan))
        .route("/v1/plays", get(plays).post(add_plays).delete(remove_plays))
        .route("/v1/plays/remove", post(remove_some_plays))
        .route("/v1/logout", post(logout))
        .route("/v1/account/name", put(rename))
        .route("/v1/account/password", put(change_password))
        .route("/v1/account/avatar", get(avatar).put(set_avatar).delete(remove_avatar))
        .route("/v1/records", get(records).post(push))
        // the changes are counted in bytes of values; JSON around them needs room too
        .layer(DefaultBodyLimit::max(MAX_PUSH_BYTES + 2 * 1024 * 1024))
        .with_state(shared)
}

async fn blocking<T: Send + 'static>(app: &App, work: impl FnOnce(&Store) -> Result<T, StoreError> + Send + 'static) -> Result<T, ApiError> {
    let app = app.clone();
    tokio::task::spawn_blocking(move || work(&app.store)).await.map_err(|err| StoreError::Internal(err.to_string()))?.map_err(ApiError::Store)
}

fn caller(app: &App, headers: &HeaderMap, extensions: &Extensions) -> IpAddr {
    let direct = extensions.get::<ConnectInfo<SocketAddr>>().map_or(IpAddr::V4(Ipv4Addr::UNSPECIFIED), |info| info.0.ip());
    if !app.options.behind_proxy {
        return direct;
    }
    let forwarded = headers.get("x-forwarded-for").and_then(|value| value.to_str().ok()).and_then(|list| list.rsplit(',').next());
    forwarded.and_then(|ip| ip.trim().parse().ok()).unwrap_or(direct)
}

fn token(headers: &HeaderMap) -> Result<String, ApiError> {
    let presented = headers.get(AUTHORIZATION).and_then(|value| value.to_str().ok()).and_then(|value| value.strip_prefix("Bearer "));
    presented.map(str::to_string).ok_or(ApiError::Store(StoreError::SignedOut))
}

async fn hello(State(app): State<App>) -> Json<Hello> {
    Json(Hello { nuvo_sync: PROTOCOL, registration: app.options.registration })
}

async fn register(State(app): State<App>, headers: HeaderMap, extensions: Extensions, Json(body): Json<Credentials>) -> Result<Json<Session>, ApiError> {
    let ip = caller(&app, &headers, &extensions);
    if !app.attempts.allow(&format!("register {ip}")) {
        return Err(ApiError::SlowDown);
    }
    match app.options.registration {
        Registration::Open => {}
        Registration::Closed => return Err(ApiError::Closed),
    }
    let _turn = app.hashing.acquire().await.map_err(|err| StoreError::Internal(err.to_string()))?;
    Ok(Json(blocking(&app, move |store| store.register(&body.user, &body.password)).await?))
}

async fn login(State(app): State<App>, headers: HeaderMap, extensions: Extensions, Json(body): Json<Credentials>) -> Result<Json<Session>, ApiError> {
    let from = format!("login {}", caller(&app, &headers, &extensions));
    let account = format!("account {}", body.user.trim().to_lowercase());
    if !app.attempts.allow(&from) || !app.attempts.allow(&account) {
        return Err(ApiError::SlowDown);
    }
    let _turn = app.hashing.acquire().await.map_err(|err| StoreError::Internal(err.to_string()))?;
    let session = blocking(&app, move |store| store.login(&body.user, &body.password)).await?;
    app.attempts.forget(&from);
    app.attempts.forget(&account);
    Ok(Json(session))
}

async fn admin_overview(State(app): State<App>, headers: HeaderMap) -> Result<Json<AdminOverview>, ApiError> {
    let token = token(&headers)?;
    Ok(Json(
        blocking(&app, move |store| {
            store.admin(&token)?;
            store.admin_overview()
        })
        .await?,
    ))
}

async fn admin_details(State(app): State<App>, headers: HeaderMap, Path(id): Path<i64>) -> Result<Json<AdminDetails>, ApiError> {
    let token = token(&headers)?;
    Ok(Json(
        blocking(&app, move |store| {
            store.admin(&token)?;
            store.admin_details(id)
        })
        .await?,
    ))
}

async fn admin_ban(State(app): State<App>, headers: HeaderMap, Path(id): Path<i64>, Json(body): Json<Ban>) -> Result<StatusCode, ApiError> {
    let token = token(&headers)?;
    blocking(&app, move |store| {
        store.admin(&token)?;
        store.set_banned(id, body.banned)
    })
    .await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn admin_plan(State(app): State<App>, headers: HeaderMap, Path(id): Path<i64>, Json(body): Json<Grant>) -> Result<StatusCode, ApiError> {
    let token = token(&headers)?;
    blocking(&app, move |store| {
        store.admin(&token)?;
        store.set_plan(id, &body)
    })
    .await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn admin_delete(State(app): State<App>, headers: HeaderMap, Path(id): Path<i64>) -> Result<StatusCode, ApiError> {
    let token = token(&headers)?;
    blocking(&app, move |store| {
        store.admin(&token)?;
        store.delete_user(id)
    })
    .await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn add_plays(State(app): State<App>, headers: HeaderMap, Json(body): Json<Plays>) -> Result<StatusCode, ApiError> {
    let token = token(&headers)?;
    blocking(&app, move |store| store.add_plays(store.session(&token)?, &body)).await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn remove_plays(State(app): State<App>, headers: HeaderMap) -> Result<StatusCode, ApiError> {
    let token = token(&headers)?;
    blocking(&app, move |store| store.remove_plays(store.session(&token)?)).await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn remove_some_plays(State(app): State<App>, headers: HeaderMap, Json(body): Json<Removed>) -> Result<StatusCode, ApiError> {
    let token = token(&headers)?;
    blocking(&app, move |store| store.remove_some_plays(store.session(&token)?, &body)).await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn plays(State(app): State<App>, headers: HeaderMap, Query(query): Query<After>) -> Result<Json<PlaysPage>, ApiError> {
    let token = token(&headers)?;
    Ok(Json(blocking(&app, move |store| store.plays(store.session(&token)?, query.after)).await?))
}

async fn rename(State(app): State<App>, headers: HeaderMap, Json(body): Json<Rename>) -> Result<Json<Profile>, ApiError> {
    let token = token(&headers)?;
    Ok(Json(blocking(&app, move |store| store.rename(store.session(&token)?, &body.user)).await?))
}

async fn change_password(State(app): State<App>, headers: HeaderMap, Json(body): Json<NewPassword>) -> Result<StatusCode, ApiError> {
    let token = token(&headers)?;
    let presented = token.clone();
    let id = blocking(&app, move |store| store.session(&presented)).await?;
    // somebody at a device left signed in must not get to guess the password without end
    let tries = format!("password {id}");
    if !app.attempts.allow(&tries) {
        return Err(ApiError::SlowDown);
    }
    let _turn = app.hashing.acquire().await.map_err(|err| StoreError::Internal(err.to_string()))?;
    blocking(&app, move |store| store.change_password(id, &token, &body.current, &body.password)).await?;
    app.attempts.forget(&tries);
    Ok(StatusCode::NO_CONTENT)
}

async fn avatar(State(app): State<App>, headers: HeaderMap) -> Result<Response, ApiError> {
    let token = token(&headers)?;
    let (mime, bytes) = blocking(&app, move |store| store.avatar(store.session(&token)?)).await?.ok_or(ApiError::NoPicture)?;
    Ok(([(CONTENT_TYPE, mime)], bytes).into_response())
}

async fn set_avatar(State(app): State<App>, headers: HeaderMap, body: Bytes) -> Result<Json<Profile>, ApiError> {
    let token = token(&headers)?;
    Ok(Json(blocking(&app, move |store| store.set_avatar(store.session(&token)?, &body)).await?))
}

async fn remove_avatar(State(app): State<App>, headers: HeaderMap) -> Result<Json<Profile>, ApiError> {
    let token = token(&headers)?;
    Ok(Json(blocking(&app, move |store| store.remove_avatar(store.session(&token)?)).await?))
}

async fn logout(State(app): State<App>, headers: HeaderMap) -> Result<StatusCode, ApiError> {
    let token = token(&headers)?;
    blocking(&app, move |store| store.logout(&token)).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(serde::Deserialize)]
struct After {
    #[serde(default)]
    after: i64,
}

async fn records(State(app): State<App>, headers: HeaderMap, Query(query): Query<After>) -> Result<Json<Page>, ApiError> {
    let token = token(&headers)?;
    Ok(Json(blocking(&app, move |store| store.page(store.session(&token)?, query.after)).await?))
}

async fn push(State(app): State<App>, headers: HeaderMap, Json(body): Json<Push>) -> Result<Json<Pushed>, ApiError> {
    let token = token(&headers)?;
    Ok(Json(blocking(&app, move |store| store.push(store.session(&token)?, &body.changes)).await?))
}
