//! Общий формат замера для браузера и записи кругов + безопасное чтение
//! примитивов из буфера страницы памяти.

use serde::{Deserialize, Serialize};

/// Один замер для браузерного пульта. Единицы: км/ч, °C, psi, литры, мс.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Frame {
    pub timestamp_ms: u64,
    pub game: Option<String>,
    pub game_title: Option<String>,
    pub live: bool,
    pub car: Option<String>,
    pub track: Option<String>,
    pub speed_kmh: f32,
    pub rpm: f32,
    pub max_rpm: Option<f32>,
    pub gear: String,
    pub throttle: f32,
    pub brake: f32,
    pub steer_deg: Option<f32>,
    pub fuel_l: f32,
    pub fuel_capacity_l: Option<f32>,
    pub tyre_temp_c: [Option<f32>; 4],
    pub tyre_pressure_psi: [Option<f32>; 4],
    pub tyre_wear: Option<[f32; 4]>,
    pub brake_temp_c: [Option<f32>; 4],
    pub lap_current_ms: Option<u64>,
    pub lap_last_ms: Option<u64>,
    pub lap_best_ms: Option<u64>,
    pub laps_completed: Option<u32>,
    pub position: Option<u32>,
    pub progress: Option<f32>,
    pub valid: Option<bool>,
    pub gap_ahead_ms: Option<u64>,
    pub gap_behind_ms: Option<u64>,
    pub delta_ms: Option<i32>,
}

impl Default for Frame {
    fn default() -> Self {
        Frame {
            timestamp_ms: 0,
            game: None,
            game_title: None,
            live: false,
            car: None,
            track: None,
            speed_kmh: 0.0,
            rpm: 0.0,
            max_rpm: None,
            gear: "—".to_string(),
            throttle: 0.0,
            brake: 0.0,
            steer_deg: None,
            fuel_l: 0.0,
            fuel_capacity_l: None,
            tyre_temp_c: [None; 4],
            tyre_pressure_psi: [None; 4],
            tyre_wear: None,
            brake_temp_c: [None; 4],
            lap_current_ms: None,
            lap_last_ms: None,
            lap_best_ms: None,
            laps_completed: None,
            position: None,
            progress: None,
            valid: None,
            gap_ahead_ms: None,
            gap_behind_ms: None,
            delta_ms: None,
        }
    }
}

impl Frame {
    pub fn offline(timestamp_ms: u64) -> Self {
        Frame {
            timestamp_ms,
            ..Frame::default()
        }
    }

    /// Новый замер с тем же контекстом (игра/машина/трасса), но пустыми данными.
    pub fn idle_like(&self, timestamp_ms: u64) -> Self {
        Frame {
            timestamp_ms,
            game: self.game.clone(),
            game_title: self.game_title.clone(),
            car: self.car.clone(),
            track: self.track.clone(),
            ..Frame::default()
        }
    }
}

pub fn f32_at(buf: &[u8], offset: usize) -> Option<f32> {
    let raw: [u8; 4] = buf.get(offset..offset + 4)?.try_into().ok()?;
    let value = f32::from_le_bytes(raw);
    value.is_finite().then_some(value)
}

pub fn i32_at(buf: &[u8], offset: usize) -> Option<i32> {
    let raw: [u8; 4] = buf.get(offset..offset + 4)?.try_into().ok()?;
    Some(i32::from_le_bytes(raw))
}

pub fn u32_at(buf: &[u8], offset: usize) -> Option<u32> {
    let raw: [u8; 4] = buf.get(offset..offset + 4)?.try_into().ok()?;
    Some(u32::from_le_bytes(raw))
}

pub fn u8_at(buf: &[u8], offset: usize) -> Option<u8> {
    buf.get(offset).copied()
}

pub fn utf8_at(buf: &[u8], offset: usize, max: usize) -> String {
    let Some(slice) = buf.get(offset..offset.saturating_add(max).min(buf.len())) else {
        return String::new();
    };
    let end = slice.iter().position(|&b| b == 0).unwrap_or(slice.len());
    String::from_utf8_lossy(&slice[..end]).trim().to_string()
}

pub fn utf16_at(buf: &[u8], offset: usize, chars: usize) -> String {
    let mut text = String::new();
    for index in 0..chars {
        let start = offset + index * 2;
        let Some(raw) = buf.get(start..start + 2) else {
            break;
        };
        let code = u16::from_le_bytes([raw[0], raw[1]]);
        if code == 0 {
            break;
        }
        if let Some(ch) = char::from_u32(code as u32) {
            text.push(ch);
        }
    }
    text.trim().to_string()
}

pub fn f32x4(buf: &[u8], offset: usize) -> [Option<f32>; 4] {
    std::array::from_fn(|index| f32_at(buf, offset + index * 4))
}

/// Четыре float подряд с преобразованием; нет данных — `None` в колесе.
pub fn wheels<F: Fn(f32) -> f32>(
    buf: &[u8],
    offset: usize,
    map: F,
) -> [Option<f32>; 4] {
    std::array::from_fn(|index| f32_at(buf, offset + index * 4).map(&map))
}

pub fn opt4_to_array(values: [Option<f32>; 4]) -> Option<[f32; 4]> {
    Some([
        values[0]?, values[1]?, values[2]?, values[3]?,
    ])
}

pub fn round(value: f32, digits: i32) -> f32 {
    let power = 10f32.powi(digits);
    (value * power).round() / power
}

pub fn clamp01(value: f32) -> f32 {
    value.clamp(0.0, 1.0)
}
