/**
 * Automobilista 2 (PCars2 shared memory, `$pcars2$`) и чтение этапа AC Rally.
 *
 * Смещения AMS2 сверены с двумя независимыми открытыми описаниями:
 *  - Reiza/PCars2 `SharedMemory.h` (перенос в linuxx88/sim-racing-buttonbox,
 *    sim_box_bridge/telemetry_ams2.py);
 *  - SpeedHQ/RaceIQ, packages/game-ams2/src/layout.ts (версии 8–14).
 * Живой сессией AMS2 не проверялось — только поддельные страницы в тестах.
 *
 * Единицы AMS2: скорость m/s → км/ч; топливо — доля бака × литры;
 * давления колёс в kPa → psi (÷ 6.894757); `mGear`: −1 R, 0 N, 1.. — наш
 * формат ждёт 0 R, 1 N, 2 первая, поэтому +1.
 *
 * AC Rally: Kunos `acpmf_*`, но в графике только часы этапа (текст `мм:сс.мс`),
 * пройденная дистанция (м) и координаты; кругов, секторов, дельты и позиции
 * нет. Описание — plaramee1/laptrace, docs/ac-rally.md и crates/server/src/rally.rs.
 */

const WHEEL_COUNT = 4;
const AMS2_PARTICIPANT_OFFSET = 28;
const AMS2_PARTICIPANT_SIZE = 100;
const AMS2_NAME_LENGTH = 64;
const KPA_PER_PSI = 6.894757;
const AMS2_MAX_PARTICIPANTS = 64;
const NO_CAR_TIMES = 500;

const AMS2 = {
  id: 'ams2',
  title: 'Automobilista 2',
  kind: 'ams2',
  pages: { physics: '$pcars2$', graphics: null, statics: null },
  text: 'utf8',
  /** Позиция счётчика записи: mSequenceNumber, а не packetId в нуле. */
  packetOffset: 7320,
  car: { page: 'physics', offset: 6444, length: AMS2_NAME_LENGTH },
  track: {
    page: 'physics',
    offset: 6576,
    secondOffset: 6640,
    length: AMS2_NAME_LENGTH,
  },
  maxRpm: { page: 'physics', offset: 6856, read: 'float' },
  pit: undefined,
  electronics: undefined,
};

const AMS2_LAYOUT = {
  version: 0,
  gameState: 8,
  viewedParticipant: 20,
  participantCount: 24,
  throttle: 6428,
  brake: 6432,
  carName: 6444,
  trackLocation: 6576,
  trackVariation: 6640,
  trackLength: 6704,
  lapInvalidated: 6712,
  bestLapTime: 6716,
  lastLapTime: 6720,
  currentTime: 6724,
  splitAhead: 6728,
  splitBehind: 6732,
  fuelLevel: 6840,
  fuelCapacity: 6844,
  speed: 6848,
  rpm: 6852,
  maxRpm: 6856,
  gear: 6876,
  tyreSlipSpeed: 7056,
  tyreTemp: 7072,
  tyreWear: 7136,
  brakeTemp: 7184,
  airPressure: 7372,
  /** Поля участника относительно его начала. */
  playerActive: 0,
  playerLapDistance: 80,
  playerPosition: 84,
  playerLapsCompleted: 88,
  playerCurrentSector: 96,
};

const round = (value, digits) => Number(value.toFixed(digits));
const clamp01 = (value) => Math.min(1, Math.max(0, value));

/** Секунды PCars2 → миллисекунды; ноль, минус и мусор — «времени нет». */
function secondsToMs(value) {
  if (!Number.isFinite(value) || value <= 0 || value > 3600) return null;
  return Math.round(value * 1000);
}

/** Часы этапа AC Rally: `%02i:%02i.%03i` → миллисекунды. */
function parseRallyClock(text) {
  const match = /^(\d{1,3}):(\d{2})\.(\d{3})$/.exec(String(text).trim());
  if (!match) return null;

  const minutes = Number(match[1]);
  const seconds = Number(match[2]);
  const millis = Number(match[3]);
  if (seconds > 59 || millis > 999) return null;

  return minutes * 60000 + seconds * 1000 + millis;
}

/** Этап AC Rally как один круг: время — часы этапа, прогресс — дистанция/длина. */
function readRallyLap(graphics, statics) {
  if (!graphics) return null;

  const current = parseRallyClock(graphics.text(12, 15));
  const stageLength = statics ? statics.float(520) : NaN;
  const distance = graphics.float(156);
  const progress =
    stageLength > 0 && Number.isFinite(distance)
      ? round(clamp01(distance / stageLength), 4)
      : 0;

  return {
    current,
    last: null,
    best: null,
    count: null,
    position: 0,
    sector: null,
    progress,
    valid: null,
    delta: null,
  };
}

function readWheels(page, offset, digits, map = (value) => value) {
  return Array.from({ length: WHEEL_COUNT }, (_, index) =>
    round(map(page.float(offset + index * 4)), digits),
  );
}

