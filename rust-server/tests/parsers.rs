use simdash_web::games::{
    detect_acc_family, parse_acc_family, parse_acevo, parse_ams2, GameId,
};
use simdash_web::telemetry::{f32_at, f32x4, i32_at};

fn put_f32(buf: &mut [u8], offset: usize, value: f32) {
    buf[offset..offset + 4].copy_from_slice(&value.to_le_bytes());
}

fn put_i32(buf: &mut [u8], offset: usize, value: i32) {
    buf[offset..offset + 4].copy_from_slice(&value.to_le_bytes());
}

fn put_u32(buf: &mut [u8], offset: usize, value: u32) {
    buf[offset..offset + 4].copy_from_slice(&value.to_le_bytes());
}

fn put_utf16(buf: &mut [u8], offset: usize, text: &str) {
    for (index, code) in text.encode_utf16().enumerate() {
        let start = offset + index * 2;
        buf[start..start + 2].copy_from_slice(&code.to_le_bytes());
    }
}

fn put_utf8(buf: &mut [u8], offset: usize, text: &str) {
    buf[offset..offset + text.len()].copy_from_slice(text.as_bytes());
}

#[test]
fn acc_rally_parses_stage_clock_distance_and_physics() {
    let mut statics = vec![0u8; 820];
    put_utf16(&mut statics, 68, "peugeot_208_rally4");
    put_utf16(&mut statics, 134, "Monte Carlo - La Bollene");
    put_f32(&mut statics, 520, 10_000.0);

    let mut physics = vec![0u8; 800];
    put_f32(&mut physics, 4, 0.8);
    put_f32(&mut physics, 8, 0.1);
    put_f32(&mut physics, 12, 20.0);
    put_i32(&mut physics, 16, 3);
    put_i32(&mut physics, 20, 6000);
    put_f32(&mut physics, 24, 0.1);
    put_f32(&mut physics, 28, 95.0);
    for (index, value) in [25.5_f32, 25.6, 24.9, 25.0].iter().enumerate() {
        put_f32(&mut physics, 88 + index * 4, *value);
    }
    for (index, value) in [80.0_f32, 81.0, 76.0, 77.0].iter().enumerate() {
        put_f32(&mut physics, 152 + index * 4, *value);
    }
    for (index, value) in [400.0_f32, 410.0, 300.0, 310.0].iter().enumerate() {
        put_f32(&mut physics, 348 + index * 4, *value);
    }
    put_f32(&mut physics, 588, 7500.0);

    let mut graphics = vec![0u8; 1552];
    put_utf16(&mut graphics, 12, "01:02.345");
    put_f32(&mut graphics, 156, 2500.0);

    assert_eq!(detect_acc_family(&statics), GameId::AcRally);
    let frame = parse_acc_family(
        GameId::AcRally,
        &physics,
        Some(&graphics),
        Some(&statics),
        1_000,
    );
    assert_eq!(frame.game.as_deref(), Some("acrally"));
    assert!(frame.live);
    assert_eq!(frame.car.as_deref(), Some("peugeot_208_rally4"));
    assert_eq!(frame.track.as_deref(), Some("Monte Carlo - La Bollene"));
    assert_eq!(frame.gear, "2");
    assert_eq!(frame.speed_kmh, 95.0);
    assert_eq!(frame.max_rpm, Some(7500.0));
    assert_eq!(frame.lap_current_ms, Some(62_345));
    assert_eq!(frame.progress, Some(0.25));
    assert_eq!(frame.laps_completed, None);
    assert_eq!(frame.valid, None);
    assert_eq!(frame.tyre_wear, None);
    assert_eq!(frame.position, None);
    assert_eq!(frame.gap_ahead_ms, None);
    assert_eq!(frame.fuel_l, 20.0);
    assert_eq!(frame.brake_temp_c[0], Some(400.0));
}

#[test]
fn acc_rally_max_rpm_reads_int_and_float() {
    let mut statics = vec![0u8; 820];
    put_f32(&mut statics, 520, 5000.0);
    let mut physics = vec![0u8; 800];
    put_i32(&mut physics, 588, 7000);
    let int_frame = parse_acc_family(
        GameId::AcRally,
        &physics,
        None,
        Some(&statics),
        1,
    );
    assert_eq!(int_frame.max_rpm, Some(7000.0));

    put_f32(&mut physics, 588, 6800.0);
    let float_frame = parse_acc_family(
        GameId::AcRally,
        &physics,
        None,
        Some(&statics),
        2,
    );
    assert_eq!(float_frame.max_rpm, Some(6800.0));
}

