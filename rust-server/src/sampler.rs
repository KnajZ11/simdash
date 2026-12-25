//! Открытие разделов памяти игры и опрос раз в 100 мс.

use std::time::{Duration, Instant};

use crate::games::{self, GameId};
use crate::memory::Mapping;
use crate::telemetry::Frame;

const GAME_STALE: Duration = Duration::from_secs(3);
const RETRY_OPEN: Duration = Duration::from_millis(400);

const ACC_PHYSICS: &str = "Local\\acpmf_physics";
const ACC_GRAPHICS: &str = "Local\\acpmf_graphics";
const ACC_STATIC: &str = "Local\\acpmf_static";
const ACEVO_PHYSICS: &str = "Local\\acevo_pmf_physics";
const ACEVO_GRAPHICS: &str = "Local\\acevo_pmf_graphics";
const ACEVO_STATIC: &str = "Local\\acevo_pmf_static";
const PCARS2: &str = "$pcars2$";

struct Session {
    kind: GameId,
    physics: Mapping,
    graphics: Option<Mapping>,
    statics: Option<Mapping>,
    last_packet: Option<i64>,
    last_change: Instant,
}

impl Session {
    fn open(kind: GameId, physics_name: &str) -> Option<Session> {
        let physics = Mapping::open(physics_name)?;
        let mut session = Session {
            kind,
            physics,
            graphics: None,
            statics: None,
            last_packet: None,
            last_change: Instant::now(),
        };
        session.ensure_pages();
        Some(session)
    }

    fn ensure_pages(&mut self) {
        let (graphics_name, statics_name) = match self.kind {
            GameId::Acevo => (Some(ACEVO_GRAPHICS), Some(ACEVO_STATIC)),
            GameId::Ams2 => (None, None),
            _ => (Some(ACC_GRAPHICS), Some(ACC_STATIC)),
        };

        if self.graphics.is_none() {
            self.graphics = graphics_name.and_then(Mapping::open);
        }
        if self.statics.is_none() {
            self.statics = statics_name.and_then(Mapping::open);
        }

        // У ACC, AC и AC Rally одни и те же имена страниц: игру различает статика.
        if !matches!(self.kind, GameId::Acevo | GameId::Ams2) {
            if let Some(statics) = &self.statics {
                let detected = games::detect_acc_family(statics.data());
                if detected == GameId::Ac || detected == GameId::AcRally {
                    self.kind = detected;
                } else if self.kind != GameId::Ac && self.kind != GameId::AcRally {
                    self.kind = GameId::Acc;
                }
            }
        }
    }

    fn packet(&self) -> Option<i64> {
        let data = self.physics.data();
        match self.kind {
            GameId::Ams2 => crate::telemetry::u32_at(data, 7320).map(|v| v as i64),
            _ => crate::telemetry::i32_at(data, 0).map(|v| v as i64),
        }
    }

    fn heartbeat(&mut self, now: Instant) -> bool {
        let packet = self.packet();
        if packet != self.last_packet {
            self.last_packet = packet;
            self.last_change = now;
            return true;
        }
        now.duration_since(self.last_change) <= GAME_STALE
    }

    fn parse(&self, now_ms: u64) -> Frame {
        let physics = self.physics.data();
        let graphics = self.graphics.as_ref().map(|m| m.data());
        let statics = self.statics.as_ref().map(|m| m.data());

        match self.kind {
            GameId::Ams2 => games::parse_ams2(physics, now_ms),
            GameId::Acevo => games::parse_acevo(physics, graphics, statics, now_ms),
            kind => games::parse_acc_family(kind, physics, graphics, statics, now_ms),
        }
    }
}

fn try_open_session() -> Option<Session> {
    for (kind, name) in [
        (GameId::Acc, ACC_PHYSICS),
        (GameId::Acevo, ACEVO_PHYSICS),
        (GameId::Ams2, PCARS2),
    ] {
        if let Some(session) = Session::open(kind, name) {
            return Some(session);
        }
    }
    None
}

pub struct Sampler {
    session: Option<Session>,
    last_try: Option<Instant>,
}

impl Sampler {
    pub fn new() -> Self {
        Sampler {
            session: None,
            last_try: None,
        }
    }

    /// Один опрос: кадр с игры, либо пустой кадр, если игры нет.
    pub fn poll(&mut self, now_ms: u64) -> Frame {
        let now = Instant::now();

        if self.session.is_none() {
            let can_try = self
                .last_try
                .map(|at| now.duration_since(at) >= RETRY_OPEN)
                .unwrap_or(true);
            if can_try {
                self.last_try = Some(now);
                self.session = try_open_session();
            }
            if self.session.is_none() {
                return Frame::offline(now_ms);
            }
        }

        let alive = self
            .session
            .as_mut()
            .map(|session| {
                session.ensure_pages();
                session.heartbeat(now)
            })
            .unwrap_or(false);

        if !alive {
            self.session = None;
            return Frame::offline(now_ms);
        }

        self.session
            .as_ref()
            .map(|session| session.parse(now_ms))
            .unwrap_or_else(|| Frame::offline(now_ms))
    }
}
