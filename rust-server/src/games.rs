//! Разбор страниц памяти пяти игр в общий `Frame`.
//!
//! Смещения — те же, что в Node-сервере (`server/games.cjs` и
//! `server/games-extra.cjs`). Всё, что игра не пишет, остаётся `None` —
//! браузер покажет прочерк, а не выдуманный ноль.

use crate::telemetry::*;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum GameId {
    Acc,
    Ac,
    Acevo,
    AcRally,
    Ams2,
}

impl GameId {
    pub fn id(self) -> &'static str {
        match self {
            GameId::Acc => "acc",
            GameId::Ac => "ac",
            GameId::Acevo => "acevo",
            GameId::AcRally => "acrally",
            GameId::Ams2 => "ams2",
        }
    }

    pub fn title(self) -> &'static str {
        match self {
            GameId::Acc => "Assetto Corsa Competizione",
            GameId::Ac => "Assetto Corsa",
            GameId::Acevo => "Assetto Corsa Evo",
            GameId::AcRally => "Assetto Corsa Rally",
            GameId::Ams2 => "Automobilista 2",
        }
    }
}

const NO_LAP_I32: i32 = 2_147_483_647;
const ACC_NAME_CHARS: usize = 33;
const KPA_PER_PSI: f32 = 6.894757;

pub fn detect_acc_family(statics: &[u8]) -> GameId {
    let version = utf16_at(statics, 0, 8);
    if version == "1.7" {
        return GameId::Ac;
    }
    if version.is_empty() {
        if let Some(length) = f32_at(statics, 520) {
            if length > 0.0 && length < 200_000.0 {
                return GameId::AcRally;
            }
        }
    }
    GameId::Acc
}

fn ms_from_i32(value: Option<i32>) -> Option<u64> {
    value
        .filter(|v| *v > 0 && *v != NO_LAP_I32 && *v <= 3_600_000)
        .map(|v| v as u64)
}

fn ms_from_secs(value: Option<f32>) -> Option<u64> {
    value
        .filter(|v| *v > 0.0 && *v <= 3600.0)
        .map(|v| (v * 1000.0).round() as u64)
}

fn acc_gear(raw: i32) -> String {
    if raw <= 0 {
        "R".to_string()
    } else if raw == 1 {
        "N".to_string()
    } else {
        (raw - 1).to_string()
    }
}

fn ams2_gear(raw: i32) -> String {
    if raw < 0 {
        "R".to_string()
    } else if raw == 0 {
        "N".to_string()
    } else {
        raw.to_string()
    }
}

fn non_empty(text: String) -> Option<String> {
    (!text.is_empty()).then_some(text)
}

fn max_rpm_auto(physics: &[u8]) -> Option<f32> {
    if let Some(value) = f32_at(physics, 588) {
        if value > 500.0 && value < 30_000.0 {
            return Some(value.round());
        }
    }
    i32_at(physics, 588)
        .filter(|v| *v > 500 && *v < 30_000)
        .map(|v| v as f32)
}

fn parse_rally_clock(text: &str) -> Option<u64> {
    let (minutes, rest) = text.split_once(':')?;
    let (seconds, millis) = rest.split_once('.')?;
    if minutes.is_empty() || seconds.len() != 2 || millis.len() != 3 {
        return None;
    }
    let minutes: u64 = minutes.parse().ok()?;
    let seconds: u64 = seconds.parse().ok()?;
    let millis: u64 = millis.parse().ok()?;
    if minutes > 600 || seconds > 59 || millis > 999 {
        return None;
    }
    Some(minutes * 60_000 + seconds * 1000 + millis)
}