function playerOffset(page) {
  const viewed = page.int(AMS2_LAYOUT.viewedParticipant);
  const count = page.int(AMS2_LAYOUT.participantCount);
  if (viewed < 0 || viewed >= AMS2_MAX_PARTICIPANTS || count < 1) return null;

  return AMS2_PARTICIPANT_OFFSET + viewed * AMS2_PARTICIPANT_SIZE;
}

/** Замер AMS2 в том же виде, что `readCar` для ACC-семейства. */
function readAms2Car(_profile, page) {
  const fuelLevel = page.float(AMS2_LAYOUT.fuelLevel);
  const fuelCapacity = page.float(AMS2_LAYOUT.fuelCapacity);

  return {
    gas: round(page.float(AMS2_LAYOUT.throttle), 3),
    brake: round(page.float(AMS2_LAYOUT.brake), 3),
    /** Руль в AMS2 нормирован (−1…1), градусов нет — прочерк, а не догадка. */
    steer: null,
    speed: round(page.float(AMS2_LAYOUT.speed) * 3.6, 1),
    gear: page.int(AMS2_LAYOUT.gear) + 1,
    rpm: Math.round(page.float(AMS2_LAYOUT.rpm)),
    fuel: round(Math.max(0, fuelLevel) * Math.max(0, fuelCapacity), 2),
    slip: readWheels(page, AMS2_LAYOUT.tyreSlipSpeed, 2),
    pressure: readWheels(page, AMS2_LAYOUT.airPressure, 1, (kpa) => kpa / KPA_PER_PSI),
    tyres: readWheels(page, AMS2_LAYOUT.tyreTemp, 1),
    camber: null,
    wear: readWheels(page, AMS2_LAYOUT.tyreWear, 3, clamp01),
    brakeTemp: readWheels(page, AMS2_LAYOUT.brakeTemp, 0, Math.round),
    /** Поля ограничителя и повреждений в `$pcars2$` нет — не выдумываем. */
    pitLimiter: false,
    damage: [null, null, null, null, null],
    suspension: null,
  };
}

/** Круг AMS2: времена в секундах → мс, счётчик и позиция из участника. */
function readAms2Lap(_profile, page) {
  if (!page) return null;

  const player = playerOffset(page);
  if (player === null) return null;

  const trackLength = page.float(AMS2_LAYOUT.trackLength);
  const lapDistance = page.float(player + AMS2_LAYOUT.playerLapDistance);
  const position = page.int(player + AMS2_LAYOUT.playerPosition);
  const sector = page.int(player + AMS2_LAYOUT.playerCurrentSector);
  const version = page.int(AMS2_LAYOUT.version);

  return {
    current: secondsToMs(page.float(AMS2_LAYOUT.currentTime)),
    last: secondsToMs(page.float(AMS2_LAYOUT.lastLapTime)),
    best: secondsToMs(page.float(AMS2_LAYOUT.bestLapTime)),
    count: Math.max(0, page.int(player + AMS2_LAYOUT.playerLapsCompleted)),
    position: position > 0 ? position : 0,
    sector: sector >= 0 && sector <= 3 ? sector : null,
    progress:
      trackLength > 0 && Number.isFinite(lapDistance) && version >= 1
        ? round(clamp01(lapDistance / trackLength), 4)
        : 0,
    valid: page.u8(AMS2_LAYOUT.lapInvalidated) === 0,
    delta: null,
  };
}

/** Отставание до машины впереди/позади: в PCars2 это секунды, не мс. */
function readAms2Gap(_profile, page) {
  if (!page) return null;

  const ahead = secondsToMs(page.float(AMS2_LAYOUT.splitAhead));
  const behind = secondsToMs(page.float(AMS2_LAYOUT.splitBehind));

  return { ahead, behind };
}

/**
 * Машина AMS2 реально едет: состояние игры 2/3/6 (езда, пауза, повтор) и
 * активный участник, плюс ненулевые значения. Версия 0 — игра ещё не открыла
 * сессию или страница чужая.
 */
function isAms2Live(_profile, page, car) {
  if (!page) return false;

  const version = page.int(AMS2_LAYOUT.version);
  const state = page.int(AMS2_LAYOUT.gameState);
  const player = playerOffset(page);
  if (version < 1 || player === null) return false;
  if (state !== 2 && state !== 3 && state !== 6) return false;

  const active = page.u8(player + AMS2_LAYOUT.playerActive) !== 0;
  if (!active) return false;

  const maxRpm = page.float(AMS2_LAYOUT.maxRpm);
  if (!Number.isFinite(maxRpm) || maxRpm < NO_CAR_TIMES) {
    // Отсечка ниже 500 об/мин — машина не загружена; не считаем замер живым.
    return false;
  }

  return car.fuel > 0 || car.rpm > 0 || car.speed > 0;
}

module.exports = {
  AMS2,
  AMS2_LAYOUT,
  isAms2Live,
  parseRallyClock,
  readAms2Car,
  readAms2Gap,
  readAms2Lap,
  readRallyLap,
};
