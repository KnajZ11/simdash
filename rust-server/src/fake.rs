//! Синтетический заезд для демо-режима и проверки без игры.

use std::f32::consts::TAU;

use crate::telemetry::Frame;

const LAP_MS: [f32; 4] = [12_000.0, 12_300.0, 11_700.0, 12_100.0];
const AMP_MS: [f32; 4] = [0.0, 180.0, -140.0, 90.0];
const FUEL_CAPACITY: f32 = 60.0;
const FUEL_PER_LAP: f32 = 2.6;
const STINT_LAPS: u32 = 15;
const DEMO_GEARS: [f32; 6] = [0.0, 95.0, 140.0, 180.0, 215.0, 250.0];

fn speed_at(pos: f32, lap: usize) -> f32 {
    let phase = pos * TAU + (lap % 4) as f32 * 0.35;
    let base = 172.0 + 72.0 * phase.sin().abs();
    let scale = 1.0 + (lap % 3) as f32 * 0.008;
    base * scale
}

fn gear_for(speed: f32) -> String {
    let mut gear = 1;
    for (index, threshold) in DEMO_GEARS.iter().enumerate().skip(1) {
        if speed >= *threshold {
            gear = index;
        }
    }
    gear.to_string()
}

/// Замер демо-заезда. `elapsed_ms` — время с запуска сервера.
pub fn frame(now_unix_ms: u64, elapsed_ms: u128) -> Frame {
    let mut rest = elapsed_ms as f64;
    let mut lap = 0usize;
    let len = loop {
        let current = LAP_MS[lap % LAP_MS.len()] as f64;
        if rest < current {
            break current;
        }
        rest -= current;
        lap += 1;
    };

    let pos = (rest / len).clamp(0.0, 1.0) as f32;
    let amp = AMP_MS[lap % AMP_MS.len()];
    let current_ms = pos * len as f32 + amp * (pos * TAU).sin();
    let speed = speed_at(pos, lap);
    let ahead = speed_at((pos + 0.01).min(1.0), lap);
    let delta_speed = ahead - speed;
    let throttle = if delta_speed >= -0.2 {
        (0.62 + delta_speed * 0.25).clamp(0.35, 1.0)
    } else {
        0.08
    };
    let brake = if delta_speed < -0.2 {
        (-delta_speed * 0.3).clamp(0.2, 0.9)
    } else {
        0.0
    };

    let phase = pos * TAU;
    let max_rpm = 8500.0_f32;
    let rpm = (3300.0 + (speed - 120.0) * 30.0 + (phase * 2.0).sin() * 250.0)
        .clamp(2500.0, max_rpm - 150.0);
    let gear = gear_for(speed);

    let completed = lap as u32;
    let within_stint = (completed % STINT_LAPS) as f32 + pos;
    let fuel = (FUEL_CAPACITY - (FUEL_CAPACITY - STINT_LAPS as f32 * FUEL_PER_LAP - 3.0)
        - within_stint * FUEL_PER_LAP)
        .clamp(0.5, FUEL_CAPACITY);

    let lap_last_ms = (lap > 0).then(|| LAP_MS[(lap - 1) % LAP_MS.len()] as u64);
    let lap_best_ms = (lap > 0).then(|| {
        LAP_MS[..lap.min(LAP_MS.len())]
            .iter()
            .fold(f32::INFINITY, |acc, value| acc.min(*value)) as u64
    });
    let valid = lap % 5 != 3;

    Frame {
        timestamp_ms: now_unix_ms,
        game: Some("fake".to_string()),
        game_title: Some("Демо-режим".to_string()),
        live: true,
        car: Some("BMW M4 GT3 (демо)".to_string()),
        track: Some("Spa-Francorchamps (демо)".to_string()),
        speed_kmh: speed,
        rpm,
        max_rpm: Some(max_rpm),
        gear,
        throttle,
        brake,
        steer_deg: Some((phase * 2.0).sin() * 38.0),
        fuel_l: fuel,
        fuel_capacity_l: Some(FUEL_CAPACITY),
        tyre_temp_c: [
            Some(82.0 + (phase).sin() * 3.0),
            Some(83.0 + (phase + 0.4).sin() * 3.0),
            Some(78.0 + (phase + 0.8).sin() * 2.5),
            Some(79.0 + (phase + 1.2).sin() * 2.5),
        ],
        tyre_pressure_psi: [
            Some(25.5 + (phase).sin() * 0.3),
            Some(25.7 + (phase + 0.4).sin() * 0.3),
            Some(25.1 + (phase + 0.8).sin() * 0.2),
            Some(25.3 + (phase + 1.2).sin() * 0.2),
        ],
        tyre_wear: Some([
            (0.10 + completed as f32 * 0.006).clamp(0.0, 1.0),
            (0.09 + completed as f32 * 0.006).clamp(0.0, 1.0),
            (0.06 + completed as f32 * 0.005).clamp(0.0, 1.0),
            (0.06 + completed as f32 * 0.005).clamp(0.0, 1.0),
        ]),
        brake_temp_c: [
            Some(390.0 + (phase).sin() * 110.0),
            Some(400.0 + (phase + 0.4).sin() * 110.0),
            Some(300.0 + (phase + 0.8).sin() * 70.0),
            Some(310.0 + (phase + 1.2).sin() * 70.0),
        ],
        lap_current_ms: Some(current_ms.max(0.0).round() as u64),
        lap_last_ms,
        lap_best_ms,
        laps_completed: Some(completed),
        position: Some(4),
        progress: Some((pos * 10_000.0).round() / 10_000.0),
        valid: Some(valid),
        gap_ahead_ms: Some(1_250),
        gap_behind_ms: Some(860),
        delta_ms: None,
    }
}