/// ACC, старый AC и AC Rally: страницы `acpmf_*`.
pub fn parse_acc_family(
    kind: GameId,
    physics: &[u8],
    graphics: Option<&[u8]>,
    statics: Option<&[u8]>,
    now_ms: u64,
) -> Frame {
    let mut frame = Frame {
        timestamp_ms: now_ms,
        game: Some(kind.id().to_string()),
        game_title: Some(kind.title().to_string()),
        ..Frame::default()
    };

    frame.car = statics.and_then(|s| non_empty(utf16_at(s, 68, ACC_NAME_CHARS)));
    frame.track = statics.and_then(|s| non_empty(utf16_at(s, 134, ACC_NAME_CHARS)));

    frame.throttle = round(f32_at(physics, 4).unwrap_or(0.0), 3);
    frame.brake = round(f32_at(physics, 8).unwrap_or(0.0), 3);
    frame.fuel_l = round(f32_at(physics, 12).unwrap_or(0.0), 2);
    let raw_gear = i32_at(physics, 16).unwrap_or(1);
    let rpm = i32_at(physics, 20).unwrap_or(0);
    frame.steer_deg = f32_at(physics, 24).map(|v| v.to_degrees());
    frame.speed_kmh = round(f32_at(physics, 28).unwrap_or(0.0), 1);
    frame.gear = acc_gear(raw_gear);
    frame.rpm = rpm as f32;
    frame.tyre_pressure_psi = wheels(physics, 88, |v| round(v, 1));
    frame.tyre_temp_c = wheels(physics, 152, |v| round(v, 1));
    frame.brake_temp_c = wheels(physics, 348, |v| v.round());
    frame.fuel_capacity_l = statics
        .and_then(|s| f32_at(s, 416))
        .filter(|v| *v > 1.0 && *v < 300.0)
        .map(|v| round(v, 1));

    if kind == GameId::AcRally {
        frame.tyre_wear = None;
        frame.max_rpm = max_rpm_auto(physics);
        if let Some(g) = graphics {
            let clock = utf16_at(g, 12, 15);
            frame.lap_current_ms = parse_rally_clock(&clock);
            let stage_length = statics.and_then(|s| f32_at(s, 520)).unwrap_or(0.0);
            let distance = f32_at(g, 156).unwrap_or(0.0);
            if stage_length > 0.0 && distance.is_finite() {
                frame.progress = Some(round(clamp01(distance / stage_length), 4));
            }
        }
    } else {
        frame.max_rpm = statics
            .and_then(|s| i32_at(s, 412))
            .filter(|v| *v > 0)
            .map(|v| v as f32);
        let wear_scale = if kind == GameId::Ac { 100.0 } else { 1.0 };
        let wear = wheels(physics, 120, |remaining| {
            clamp01(1.0 - remaining / wear_scale)
        });
        frame.tyre_wear = opt4_to_array(wear);
        if let Some(g) = graphics {
            frame.laps_completed = i32_at(g, 132)
                .filter(|v| (0..100_000).contains(v))
                .map(|v| v as u32);
            frame.position = i32_at(g, 136)
                .filter(|v| *v > 0)
                .map(|v| v as u32);
            frame.lap_current_ms = ms_from_i32(i32_at(g, 140));
            frame.lap_last_ms = ms_from_i32(i32_at(g, 144));
            frame.lap_best_ms = ms_from_i32(i32_at(g, 148));
            frame.progress = f32_at(g, 248).map(|v| round(clamp01(v), 4));
            if kind == GameId::Acc {
                frame.valid = i32_at(g, 1408).and_then(|v| match v {
                    1 => Some(true),
                    0 => Some(false),
                    _ => None,
                });
                let magnitude = i32_at(g, 1360).unwrap_or(0);
                if magnitude > 0 {
                    let positive = i32_at(g, 1400).unwrap_or(0) != 0;
                    frame.delta_ms = Some(if positive { magnitude } else { -magnitude });
                }
                let gap_ahead = i32_at(g, 1580).filter(|v| *v > 0 && *v < 3_600_000);
                let gap_behind = i32_at(g, 1584).filter(|v| *v > 0 && *v < 3_600_000);
                frame.gap_ahead_ms = gap_ahead.map(|v| v as u64);
                frame.gap_behind_ms = gap_behind.map(|v| v as u64);
            }
        }
    }

    frame.live = frame.fuel_l > 0.0 || frame.rpm > 0.0 || frame.speed_kmh > 0.0;
    frame
}

/// AC Evo: страницы `acevo_pmf_*`.
pub fn parse_acevo(physics: &[u8], graphics: Option<&[u8]>, statics: Option<&[u8]>, now_ms: u64) -> Frame {
    let mut frame = Frame {
        timestamp_ms: now_ms,
        game: Some(GameId::Acevo.id().to_string()),
        game_title: Some(GameId::Acevo.title().to_string()),
        ..Frame::default()
    };

    frame.throttle = round(f32_at(physics, 4).unwrap_or(0.0), 3);
    frame.brake = round(f32_at(physics, 8).unwrap_or(0.0), 3);
    frame.fuel_l = round(f32_at(physics, 12).unwrap_or(0.0), 2);
    frame.gear = acc_gear(i32_at(physics, 16).unwrap_or(1));
    frame.rpm = i32_at(physics, 20).unwrap_or(0) as f32;
    frame.steer_deg = f32_at(physics, 24).map(|v| v.to_degrees());
    frame.speed_kmh = round(f32_at(physics, 28).unwrap_or(0.0), 1);
    frame.max_rpm = i32_at(physics, 588).filter(|v| *v > 0).map(|v| v as f32);
    frame.tyre_pressure_psi = wheels(physics, 88, |v| round(v, 1));
    frame.tyre_temp_c = wheels(physics, 152, |v| round(v, 1));
    frame.brake_temp_c = wheels(physics, 348, |v| v.round());
    frame.tyre_wear = opt4_to_array(wheels(physics, 120, |remaining| clamp01(1.0 - remaining)));
    frame.track = statics.and_then(|s| non_empty(utf8_at(s, 136, 33)));

    let mut status_live = false;
    if let Some(g) = graphics {
        frame.car = non_empty(utf8_at(g, 3086, 33));
        frame.laps_completed = i32_at(g, 2384)
            .filter(|v| (0..100_000).contains(v))
            .map(|v| v as u32);
        frame.position = i32_at(g, 2388).filter(|v| *v > 0).map(|v| v as u32);
        frame.lap_current_ms = ms_from_i32(i32_at(g, 188));
        frame.lap_last_ms = ms_from_i32(i32_at(g, 2396));
        frame.lap_best_ms = ms_from_i32(i32_at(g, 2400));
        frame.progress = f32_at(g, 1244).map(|v| round(clamp01(v), 4));
        frame.valid = u8_at(g, 3121).and_then(|v| match v {
            0 => Some(false),
            1 => Some(true),
            _ => None,
        });
        status_live = matches!(i32_at(g, 4), Some(2) | Some(3));
    }

    let by_values = frame.fuel_l > 0.0 || frame.rpm > 0.0 || frame.speed_kmh > 0.0;
    frame.live = status_live || by_values;
    frame
}