#[test]
fn acc_and_ac_are_distinguished_by_version() {
    let mut ac = vec![0u8; 820];
    put_utf16(&mut ac, 0, "1.7");
    put_f32(&mut ac, 520, 5000.0);
    assert_eq!(detect_acc_family(&ac), GameId::Ac);

    let mut acc = vec![0u8; 820];
    put_utf16(&mut acc, 0, "1.8.12");
    assert_eq!(detect_acc_family(&acc), GameId::Acc);
    assert_eq!(detect_acc_family(&vec![0u8; 820]), GameId::Acc);
}

#[test]
fn acc_parses_lap_validity_delta_and_gaps() {
    let mut statics = vec![0u8; 820];
    put_utf16(&mut statics, 0, "1.8.12");
    put_utf16(&mut statics, 68, "bmw_m4_gt3");
    put_utf16(&mut statics, 134, "imola");
    put_i32(&mut statics, 412, 7000);
    put_f32(&mut statics, 416, 120.0);

    let mut physics = vec![0u8; 800];
    put_f32(&mut physics, 12, 55.0);
    put_i32(&mut physics, 16, 4);
    put_i32(&mut physics, 20, 5000);
    put_f32(&mut physics, 28, 180.0);
    for index in 0..4 {
        put_f32(&mut physics, 152 + index * 4, 80.0 + index as f32);
        put_f32(&mut physics, 120 + index * 4, 0.75);
    }

    let mut graphics = vec![0u8; 1588];
    put_i32(&mut graphics, 132, 7);
    put_i32(&mut graphics, 136, 3);
    put_i32(&mut graphics, 140, 45_000);
    put_i32(&mut graphics, 144, 91_000);
    put_i32(&mut graphics, 148, 90_000);
    put_f32(&mut graphics, 248, 0.5);
    put_i32(&mut graphics, 1360, 320);
    put_i32(&mut graphics, 1400, 0);
    put_i32(&mut graphics, 1408, 1);
    put_i32(&mut graphics, 1580, 1200);
    put_i32(&mut graphics, 1584, 800);

    let frame = parse_acc_family(GameId::Acc, &physics, Some(&graphics), Some(&statics), 5);
    assert!(frame.live);
    assert_eq!(frame.gear, "3");
    assert_eq!(frame.max_rpm, Some(7000.0));
    assert_eq!(frame.fuel_capacity_l, Some(120.0));
    assert_eq!(frame.tyre_wear, Some([0.25, 0.25, 0.25, 0.25]));
    assert_eq!(frame.laps_completed, Some(7));
    assert_eq!(frame.position, Some(3));
    assert_eq!(frame.lap_best_ms, Some(90_000));
    assert_eq!(frame.progress, Some(0.5));
    assert_eq!(frame.valid, Some(true));
    assert_eq!(frame.delta_ms, Some(-320));
    assert_eq!(frame.gap_ahead_ms, Some(1200));
    assert_eq!(frame.gap_behind_ms, Some(800));
}

#[test]
fn acevo_parses_own_pages() {
    let mut physics = vec![0u8; 800];
    put_f32(&mut physics, 12, 30.0);
    put_i32(&mut physics, 16, 3);
    put_i32(&mut physics, 20, 4000);
    put_f32(&mut physics, 28, 100.0);
    put_i32(&mut physics, 588, 7000);

    let mut graphics = vec![0u8; 3200];
    put_i32(&mut graphics, 4, 2);
    put_i32(&mut graphics, 188, 30_000);
    put_i32(&mut graphics, 2384, 4);
    put_f32(&mut graphics, 1244, 0.4);
    put_i32(&mut graphics, 2388, 6);
    put_i32(&mut graphics, 2396, 92_000);
    put_i32(&mut graphics, 2400, 91_500);
    put_utf8(&mut graphics, 3086, "bmw_m4_gt3_evo");
    graphics[3121] = 1;

    let mut statics = vec![0u8; 200];
    put_utf8(&mut statics, 136, "brands_hatch");

    let frame = parse_acevo(&physics, Some(&graphics), Some(&statics), 10);
    assert!(frame.live);
    assert_eq!(frame.game.as_deref(), Some("acevo"));
    assert_eq!(frame.car.as_deref(), Some("bmw_m4_gt3_evo"));
    assert_eq!(frame.track.as_deref(), Some("brands_hatch"));
    assert_eq!(frame.gear, "2");
    assert_eq!(frame.max_rpm, Some(7000.0));
    assert_eq!(frame.laps_completed, Some(4));
    assert_eq!(frame.position, Some(6));
    assert_eq!(frame.lap_current_ms, Some(30_000));
    assert_eq!(frame.lap_best_ms, Some(91_500));
    assert_eq!(frame.valid, Some(true));
    assert_eq!(frame.progress, Some(0.4));
}

