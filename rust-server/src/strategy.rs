//! Пит-волл: расчёт топлива по медиане чистых кругов.
//!
//! Формула та же, что в приложении (`src/fuel.ts`): медиана чистых кругов,
//! выбросы >15 % отбрасываются, минимум 3 круга; резерв — целые круги.

use serde::{Deserialize, Serialize};

use crate::laps::LapRecord;
use crate::telemetry::round;

const MIN_CLEAN_LAPS: usize = 3;
const MAX_LAPS_FOR_MEDIAN: usize = 10;
const OUTLIER_SHARE: f32 = 0.15;

#[derive(Clone, Debug, Default, Deserialize)]
pub struct PlanInput {
    pub laps_left: Option<i64>,
    pub minutes_left: Option<f32>,
    pub reserve_laps: Option<f32>,
    pub fuel_now_l: Option<f32>,
    pub capacity_l: Option<f32>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FuelPlan {
    pub fuel_per_lap_l: Option<f32>,
    pub typical_lap_ms: Option<u32>,
    pub best_lap_ms: Option<u32>,
    pub clean_laps: usize,
    pub laps_remaining: Option<f32>,
    pub reserve_laps: f32,
    pub fuel_needed_l: Option<f32>,
    pub fuel_to_add_l: Option<f32>,
    pub fuel_now_l: Option<f32>,
    pub capacity_l: Option<f32>,
    pub tank_shortfall_l: Option<f32>,
    pub laps_on_board: Option<f32>,
    pub fuel_at_finish_l: Option<f32>,
    pub note: Option<String>,
}

fn median(values: &[f32]) -> Option<f32> {
    if values.is_empty() {
        return None;
    }
    let mut sorted = values.to_vec();
    sorted.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    let middle = sorted.len() / 2;
    let value = if sorted.len() % 2 == 1 {
        sorted[middle]
    } else {
        (sorted[middle - 1] + sorted[middle]) / 2.0
    };
    Some(value)
}

fn median_without_outliers(values: &[f32]) -> Option<f32> {
    let base = median(values)?;
    if base <= 0.0 {
        return None;
    }
    let kept: Vec<f32> = values
        .iter()
        .copied()
        .filter(|value| (value - base).abs() <= base * OUTLIER_SHARE)
        .collect();
    if kept.is_empty() {
        Some(base)
    } else {
        median(&kept)
    }
}

fn ceil_tenths(value: f32) -> f32 {
    ((value * 10.0) - 1e-4).ceil() / 10.0
}

/// Считает план для текущей машины/трассы. `context` — (игра, машина, трасса)
/// из живого замера; если `None`, берутся все круги.
pub fn build_plan(
    laps: &[LapRecord],
    context: Option<(&str, &str, &str)>,
    input: &PlanInput,
) -> FuelPlan {
    let reserve = input.reserve_laps.unwrap_or(1.0).clamp(0.0, 10.0);
    let candidates: Vec<&LapRecord> = match context {
        Some((game, car, track)) => laps
            .iter()
            .filter(|lap| lap.game == game && lap.car == car && lap.track == track)
            .collect(),
        None => laps.iter().collect(),
    };

    let clean: Vec<&LapRecord> = candidates
        .iter()
        .copied()
        .filter(|lap| {
            lap.valid != Some(false)
                && lap.lap_ms.is_some_and(|ms| ms > 0)
                && lap.fuel_used_l.is_some_and(|fuel| fuel > 0.0)
        })
        .collect();

    let mut plan = FuelPlan {
        fuel_per_lap_l: None,
        typical_lap_ms: None,
        best_lap_ms: None,
        clean_laps: clean.len(),
        laps_remaining: None,
        reserve_laps: reserve,
        fuel_needed_l: None,
        fuel_to_add_l: None,
        fuel_now_l: None,
        capacity_l: input.capacity_l.filter(|value| *value > 0.0),
        tank_shortfall_l: None,
        laps_on_board: None,
        fuel_at_finish_l: None,
        note: None,
    };

    if clean.is_empty() {
        plan.note = Some("чистых кругов ещё нет — проедь круг, и появится расчёт".to_string());
        return plan;
    }

    let recent: Vec<&LapRecord> = clean
        .iter()
        .rev()
        .take(MAX_LAPS_FOR_MEDIAN)
        .rev()
        .copied()
        .collect();
    let lap_times: Vec<f32> = recent.iter().filter_map(|lap| lap.lap_ms.map(|ms| ms as f32)).collect();
    plan.typical_lap_ms = median(&lap_times).map(|value| value.round() as u32);
    plan.best_lap_ms = lap_times
        .iter()
        .copied()
        .reduce(f32::min)
        .map(|value| value.round() as u32);

    if clean.len() < MIN_CLEAN_LAPS {
        plan.note = Some(format!(
            "нужно минимум {MIN_CLEAN_LAPS} чистых круга (есть {})",
            clean.len()
        ));
        return plan;
    }

    let fuel_values: Vec<f32> = recent.iter().filter_map(|lap| lap.fuel_used_l).collect();
    let Some(fuel_per_lap) = median_without_outliers(&fuel_values) else {
        plan.note = Some("расход топлива по кругам не посчитан".to_string());
        return plan;
    };
    plan.fuel_per_lap_l = Some(round(fuel_per_lap, 2));

    let laps_remaining = if let Some(laps) = input.laps_left.filter(|value| *value > 0) {
        Some(laps as f32)
    } else if let Some(minutes) = input.minutes_left.filter(|value| *value > 0.0) {
        plan.typical_lap_ms.map(|lap_ms| {
            (minutes * 60_000.0 / lap_ms as f32).ceil() + 1.0
        })
    } else {
        None
    };

    let Some(laps_remaining) = laps_remaining else {
        plan.fuel_per_lap_l = Some(round(fuel_per_lap, 2));
        plan.note = Some("укажи, сколько осталось кругов или минут".to_string());
        return plan;
    };
    plan.laps_remaining = Some(laps_remaining);

    let fuel_needed = ceil_tenths((laps_remaining + reserve) * fuel_per_lap);
    plan.fuel_needed_l = Some(round(fuel_needed, 1));

    if let Some(capacity) = plan.capacity_l {
        let shortfall = fuel_needed - capacity;
        plan.tank_shortfall_l = (shortfall > 0.0).then_some(round(shortfall, 1));
        if shortfall > 0.05 {
            plan.note = Some(format!(
                "бака не хватит: нужно ещё {} л сверх бака — понадобится пит-стоп",
                round(shortfall, 1)
            ));
        }
    }

    let fuel_now = input.fuel_now_l.filter(|value| *value >= 0.0);

    if let Some(fuel_now) = fuel_now {
        let mut to_add = ceil_tenths((fuel_needed - fuel_now).max(0.0));
        if let Some(capacity) = plan.capacity_l {
            to_add = to_add.min((capacity - fuel_now).max(0.0));
        }
        plan.fuel_to_add_l = Some(round(to_add.max(0.0), 1));
        plan.fuel_now_l = Some(round(fuel_now, 1));
        plan.laps_on_board = (fuel_now / fuel_per_lap > 0.0)
            .then(|| round(fuel_now / fuel_per_lap, 1));
        plan.fuel_at_finish_l = Some(round(fuel_now - laps_remaining * fuel_per_lap, 1));
    } else {
        let message = "живое топливо неизвестно — укажи остаток в баке вручную".to_string();
        plan.note = Some(match plan.note.take() {
            Some(previous) => format!("{previous}; {message}"),
            None => message,
        });
    }

    plan
}
