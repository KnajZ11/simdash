use simdash_web::analysis::compare;
use simdash_web::laps::{LapPoint, LapRecord, LapRecorder, LapStore};
use simdash_web::strategy::{build_plan, PlanInput};
use simdash_web::telemetry::Frame;

fn lap_frames(
    completed: u32,
    lap_ms: u64,
    valid: bool,
    fuel_start: f32,
    fuel_step: f32,
    last_lap_ms: Option<u64>,
    points: usize,
) -> Vec<Frame> {
    (0..=points)
        .map(|index| {
            let pos = index as f32 / points as f32;
            let time = (pos as f64 * lap_ms as f64).round() as u64;
            let fuel = fuel_start - pos * fuel_step;
            let speed = 170.0 + 60.0 * (pos * std::f32::consts::PI).sin();
            Frame {
                timestamp_ms: 1_000 + completed as u64 * 100_000 + time,
                game: Some("acc".to_string()),
                game_title: Some("Assetto Corsa Competizione".to_string()),
                live: true,
                car: Some("bmw_m4_gt3".to_string()),
                track: Some("imola".to_string()),
                speed_kmh: speed,
                rpm: 6200.0,
                max_rpm: Some(7000.0),
                gear: "4".to_string(),
                throttle: 0.85,
                brake: if index % 7 == 0 { 0.4 } else { 0.0 },
                steer_deg: Some(12.0),
                fuel_l: fuel,
                fuel_capacity_l: Some(120.0),
                lap_current_ms: Some(time),
                lap_last_ms: if index == 0 { last_lap_ms } else { None },
                laps_completed: Some(completed),
                progress: Some(pos),
                valid: Some(valid),
                ..Frame::default()
            }
        })
        .collect()
}

fn recorded_laps() -> (LapStore, Vec<LapRecord>) {
    let mut recorder = LapRecorder::new();
    let mut store = LapStore::load(std::path::Path::new("unused"), false);
    let mut finished = Vec::new();

    let plan = [
        (0u32, 90_000u64, true, 50.0f32, 2.5f32),
        (1, 90_200, true, 47.5, 2.6),
        (2, 89_800, true, 44.9, 2.4),
        (3, 90_100, false, 42.5, 2.7),
    ];
    for (index, (completed, lap_ms, valid, fuel_start, fuel_step)) in plan.iter().enumerate() {
        let frames = lap_frames(
            *completed,
            *lap_ms,
            *valid,
            *fuel_start,
            *fuel_step,
            (index > 0).then(|| plan[index - 1].1),
            59,
        );
        for frame in frames {
            if let Some(record) = recorder.on_frame(&frame, 10_000 + index as u64 * 1000) {
                finished.push(store.add(record));
            }
        }
    }
    (store, finished)
}

#[test]
fn recorder_saves_complete_laps_and_ignores_partial_start() {
    let (store, finished) = recorded_laps();
    assert_eq!(finished.len(), 3);
    assert_eq!(store.summaries().len(), 3);
    assert_eq!(finished[0].id, 1);
    assert_eq!(finished[0].lap_ms, Some(90_000));
    assert_eq!(finished[1].lap_ms, Some(90_200));
    assert_eq!(finished[2].lap_ms, Some(89_800));
    assert_eq!(finished[0].valid, Some(true));
    assert!(finished[0].points.len() >= 59);
    assert_eq!(finished[0].fuel_used_l, Some(2.5));
    assert_eq!(finished[1].fuel_used_l, Some(2.6));
    assert_eq!(finished[2].fuel_used_l, Some(2.4));
    assert!(finished[0].max_speed_kmh.unwrap() > 220.0);

    // Круг, начатый с середины (сервер запустили посреди круга), не сохраняется.
    let mut recorder = LapRecorder::new();
    let partial = lap_frames(5, 90_000, true, 40.0, 2.5, None, 59);
    let mut saved = 0;
    for frame in partial.iter().skip(30) {
        if recorder.on_frame(frame, 1).is_some() {
            saved += 1;
        }
    }
    let boundary = lap_frames(6, 90_000, true, 37.5, 2.5, Some(90_000), 59);
    if recorder.on_frame(&boundary[0], 2).is_some() {
        saved += 1;
    }
    assert_eq!(saved, 0);
}

#[test]
fn compare_returns_delta_curve_and_winner() {
    let (store, finished) = recorded_laps();
    let result = compare(&finished[0], &finished[1]).expect("сравнение должно получиться");
    assert_eq!(result.delta_final_ms, Some(200));
    assert_eq!(result.faster.as_deref(), Some("A"));
    assert_eq!(result.points.len(), 121);
    assert!((result.points[0].delta_ms.unwrap()).abs() < 1.0);
    assert!((result.points.last().unwrap().delta_ms.unwrap() - 200.0).abs() < 1.0);
    assert!(result.points[0].speed_a.unwrap() > 150.0);
    let _ = store;
}

#[test]
fn compare_rejects_laps_without_overlap() {
    let mut left = recorded_laps().1[0].clone();
    left.points.retain(|point| point.pos <= 0.3);
    let mut right = recorded_laps().1[0].clone();
    right.points.retain(|point| point.pos >= 0.7);
    assert!(compare(&left, &right).is_err());
}

