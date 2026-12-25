//! SIMDASH Web — Rust-сервер для ПК: читает телеметрию из памяти игры,
//! пишет круги и отдаёт браузерный пульт (live, анализ кругов, пит-волл).

use std::net::UdpSocket;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use simdash_web::fake;
use simdash_web::laps::LapRecorder;
use simdash_web::sampler::Sampler;
use simdash_web::web::{self, AppState};

struct Options {
    port: u16,
    host: String,
    fake: bool,
    data_dir: PathBuf,
}

fn parse_options() -> Options {
    let mut options = Options {
        port: 8090,
        host: "0.0.0.0".to_string(),
        fake: false,
        data_dir: PathBuf::from("data"),
    };
    let args: Vec<String> = std::env::args().skip(1).collect();
    let mut index = 0;
    while index < args.len() {
        match args[index].as_str() {
            "--fake" => options.fake = true,
            "--port" => {
                index += 1;
                if let Some(value) = args.get(index).and_then(|v| v.parse().ok()) {
                    options.port = value;
                }
            }
            "--host" => {
                index += 1;
                if let Some(value) = args.get(index) {
                    options.host = value.clone();
                }
            }
            "--data-dir" => {
                index += 1;
                if let Some(value) = args.get(index) {
                    options.data_dir = PathBuf::from(value);
                }
            }
            _ => {}
        }
        index += 1;
    }
    options
}

fn unix_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|value| value.as_millis() as u64)
        .unwrap_or(0)
}

fn lan_ip() -> Option<String> {
    let socket = UdpSocket::bind("0.0.0.0:0").ok()?;
    socket.connect("8.8.8.8:80").ok()?;
    let ip = socket.local_addr().ok()?.ip();
    (!ip.is_loopback()).then(|| ip.to_string())
}

async fn monitor(state: Arc<AppState>) {
    let started = std::time::Instant::now();
    let mut sampler = Sampler::new();
    let mut recorder = LapRecorder::new();
    let mut ticker = tokio::time::interval(Duration::from_millis(100));
    ticker.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
    let mut last_idle_log = 0u64;
    let mut last_context = String::new();

    loop {
        ticker.tick().await;
        let now_unix = unix_ms();
        let frame = if state.fake {
            fake::frame(now_unix, started.elapsed().as_millis())
        } else {
            sampler.poll(now_unix)
        };

        if let Some(record) = recorder.on_frame(&frame, now_unix) {
            let summary = {
                let mut store = state.store.lock().await;
                store.add(record).summary()
            };
            let lap_ms = summary.lap_ms.unwrap_or(0);
            eprintln!(
                "круг #{}: {:.3} с ({})",
                summary.id,
                lap_ms as f64 / 1000.0,
                summary.track
            );
            state
                .broadcast_json(&serde_json::json!({ "type": "lap", "lap": summary }))
                .await;
        }

        if frame.live {
            last_idle_log = now_unix;
            let context = format!(
                "{}|{}|{}",
                frame.game.as_deref().unwrap_or(""),
                frame.car.as_deref().unwrap_or(""),
                frame.track.as_deref().unwrap_or(""),
            );
            if context != last_context {
                last_context = context;
                eprintln!(
                    "игра: {} / {} / {}",
                    frame.game_title.as_deref().unwrap_or("?"),
                    frame.car.as_deref().unwrap_or("?"),
                    frame.track.as_deref().unwrap_or("?")
                );
            }
        } else if last_idle_log != 0 && now_unix.saturating_sub(last_idle_log) > 10_000 {
            last_idle_log = 0;
            last_context.clear();
        }

        *state.latest.write().await = frame.clone();
        state
            .broadcast_json(&serde_json::json!({ "type": "live", "frame": frame }))
            .await;
    }
}

#[tokio::main]
async fn main() {
    let options = parse_options();
    let state = AppState::new(&options.data_dir, !options.fake, options.fake);

    let monitor_state = Arc::clone(&state);
    tokio::spawn(async move { monitor(monitor_state).await });

    let app = web::router(Arc::clone(&state));
    let address = format!("{}:{}", options.host, options.port);
    let listener = match tokio::net::TcpListener::bind(&address).await {
        Ok(listener) => listener,
        Err(error) => {
            eprintln!("порт {} не открылся: {error}", options.port);
            eprintln!("закрой другую копию SIMDASH Web или укажи другой --port");
            std::process::exit(1);
        }
    };

    println!("SIMDASH Web — Rust-сервер телеметрии");
    println!("  на этом ПК:   http://127.0.0.1:{}/", options.port);
    if options.host == "0.0.0.0" {
        if let Some(ip) = lan_ip() {
            println!("  с телефона:   http://{ip}:{}/", options.port);
        }
        println!("  телефон и ПК — в одной сети; при запросе брандмауэра разрешите доступ");
    }
    if options.fake {
        println!("  режим: демо-заезд (--fake), круги не сохраняются");
    } else {
        println!("  круги: {}/laps.json", options.data_dir.display());
        println!("  игра: ACC, AC, AC Evo, AC Rally или AMS2 (запустите и зайдите в сессию)");
    }

    if let Err(error) = axum::serve(listener, app)
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
        })
        .await
    {
        eprintln!("сервер остановлен с ошибкой: {error}");
    }
}
