//! Запись кругов (этапов) из живого потока и хранилище `laps.json`.

use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::telemetry::{round, Frame};

const MIN_POINTS: usize = 10;
const MAX_POINTS: usize = 3600;
const MAX_LAPS: usize = 80;
const MIN_LAP_MS: u64 = 3000;
const MAX_LAP_MS: u64 = 3_600_000;
const START_COVER: f32 = 0.05;
const END_COVER: f32 = 0.95;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct LapPoint {
    #[serde(rename = "p")]
    pub pos: f32,
    #[serde(rename = "t")]
    pub time_ms: u32,
    #[serde(rename = "v")]
    pub speed_kmh: f32,
    #[serde(rename = "a")]
    pub throttle: f32,
    #[serde(rename = "b")]
    pub brake: f32,
    #[serde(rename = "g")]
    pub gear: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LapRecord {
    pub id: u32,
    pub recorded_at_ms: u64,
    pub game: String,
    pub car: String,
    pub track: String,
    pub lap_ms: Option<u32>,
    pub valid: Option<bool>,
    pub fuel_used_l: Option<f32>,
    pub max_speed_kmh: Option<f32>,
    pub points: Vec<LapPoint>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LapSummary {
    pub id: u32,
    pub recorded_at_ms: u64,
    pub game: String,
    pub car: String,
    pub track: String,
    pub lap_ms: Option<u32>,
    pub valid: Option<bool>,
    pub fuel_used_l: Option<f32>,
    pub max_speed_kmh: Option<f32>,
    pub samples: usize,
}

impl LapRecord {
    pub fn summary(&self) -> LapSummary {
        LapSummary {
            id: self.id,
            recorded_at_ms: self.recorded_at_ms,
            game: self.game.clone(),
            car: self.car.clone(),
            track: self.track.clone(),
            lap_ms: self.lap_ms,
            valid: self.valid,
            fuel_used_l: self.fuel_used_l,
            max_speed_kmh: self.max_speed_kmh,
            samples: self.points.len(),
        }
    }
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Stored {
    next_id: u32,
    laps: Vec<LapRecord>,
}

pub struct LapStore {
    laps: Vec<LapRecord>,
    next_id: u32,
    path: Option<PathBuf>,
}

impl LapStore {
    pub fn load(dir: &Path, persist: bool) -> Self {
        let path = persist.then(|| dir.join("laps.json"));
        let mut store = LapStore {
            laps: Vec::new(),
            next_id: 1,
            path,
        };
        if let Some(file) = &store.path {
            if file.exists() {
                match fs::read(file)
                    .map_err(|error| error.to_string())
                    .and_then(|bytes| {
                        serde_json::from_slice::<Stored>(&bytes).map_err(|error| error.to_string())
                    }) {
                    Ok(stored) => {
                        store.laps = stored.laps;
                        store.next_id = stored.next_id.max(1);
                    }
                    Err(error) => {
                        eprintln!("laps.json не прочитан ({error}) — начинаем с пустого списка");
                    }
                }
            }
        }
        store
    }

    pub fn add(&mut self, mut record: LapRecord) -> LapRecord {
        record.id = self.next_id;
        self.next_id += 1;
        self.laps.push(record.clone());
        if self.laps.len() > MAX_LAPS {
            let extra = self.laps.len() - MAX_LAPS;
            self.laps.drain(0..extra);
        }
        self.save();
        record
    }

    fn save(&self) {
        let Some(path) = &self.path else {
            return;
        };
        if let Some(parent) = path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        let stored = Stored {
            next_id: self.next_id,
            laps: self.laps.clone(),
        };
        let temp = path.with_extension("json.tmp");
        let result = serde_json::to_vec(&stored)
            .map_err(|error| error.to_string())
            .and_then(|bytes| fs::write(&temp, bytes).map_err(|error| error.to_string()))
            .and_then(|_| fs::rename(&temp, path).map_err(|error| error.to_string()));
        if let Err(error) = result {
            eprintln!("не удалось сохранить laps.json: {error}");
        }
    }

    pub fn summaries(&self) -> Vec<LapSummary> {
        self.laps.iter().map(LapRecord::summary).collect()
    }

    pub fn get(&self, id: u32) -> Option<&LapRecord> {
        self.laps.iter().find(|lap| lap.id == id)
    }

    pub fn all(&self) -> &[LapRecord] {
        &self.laps
    }
}

struct ActiveLap {
    game: String,
    car: String,
    track: String,
    recorded_at_ms: u64,
    fuel_start: Option<f32>,
    last_fuel: Option<f32>,
    valid: Option<bool>,
    points: Vec<LapPoint>,
    last_pos: Option<f32>,
    last_time_ms: Option<u32>,
}

pub struct LapRecorder {
    active: Option<ActiveLap>,
    last_count: Option<u32>,
    context: String,
}

impl LapRecorder {
    pub fn new() -> Self {
        LapRecorder {
            active: None,
            last_count: None,
            context: String::new(),
        }
    }

    fn start_active(&mut self, frame: &Frame, now_unix_ms: u64) {
        self.active = Some(ActiveLap {
            game: frame.game.clone().unwrap_or_default(),
            car: frame.car.clone().unwrap_or_default(),
            track: frame.track.clone().unwrap_or_default(),
            recorded_at_ms: now_unix_ms,
            fuel_start: (frame.fuel_l > 0.0).then_some(frame.fuel_l),
            last_fuel: (frame.fuel_l > 0.0).then_some(frame.fuel_l),
            valid: frame.valid,
            points: Vec::new(),
            last_pos: None,
            last_time_ms: None,
        });
    }

    fn push_point(&mut self, frame: &Frame) {
        let Some(active) = self.active.as_mut() else {
            return;
        };
        if active.points.len() >= MAX_POINTS {
            return;
        }
        let Some(pos_raw) = frame.progress else {
            return;
        };
        let pos = round(pos_raw.clamp(0.0, 1.0), 4);
        if let Some(last) = active.last_pos {
            if pos <= last {
                return;
            }
        }
        let Some(time_ms) = frame.lap_current_ms else {
            return;
        };
        let time_ms = time_ms.min(u32::MAX as u64) as u32;
        active.points.push(LapPoint {
            pos,
            time_ms,
            speed_kmh: round(frame.speed_kmh, 1),
            throttle: round(frame.throttle.clamp(0.0, 1.0), 2),
            brake: round(frame.brake.clamp(0.0, 1.0), 2),
            gear: frame.gear.clone(),
        });
        active.last_pos = Some(pos);
        active.last_time_ms = Some(time_ms);
        if frame.valid.is_some() {
            active.valid = frame.valid;
        }
        if frame.fuel_l > 0.0 {
            active.last_fuel = Some(frame.fuel_l);
        }
    }

    fn finish_active(&mut self, provided_lap_ms: Option<u64>, fallback_valid: Option<bool>) -> Option<LapRecord> {
        let active = self.active.take()?;
        if active.points.len() < MIN_POINTS {
            return None;
        }
        let first = active.points.first()?;
        let last = active.points.last()?;
        if first.pos > START_COVER || last.pos < END_COVER {
            return None;
        }
        let lap_ms = provided_lap_ms
            .or(active.last_time_ms.map(|value| value as u64))
            .filter(|value| *value >= MIN_LAP_MS && *value <= MAX_LAP_MS)?;
        let max_speed = active
            .points
            .iter()
            .map(|point| point.speed_kmh)
            .fold(None, |acc: Option<f32>, value| Some(acc.map_or(value, |best| best.max(value))));
        let fuel_used = match (active.fuel_start, active.last_fuel) {
            (Some(start), Some(end)) if start > end && start - end > 0.02 => {
                Some(round(start - end, 2))
            }
            _ => None,
        };

        Some(LapRecord {
            id: 0,
            recorded_at_ms: active.recorded_at_ms,
            game: active.game,
            car: active.car,
            track: active.track,
            lap_ms: Some(lap_ms as u32),
            valid: active.valid.or(fallback_valid),
            fuel_used_l: fuel_used,
            max_speed_kmh: max_speed,
            points: active.points,
        })
    }

    /// Один живой замер. Возвращает готовый круг, если он только что завершён.
    pub fn on_frame(&mut self, frame: &Frame, now_unix_ms: u64) -> Option<LapRecord> {
        let context = match (&frame.game, &frame.car, &frame.track) {
            (Some(game), Some(car), Some(track)) => format!("{game}|{car}|{track}"),
            _ => String::new(),
        };

        if context.is_empty() {
            self.active = None;
            self.last_count = None;
            self.context.clear();
            return None;
        }
        if context != self.context {
            self.active = None;
            self.last_count = None;
            self.context = context;
        }
        if !frame.live {
            return None;
        }

        let mut finished: Option<LapRecord> = None;
        let count = frame.laps_completed;

        match (count, self.last_count) {
            (Some(current), Some(previous)) if current < previous => {
                self.active = None;
            }
            (Some(current), Some(previous)) if current > previous => {
                finished = self.finish_active(frame.lap_last_ms, frame.valid);
                self.start_active(frame, now_unix_ms);
            }
            (Some(_), None) => {
                self.start_active(frame, now_unix_ms);
            }
            (None, _) => {
                let wrapped = self.active.as_ref().and_then(|active| {
                    let (previous, current) = (active.last_pos?, frame.progress?);
                    (previous > 0.8 && current < 0.2).then_some(())
                });
                if wrapped.is_some() {
                    let lap_ms = self
                        .active
                        .as_ref()
                        .and_then(|active| active.last_time_ms)
                        .map(|value| value as u64);
                    finished = self.finish_active(lap_ms, frame.valid);
                    self.start_active(frame, now_unix_ms);
                }
            }
            _ => {}
        }

        if count.is_some() {
            self.last_count = count;
        }
        if self.active.is_none() && count.is_some() {
            self.start_active(frame, now_unix_ms);
        }
        if self.active.is_none() && frame.lap_current_ms.is_some() && frame.progress.is_some() {
            self.start_active(frame, now_unix_ms);
        }
        self.push_point(frame);

        finished
    }
}