#[test]
fn fuel_plan_basic_laps_mode() {
    let (store, _) = recorded_laps();
    let input = PlanInput {
        laps_left: Some(10),
        reserve_laps: Some(1.0),
        fuel_now_l: Some(30.0),
        capacity_l: Some(60.0),
        ..PlanInput::default()
    };
    let plan = build_plan(store.all(), Some(("acc", "bmw_m4_gt3", "imola")), &input);
    assert_eq!(plan.clean_laps, 3);
    assert_eq!(plan.fuel_per_lap_l, Some(2.5));
    assert_eq!(plan.typical_lap_ms, Some(90_000));
    assert_eq!(plan.laps_remaining, Some(10.0));
    assert_eq!(plan.fuel_needed_l, Some(27.5));
    assert_eq!(plan.fuel_to_add_l, Some(0.0));
    assert_eq!(plan.fuel_now_l, Some(30.0));
    assert_eq!(plan.capacity_l, Some(60.0));
    assert_eq!(plan.laps_on_board, Some(12.0));
    assert_eq!(plan.fuel_at_finish_l, Some(5.0));
    assert_eq!(plan.tank_shortfall_l, None);
}

#[test]
fn fuel_plan_time_mode_adds_lap_and_reserve() {
    let (store, _) = recorded_laps();
    let input = PlanInput {
        minutes_left: Some(15.0),
        reserve_laps: Some(1.0),
        fuel_now_l: Some(20.0),
        capacity_l: Some(60.0),
        ..PlanInput::default()
    };
    let plan = build_plan(store.all(), None, &input);
    // 15 мин / 90 с = 10 кругов, +1 начатый, +1 резерв = 12 кругов * 2,5 л = 30 л.
    assert_eq!(plan.laps_remaining, Some(11.0));
    assert_eq!(plan.fuel_needed_l, Some(30.0));
    assert_eq!(plan.fuel_to_add_l, Some(10.0));
    assert_eq!(plan.fuel_at_finish_l, Some(-7.5));
}

#[test]
fn fuel_plan_shortfall_and_capacity_clamp() {
    let (store, _) = recorded_laps();
    let input = PlanInput {
        laps_left: Some(30),
        reserve_laps: Some(1.0),
        fuel_now_l: Some(10.0),
        capacity_l: Some(60.0),
        ..PlanInput::default()
    };
    let plan = build_plan(store.all(), None, &input);
    // 31 * 2,5 = 77,5 л; бак 60 л — не хватает 17,5 л; долить можно максимум 50 л.
    assert_eq!(plan.fuel_needed_l, Some(77.5));
    assert_eq!(plan.tank_shortfall_l, Some(17.5));
    assert_eq!(plan.fuel_to_add_l, Some(50.0));
    assert!(plan.note.unwrap_or_default().contains("бака не хватит"));
}

#[test]
fn fuel_plan_needs_three_clean_laps_and_context() {
    let (store, finished) = recorded_laps();
    let input = PlanInput {
        laps_left: Some(10),
        ..PlanInput::default()
    };

    let empty = build_plan(&[], None, &input);
    assert_eq!(empty.fuel_per_lap_l, None);
    assert!(empty.note.unwrap_or_default().contains("чистых кругов"));

    let two = build_plan(&finished[..2], None, &input);
    assert_eq!(two.clean_laps, 2);
    assert!(two.note.unwrap_or_default().contains("минимум 3"));

    let other_track = build_plan(
        store.all(),
        Some(("acc", "bmw_m4_gt3", "spa")),
        &input,
    );
    assert_eq!(other_track.clean_laps, 0);
    assert_eq!(other_track.fuel_per_lap_l, None);
}

#[test]
fn fuel_plan_drops_outlier_laps() {
    let base = recorded_laps().1[0].clone();
    let mut laps: Vec<LapRecord> = (1..=8)
        .map(|id| LapRecord {
            id,
            fuel_used_l: Some(2.5),
            ..base.clone()
        })
        .collect();
    laps.push(LapRecord {
        id: 9,
        fuel_used_l: Some(9.0),
        ..base.clone()
    });
    laps.push(LapRecord {
        id: 10,
        fuel_used_l: Some(0.4),
        ..base.clone()
    });
    let input = PlanInput {
        laps_left: Some(10),
        fuel_now_l: Some(30.0),
        ..PlanInput::default()
    };
    let plan = build_plan(&laps, None, &input);
    assert_eq!(plan.fuel_per_lap_l, Some(2.5));
}

#[test]
fn store_persists_and_reloads_laps() {
    let dir = std::env::temp_dir().join(format!("simdash-web-test-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    {
        let mut store = LapStore::load(&dir, true);
        let record = recorded_laps().1[0].clone();
        let added = store.add(LapRecord { id: 0, ..record });
        assert_eq!(added.id, 1);
    }
    let reloaded = LapStore::load(&dir, true);
    assert_eq!(reloaded.all().len(), 1);
    assert_eq!(reloaded.all()[0].lap_ms, Some(90_000));
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn lap_point_has_compact_wire_keys() {
    let point = LapPoint {
        pos: 0.5,
        time_ms: 1000,
        speed_kmh: 180.0,
        throttle: 0.9,
        brake: 0.0,
        gear: "4".into(),
    };
    let json = serde_json::to_string(&point).unwrap();
    assert!(json.contains("\"p\":0.5"));
    assert!(json.contains("\"t\":1000"));
}