/// Automobilista 2: раздел `$pcars2$` (структура PCars2, версии 8–14).
pub fn parse_ams2(page: &[u8], now_ms: u64) -> Frame {
    let mut frame = Frame {
        timestamp_ms: now_ms,
        game: Some(GameId::Ams2.id().to_string()),
        game_title: Some(GameId::Ams2.title().to_string()),
        ..Frame::default()
    };

    let version = u32_at(page, 0).unwrap_or(0) as i32;
    let game_state = u32_at(page, 8).unwrap_or(0) as i32;
    let viewed = i32_at(page, 20).unwrap_or(-1);
    let participants = i32_at(page, 24).unwrap_or(0);
    if !(8..=14).contains(&version) || participants < 1 || viewed < 0 || viewed >= participants {
        return frame;
    }

    let car = utf8_at(page, 6444, 64);
    let location = utf8_at(page, 6576, 64);
    let variation = utf8_at(page, 6640, 64);
    frame.car = non_empty(car);
    let track = [location.trim(), variation.trim()]
        .into_iter()
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join(" - ");
    frame.track = non_empty(track);

    frame.throttle = round(f32_at(page, 6428).unwrap_or(0.0), 3);
    frame.brake = round(f32_at(page, 6432).unwrap_or(0.0), 3);
    frame.speed_kmh = round(f32_at(page, 6848).unwrap_or(0.0) * 3.6, 1);
    frame.rpm = f32_at(page, 6852).unwrap_or(0.0).round();
    frame.max_rpm = f32_at(page, 6856).filter(|v| *v >= 500.0);
    frame.gear = ams2_gear(i32_at(page, 6876).unwrap_or(0));
    frame.steer_deg = None;

    let capacity = f32_at(page, 6844).unwrap_or(0.0).max(0.0);
    let level = f32_at(page, 6840).unwrap_or(0.0).clamp(0.0, 1.0);
    frame.fuel_l = round(level * capacity, 2);
    frame.fuel_capacity_l = (capacity > 1.0).then_some(round(capacity, 1));
    frame.tyre_temp_c = wheels(page, 7072, |v| round(v, 1));
    frame.tyre_pressure_psi = wheels(page, 7372, |v| round(v / KPA_PER_PSI, 1));
    frame.brake_temp_c = wheels(page, 7184, |v| v.round());
    frame.tyre_wear = opt4_to_array(wheels(page, 7136, clamp01));

    let player = 28 + viewed as usize * 100;
    let active = u8_at(page, player).unwrap_or(0) != 0;
    frame.laps_completed = u32_at(page, player + 88);
    frame.position = u32_at(page, player + 84).filter(|v| *v > 0);
    frame.lap_current_ms = ms_from_secs(f32_at(page, 6724));
    frame.lap_last_ms = ms_from_secs(f32_at(page, 6720));
    frame.lap_best_ms = ms_from_secs(f32_at(page, 6716));
    let track_length = f32_at(page, 6704).unwrap_or(0.0);
    if track_length > 0.0 {
        let distance = f32_at(page, player + 80).unwrap_or(0.0);
        frame.progress = Some(round(clamp01(distance / track_length), 4));
    }
    frame.valid = u8_at(page, 6712).map(|v| v == 0);
    frame.gap_ahead_ms = ms_from_secs(f32_at(page, 6728));
    frame.gap_behind_ms = ms_from_secs(f32_at(page, 6732));

    let state_ok = matches!(game_state, 2 | 3 | 6);
    let by_values = frame.fuel_l > 0.0 || frame.rpm > 0.0 || frame.speed_kmh > 0.0;
    frame.live = state_ok
        && active
        && frame.max_rpm.is_some()
        && by_values;
    frame
}
