//! Сравнение двух кругов по дистанции: дельта, скорости, график для браузера.

use serde::Serialize;

use crate::laps::{LapPoint, LapRecord, LapSummary};

const STEPS: usize = 120;
const MIN_OVERLAP: f32 = 0.2;

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ComparePoint {
    pub pos: f32,
    pub delta_ms: Option<f32>,
    pub speed_a: Option<f32>,
    pub speed_b: Option<f32>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Comparison {
    pub a: LapSummary,
    pub b: LapSummary,
    /// B минус A по времени круга, мс: плюс — быстрее A.
    pub delta_final_ms: Option<i64>,
    pub min_delta_ms: Option<f32>,
    pub max_delta_ms: Option<f32>,
    pub faster: Option<String>,
    pub points: Vec<ComparePoint>,
}

#[derive(Clone, Copy)]
struct Trace {
    pos: f32,
    time: f32,
    speed: f32,
}

/// Точки в порядке роста дистанции; дубли и откаты назад отбрасываются.
fn trace_of(points: &[LapPoint]) -> Vec<Trace> {
    let mut trace: Vec<Trace> = Vec::with_capacity(points.len());
    for point in points {
        if !point.pos.is_finite() || !(0.0..=1.0).contains(&point.pos) {
            continue;
        }
        if let Some(last) = trace.last() {
            if point.pos <= last.pos {
                continue;
            }
        }
        trace.push(Trace {
            pos: point.pos,
            time: point.time_ms as f32,
            speed: point.speed_kmh,
        });
    }
    trace
}

fn interp(trace: &[Trace], pos: f32) -> Option<(f32, f32)> {
    let first = trace.first()?;
    let last = trace.last()?;
    if pos < first.pos || pos > last.pos {
        return None;
    }
    if trace.len() == 1 {
        return Some((first.time, first.speed));
    }

    let mut low = 0usize;
    let mut high = trace.len() - 1;
    while high - low > 1 {
        let middle = (low + high) / 2;
        if trace[middle].pos <= pos {
            low = middle;
        } else {
            high = middle;
        }
    }
    let left = trace[low];
    let right = trace[high];
    if right.pos <= left.pos {
        return Some((left.time, left.speed));
    }
    let share = (pos - left.pos) / (right.pos - left.pos);
    Some((
        left.time + (right.time - left.time) * share,
        left.speed + (right.speed - left.speed) * share,
    ))
}

pub fn compare(a: &LapRecord, b: &LapRecord) -> Result<Comparison, String> {
    let trace_a = trace_of(&a.points);
    let trace_b = trace_of(&b.points);
    let first_a = trace_a.first().ok_or("у круга A нет точек")?;
    let last_a = trace_a.last().ok_or("у круга A нет точек")?;
    let first_b = trace_b.first().ok_or("у круга B нет точек")?;
    let last_b = trace_b.last().ok_or("у круга B нет точек")?;

    let start = first_a.pos.max(first_b.pos);
    let end = last_a.pos.min(last_b.pos);
    if end - start < MIN_OVERLAP {
        return Err("круги не перекрываются по дистанции".to_string());
    }

    let mut points = Vec::with_capacity(STEPS + 1);
    for step in 0..=STEPS {
        let pos = start + (end - start) * (step as f32 / STEPS as f32);
        let at_a = interp(&trace_a, pos);
        let at_b = interp(&trace_b, pos);
        let delta = match (at_a, at_b) {
            (Some((time_a, _)), Some((time_b, _))) => Some(time_b - time_a),
            _ => None,
        };
        points.push(ComparePoint {
            pos: (pos * 10_000.0).round() / 10_000.0,
            delta_ms: delta.map(|value| value.round()),
            speed_a: at_a.map(|(_, speed)| (speed * 10.0).round() / 10.0),
            speed_b: at_b.map(|(_, speed)| (speed * 10.0).round() / 10.0),
        });
    }

    let deltas: Vec<f32> = points.iter().filter_map(|point| point.delta_ms).collect();
    let min_delta_ms = deltas.iter().copied().reduce(f32::min);
    let max_delta_ms = deltas.iter().copied().reduce(f32::max);
    let delta_final_ms = match (a.lap_ms, b.lap_ms) {
        (Some(lap_a), Some(lap_b)) => Some(lap_b as i64 - lap_a as i64),
        _ => points.last().and_then(|point| point.delta_ms).map(|value| value.round() as i64),
    };
    let faster = delta_final_ms.map(|delta| {
        if delta < 0 {
            "B".to_string()
        } else if delta > 0 {
            "A".to_string()
        } else {
            "=".to_string()
        }
    });

    Ok(Comparison {
        a: a.summary(),
        b: b.summary(),
        delta_final_ms,
        min_delta_ms,
        max_delta_ms,
        faster,
        points,
    })
}