fn ams2_page() -> Vec<u8> {
    let mut page = vec![0u8; 20_700];
    put_u32(&mut page, 0, 14);
    put_u32(&mut page, 8, 2);
    put_i32(&mut page, 20, 0);
    put_i32(&mut page, 24, 1);
    let player = 28usize;
    page[player] = 1;
    put_f32(&mut page, player + 80, 1000.0);
    put_u32(&mut page, player + 84, 3);
    put_u32(&mut page, player + 88, 5);
    put_i32(&mut page, player + 96, 1);

    put_f32(&mut page, 6428, 0.8);
    put_f32(&mut page, 6432, 0.3);
    put_utf8(&mut page, 6444, "Formula V10");
    put_utf8(&mut page, 6576, "Interlagos");
    put_utf8(&mut page, 6640, "GP");
    put_f32(&mut page, 6704, 4000.0);
    put_f32(&mut page, 6716, 89.0);
    put_f32(&mut page, 6720, 90.0);
    put_f32(&mut page, 6724, 45.0);
    put_f32(&mut page, 6728, 1.2);
    put_f32(&mut page, 6732, 0.8);
    put_f32(&mut page, 6840, 0.5);
    put_f32(&mut page, 6844, 60.0);
    put_f32(&mut page, 6848, 50.0);
    put_f32(&mut page, 6852, 6500.0);
    put_f32(&mut page, 6856, 8500.0);
    put_i32(&mut page, 6876, 4);
    for index in 0..4 {
        put_f32(&mut page, 7072 + index * 4, 80.0 + index as f32);
        put_f32(&mut page, 7136 + index * 4, 0.1 * (index + 1) as f32);
        put_f32(&mut page, 7184 + index * 4, 400.0 + index as f32);
        put_f32(&mut page, 7372 + index * 4, 200.0 + index as f32);
    }
    put_u32(&mut page, 7320, 42);
    page
}

#[test]
fn ams2_parses_physical_values_and_lap() {
    let page = ams2_page();
    let frame = parse_ams2(&page, 100);
    assert!(frame.live);
    assert_eq!(frame.game.as_deref(), Some("ams2"));
    assert_eq!(frame.car.as_deref(), Some("Formula V10"));
    assert_eq!(frame.track.as_deref(), Some("Interlagos - GP"));
    assert_eq!(frame.speed_kmh, 180.0);
    assert_eq!(frame.gear, "4");
    assert_eq!(frame.fuel_l, 30.0);
    assert_eq!(frame.fuel_capacity_l, Some(60.0));
    assert_eq!(frame.max_rpm, Some(8500.0));
    assert_eq!(frame.tyre_pressure_psi[0], Some(29.0));
    assert_eq!(frame.tyre_temp_c[0], Some(80.0));
    assert_eq!(frame.tyre_wear, Some([0.1, 0.2, 0.3, 0.4]));
    assert_eq!(frame.brake_temp_c[0], Some(400.0));
    assert_eq!(frame.lap_current_ms, Some(45_000));
    assert_eq!(frame.lap_last_ms, Some(90_000));
    assert_eq!(frame.lap_best_ms, Some(89_000));
    assert_eq!(frame.laps_completed, Some(5));
    assert_eq!(frame.position, Some(3));
    assert_eq!(frame.progress, Some(0.25));
    assert_eq!(frame.valid, Some(true));
    assert_eq!(frame.gap_ahead_ms, Some(1200));
    assert_eq!(frame.gap_behind_ms, Some(800));
    assert_eq!(frame.steer_deg, None);
}

#[test]
fn ams2_not_live_in_menu_invalid_lap_and_bad_version() {
    let mut menu = ams2_page();
    put_u32(&mut menu, 8, 1);
    assert!(!parse_ams2(&menu, 1).live);

    let mut invalid = ams2_page();
    invalid[6712] = 1;
    let frame = parse_ams2(&invalid, 1);
    assert!(frame.live);
    assert_eq!(frame.valid, Some(false));

    let mut bad_version = ams2_page();
    put_u32(&mut bad_version, 0, 3);
    let frame = parse_ams2(&bad_version, 1);
    assert!(!frame.live);
    assert_eq!(frame.lap_current_ms, None);
}

#[test]
fn telemetry_helpers_are_bounds_safe() {
    let buf = [0u8; 2];
    assert_eq!(f32_at(&buf, 0), None);
    assert_eq!(i32_at(&buf, 5), None);
    assert_eq!(f32x4(&buf, 0), [None, None, None, None]);
}
