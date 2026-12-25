//! HTTP, WebSocket и встроенный браузерный интерфейс.

use std::collections::HashMap;
use std::path::Path;
use std::sync::Arc;

use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::extract::{Path as AxumPath, Query, State};
use axum::http::{header, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::get;
use axum::{Json, Router};
use serde_json::{json, Value};
use tokio::sync::{broadcast, Mutex, RwLock};

use crate::analysis;
use crate::laps::{LapStore, LapSummary};
use crate::strategy::{self, PlanInput};
use crate::telemetry::Frame;

const INDEX_HTML: &str = include_str!("../web/index.html");
const STYLE_CSS: &str = include_str!("../web/style.css");
const JS_MAIN: &str = include_str!("../web/js/main.js");
const JS_LIVE: &str = include_str!("../web/js/live.js");
const JS_LAPS: &str = include_str!("../web/js/laps.js");
const JS_PIT: &str = include_str!("../web/js/pit.js");
const JS_CHARTS: &str = include_str!("../web/js/charts.js");
const JS_FMT: &str = include_str!("../web/js/fmt.js");
const JS_STORE: &str = include_str!("../web/js/store.js");

pub struct AppState {
    pub latest: RwLock<Frame>,
    pub store: Mutex<LapStore>,
    pub tx: broadcast::Sender<String>,
    pub fake: bool,
}

impl AppState {
    pub fn new(data_dir: &Path, persist: bool, fake: bool) -> Arc<Self> {
        let (tx, _) = broadcast::channel(128);
        Arc::new(AppState {
            latest: RwLock::new(Frame::default()),
            store: Mutex::new(LapStore::load(data_dir, persist)),
            tx,
            fake,
        })
    }

    pub async fn broadcast_json(&self, value: &Value) {
        let _ = self.tx.send(value.to_string());
    }
}

pub fn router(state: Arc<AppState>) -> Router {
    Router::new()
        .route("/", get(index))
        .route("/style.css", get(css))
        .route("/js/main.js", get(js_main))
        .route("/js/live.js", get(js_live))
        .route("/js/laps.js", get(js_laps))
        .route("/js/pit.js", get(js_pit))
        .route("/js/charts.js", get(js_charts))
        .route("/js/fmt.js", get(js_fmt))
        .route("/js/store.js", get(js_store))
        .route("/favicon.ico", get(favicon))
        .route("/ws", get(ws_handler))
        .route("/api/live", get(api_live))
        .route("/api/laps", get(api_laps))
        .route("/api/laps/{id}", get(api_lap))
        .route("/api/compare", get(api_compare))
        .route("/api/pitwall", get(api_pitwall))
        .with_state(state)
}

fn asset(body: &'static str, content_type: &'static str) -> Response {
    (
        [
            (header::CONTENT_TYPE, content_type),
            (header::CACHE_CONTROL, "no-cache"),
        ],
        body,
    )
        .into_response()
}

async fn index() -> Response {
    asset(INDEX_HTML, "text/html; charset=utf-8")
}
async fn css() -> Response {
    asset(STYLE_CSS, "text/css; charset=utf-8")
}
async fn js_main() -> Response {
    asset(JS_MAIN, "text/javascript; charset=utf-8")
}
async fn js_live() -> Response {
    asset(JS_LIVE, "text/javascript; charset=utf-8")
}
async fn js_laps() -> Response {
    asset(JS_LAPS, "text/javascript; charset=utf-8")
}
async fn js_pit() -> Response {
    asset(JS_PIT, "text/javascript; charset=utf-8")
}
async fn js_charts() -> Response {
    asset(JS_CHARTS, "text/javascript; charset=utf-8")
}
async fn js_fmt() -> Response {
    asset(JS_FMT, "text/javascript; charset=utf-8")
}
async fn js_store() -> Response {
    asset(JS_STORE, "text/javascript; charset=utf-8")
}
async fn favicon() -> StatusCode {
    StatusCode::NO_CONTENT
}

fn error_response(status: StatusCode, message: &str) -> Response {
    (status, Json(json!({ "error": message }))).into_response()
}

async fn api_live(State(state): State<Arc<AppState>>) -> Json<Frame> {
    let frame = state.latest.read().await.clone();
    Json(frame)
}

async fn api_laps(State(state): State<Arc<AppState>>) -> Json<Value> {
    let store = state.store.lock().await;
    let laps: Vec<LapSummary> = store.summaries();
    Json(json!({ "laps": laps }))
}

async fn api_lap(
    State(state): State<Arc<AppState>>,
    AxumPath(id): AxumPath<u32>,
) -> Response {
    let store = state.store.lock().await;
    match store.get(id) {
        Some(lap) => Json(lap.clone()).into_response(),
        None => error_response(StatusCode::NOT_FOUND, "круг не найден"),
    }
}

fn parse_u32(params: &HashMap<String, String>, key: &str) -> Option<u32> {
    params.get(key)?.trim().parse().ok()
}

async fn api_compare(
    State(state): State<Arc<AppState>>,
    Query(params): Query<HashMap<String, String>>,
) -> Response {
    let (Some(id_a), Some(id_b)) = (parse_u32(&params, "a"), parse_u32(&params, "b")) else {
        return error_response(StatusCode::BAD_REQUEST, "нужны параметры a и b");
    };

    let store = state.store.lock().await;
    let (Some(lap_a), Some(lap_b)) = (store.get(id_a), store.get(id_b)) else {
        return error_response(StatusCode::NOT_FOUND, "один из кругов не найден");
    };

    match analysis::compare(lap_a, lap_b) {
        Ok(result) => Json(result).into_response(),
        Err(message) => error_response(StatusCode::BAD_REQUEST, &message),
    }
}

fn parse_f32(params: &HashMap<String, String>, key: &str) -> Option<f32> {
    params
        .get(key)?
        .trim()
        .replace(',', ".")
        .parse::<f32>()
        .ok()
        .filter(|value| value.is_finite())
}

async fn api_pitwall(
    State(state): State<Arc<AppState>>,
    Query(params): Query<HashMap<String, String>>,
) -> Json<Value> {
    let frame = state.latest.read().await.clone();
    let live_fuel = (frame.live && frame.fuel_l > 0.0).then_some(frame.fuel_l);
    let input = PlanInput {
        laps_left: parse_u32(&params, "laps_left").map(|value| value as i64),
        minutes_left: parse_f32(&params, "minutes_left").filter(|value| *value > 0.0),
        reserve_laps: parse_f32(&params, "reserve").filter(|value| (0.0..=10.0).contains(value)),
        fuel_now_l: parse_f32(&params, "fuel_now")
            .filter(|value| *value >= 0.0)
            .or(live_fuel),
        capacity_l: parse_f32(&params, "capacity")
            .filter(|value| *value > 0.0)
            .or(frame.fuel_capacity_l),
    };

    let store = state.store.lock().await;
    let context = match (&frame.game, &frame.car, &frame.track) {
        (Some(game), Some(car), Some(track)) => Some((game.as_str(), car.as_str(), track.as_str())),
        _ => None,
    };
    let plan = strategy::build_plan(store.all(), context, &input);
    Json(json!({ "plan": plan, "live": { "fuelL": live_fuel, "capacityL": frame.fuel_capacity_l } }))
}

async fn ws_handler(ws: WebSocketUpgrade, State(state): State<Arc<AppState>>) -> impl IntoResponse {
    ws.on_upgrade(move |socket| handle_socket(socket, state))
}

async fn handle_socket(mut socket: WebSocket, state: Arc<AppState>) {
    let mut rx = state.tx.subscribe();
    let latest = state.latest.read().await.clone();
    let hello = json!({ "type": "live", "frame": latest }).to_string();
    if socket.send(Message::Text(hello.into())).await.is_err() {
        return;
    }

    loop {
        tokio::select! {
            received = rx.recv() => {
                match received {
                    Ok(text) => {
                        if socket.send(Message::Text(text.into())).await.is_err() {
                            break;
                        }
                    }
                    Err(broadcast::error::RecvError::Lagged(_)) => continue,
                    Err(broadcast::error::RecvError::Closed) => break,
                }
            }
            incoming = socket.recv() => {
                match incoming {
                    Some(Ok(Message::Close(_))) | None => break,
                    Some(Ok(Message::Ping(payload))) => {
                        let _ = socket.send(Message::Pong(payload)).await;
                    }
                    Some(Err(_)) => break,
                    _ => {}
                }
            }
        }
    }
}
