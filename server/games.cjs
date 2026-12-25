/**
 * Игры и их страницы shared memory: где лежит замер и как его прочитать.
 *
 * Таблицы смещений — единственное место, где эти числа записаны. Сервер
 * и диагностика (`probe-games.cjs`) читают одни и те же таблицы, поэтому
 * не расходятся.
 *
 * Сверено с двумя независимыми описаниями (живой сессией пока не проверено):
 *
 * ACC / AC — `acpmf_physics`, `acpmf_graphics`, `acpmf_static`, смещения
 * собраны по живым замерам 2026-11-11…14 (см. README и MEMORY-SIMDASH).
 *
 * AC Evo — `acevo_pmf_physics`, `acevo_pmf_graphics`, `acevo_pmf_static`:
 *  1. описание структур `SPageFilePhysics` / `SPageFileGraphicEvo` из
 *     SharedFileOut.h (перенос в dSyncro/acevo-shared-memory, wrapper.hpp) —
 *     по нему пересчитаны смещения физики, они сошлись с ACC один в один;
 *  2. готовые смещения в SpeedHQ/RaceIQ, packages/capture-formats/src/ac-evo/
 *     structs.ts (AC Evo v0.6, 2026-03-31) — по ним взяты графики и статика.
 *
 * Физика AC Evo и ACC совпадает по полям, которые мы показываем (газ, тормоз,
 * топливо, передача, обороты, руль, скорость, давления, температуры шин и
 * дисков). Различия: отсечка лежит в физике (588), а не в статике; графика
 * своя; строки однобайтовые; сектора в описании нет.
 */

const { AMS2 } = require('./games-extra.cjs');

const WHEEL_COUNT = 4;
/** Зон кузова в памяти пять; у старого AC валидны только первые четыре. */
const DAMAGE_COUNT = 5;
const NAME_LENGTH = 33;

/** Так игра пишет «круга ещё не было». */
const NO_LAP = 2147483647;

/** ACC и AC: страницы `acpmf_*`, строки двухбайтовые, отсечка в статике. */
const ACC = {
  id: 'acc',
  title: 'ACC / AC',
  kind: 'acc',
  pages: {
    physics: 'Local\\acpmf_physics',
    graphics: 'Local\\acpmf_graphics',
    statics: 'Local\\acpmf_static',
  },
  text: 'utf16',
  car: { page: 'statics', offset: 68 },
  track: { page: 'statics', offset: 134 },
  maxRpm: { page: 'statics', offset: 412, read: 'int' },
  physics: {
    gas: 4,
    brake: 8,
    fuel: 12,
    gear: 16,
    rpms: 20,
    steerAngle: 24,
    speedKmh: 28,
    wheelSlip: 56,
    wheelsPressure: 88,
    /** Остаток протектора: 0…1 у ACC, 0…100 у старого AC (`wearScale`). */
    tyreWear: 120,
    tyreCoreTemperature: 152,
    /** Развал колёс, радианы [FL, FR, RL, RR]. На экран идёт в градусах. */
    camberRad: 168,
    brakeTemperature: 348,
    /** Ограничитель скорости в пит-лейне, 0/1. Смещение общее для ACC и AC Evo. */
    pitLimiter: 248,
  },
  graphics: {
    completedLaps: 132,
    position: 136,
    currentTime: 140,
    lastTime: 144,
    bestTime: 148,
    sector: 164,
    progress: 248,
    valid: { offset: 1408, read: 'int' },
    /**
     * Дельта текущего круга к лучшему, как её считает сама игра: `iDeltaLapTime`
     * — величина в мс, `isDeltaPositive` — знак (1 — медленнее лучшего, 0 —
     * быстрее). Приложение показывает её напрямую, а не считает свою, иначе
     * цифра «подтягивается» к игровой с опозданием.
     */
    deltaTime: { offset: 1360, read: 'int' },
    deltaPositive: { offset: 1400, read: 'int' },
    /**
     * Отставание до машины впереди/позади, мс — последние два int страницы.
     * Кандидат-смещения 1580/1584: накопленный сдвиг от доки 1.8.12 (+8) из-за
     * удлинившихся `wchar`-массивов (tyreCompound, deltaLapTime, estimatedLapTime,
     * trackStatus). До подтверждения живым заездом `readGap` держит строгую
     * валидацию, чтобы неверное смещение не выглядело настоящим отставанием.
     */
    gapAhead: { offset: 1580, read: 'int' },
    gapBehind: { offset: 1584, read: 'int' },
  },
  /**
   * Электроника: то, что водитель крутит на руле. Сверено с двумя описаниями
   * `acpmf_graphics` 1.8.12 — порядок полей после `secondaryDisplayIndex`:
   * TC, TCCut, EngineMap, ABS. Тормозной баланс — в физике на 564.
   */
  electronics: {
    map: { page: 'graphics', offset: 1276, read: 'int' },
    tc: { page: 'graphics', offset: 1268, read: 'int' },
    tcCut: { page: 'graphics', offset: 1272, read: 'int' },
    abs: { page: 'graphics', offset: 1280, read: 'int' },
    brakeBias: { page: 'physics', offset: 564, read: 'float' },
  },
  status: null,
  /**
   * Пит-стоп и повреждения. План из меню игры (сколько топлива долить, какие
   * давления и колодки) в общую память не пишется — там только состояние:
   * окно пита, обязательные питы, флаг «в пит-лейне», шина и топливо.
   */
  pit: {
    fuelPerLap: { page: 'graphics', offset: 1284, read: 'float' },
    pitWindowStart: { page: 'statics', offset: 676, read: 'int' },
    pitWindowEnd: { page: 'statics', offset: 680, read: 'int' },
    mandatoryLeft: { page: 'graphics', offset: 1484, read: 'int' },
    inPitLane: { page: 'graphics', offset: 1236, read: 'int' },
    inPit: { page: 'graphics', offset: 160, read: 'int' },
    compound: { page: 'graphics', offset: 176, read: 'text' },
  },
  /**
   * Пять float после `cgHeight`, но пятая — не отдельная зона: она повторяет
   * максимум из первых четырёх (лёгкий удар в нос даёт одинаковые 13,14 и в
   * «перед», и в «центр»). Поэтому показываем четыре зоны: перед, зад, лево,
   * право. ACC пишет проценты 0…100 и выше, делим на 100.
   */
  damage: 224,
  damageScale: 100,
  damageZones: 4,
  /**
   * Повреждения подвески, четыре колеса: перед лев., перед прав., зад лев.,
   * зад прав. Лежат после `absInAction`, 680. Смещение посчитано по порядку
   * полей ACC 1.8.12; якоря 152 (шины), 224 (кузов), 248 (ограничитель),
   * 348 (диски) и 564 (баланс) сошлись с живой памятью.
   */
  suspension: 680,
};

/**
 * Старый AC (1.16) пишет те же страницы `acpmf_*`, что и ACC, но заполняет
 * их по-своему; профиль выбирается по версии формата `smVersion` (см.
 * `detectProfile`). Что отличается, проверено живьём 2026-11-17:
 *
 *  - `carDamage` — проценты 0…100 и выше, а не доля 0…1 (после удара в нос
 *    перед 46.78, после сильного — 134.61);
 *  - пятой зоны нет: индекс 4 всегда повторяет максимум из первых четырёх,
 *    и документация AC тоже говорит «только первые 4 валидны»;
 *  - `acpmf_graphics` у AC короче, чем у ACC: вместо массива координат всех
 *    машин там координаты только игрока. Поэтому поля после него сдвинуты:
 *    `isInPitLane` 276, а MAP/TC/TCCUT/ABS — 316/308/312/320 (порядок
 *    `TC`, `TCCUT`, `EngineMap`, `ABS` после индексов дисплея), `fuelXLap` 324.
 *    На смещениях ACC (1236…1484) у AC лежат чужие байты. Тормозной баланс
 *    в физике на 564 настоящий (0.72 при реальных 72 %).
 */
const AC = {
  ...ACC,
  id: 'ac',
  title: 'Assetto Corsa',
  legacy: true,
  /**
   * Графика AC короче ACC-овской: поля после массива координат сдвинуты,
   * поэтому дельту ACC (1360/1400) у AC читать нельзя — там чужие байты.
   */
  graphics: {
    ...ACC.graphics,
    deltaTime: null,
    deltaPositive: null,
    gapAhead: null,
    gapBehind: null,
  },
  /** AC пишет проценты, ACC — долю. */
  damageScale: 100,
  /** Остаток протектора AC тоже пишет процентами: 100 — новая шина. */
  wearScale: 100,
  /** Центральной зоны у AC нет. */
  damageZones: 4,
  /** Электроника AC: свои смещения графики, баланс из физики. */
  electronics: {
    tc: { page: 'graphics', offset: 308, read: 'int' },
    tcCut: { page: 'graphics', offset: 312, read: 'int' },
    map: { page: 'graphics', offset: 316, read: 'int' },
    abs: { page: 'graphics', offset: 320, read: 'int' },
    brakeBias: ACC.electronics.brakeBias,
  },
  /**
   * Пит AC: флаг пит-лейна 276, расход на круг 324, шина 176. Окна пита
   * и счётчика обязательных питов у AC нет — этих полей не описываем,
   * сервер отдаст прочерк, а не чужие байты со смещений ACC.
   */
  pit: {
    fuelPerLap: { page: 'graphics', offset: 324, read: 'float' },
    inPitLane: { page: 'graphics', offset: 276, read: 'int' },
    inPit: { page: 'graphics', offset: 160, read: 'int' },
    compound: { page: 'graphics', offset: 176, read: 'text' },
  },
  /**
   * Подвески в памяти AC нет: страница физики кончается на `localVelocity`
   * (568), а `currentMaxRpm` (588) и всё после него — нули. Значит,
   * `suspensionDamage` на 680 в AC не пишется вовсе, и показывать там нули
   * было бы выдумкой. Поле остаётся только у ACC.
   */
  suspension: undefined,
};

/** Версия формата `smVersion`, по которой узнаётся старый AC. */
const AC_FORMAT = '1.7';

/** AC Evo: страницы `acevo_pmf_*`, строки однобайтовые, отсечка в физике. */
const ACEVO = {
  id: 'acevo',
  title: 'Assetto Corsa Evo',
  kind: 'acevo',
  pages: {
    physics: 'Local\\acevo_pmf_physics',
    graphics: 'Local\\acevo_pmf_graphics',
    statics: 'Local\\acevo_pmf_static',
  },
  text: 'utf8',
  /** Марка машины лежит в графике, не в статике: `car_model` на 3086. */
  car: { page: 'graphics', offset: 3086 },
  track: { page: 'statics', offset: 136 },
  maxRpm: { page: 'physics', offset: 588, read: 'int' },
  physics: {
    gas: 4,
    brake: 8,
    fuel: 12,
    gear: 16,
    rpms: 20,
    steerAngle: 24,
    speedKmh: 28,
    wheelSlip: 56,
    wheelsPressure: 88,
    /** Остаток протектора, как у ACC: 0…1. */
    tyreWear: 120,
    tyreCoreTemperature: 152,
    /** Развал колёс, радианы [FL, FR, RL, RR]. На экран идёт в градусах. */
    camberRad: 168,
    brakeTemperature: 348,
    /** Физика AC Evo по началу страницы совпадает с ACC — поле то же. */
    pitLimiter: 248,
  },
  graphics: {
    completedLaps: 2384,
    position: 2388,
    currentTime: 188,
    lastTime: 2396,
    bestTime: 2400,
    /** Сектора в описании графики AC Evo нет — показывать нечего. */
    sector: null,
    progress: 1244,
    valid: { offset: 3121, read: 'u8' },
  },
  /** 2 — едем, 3 — пауза; 0 — выключено, 1 — повтор. */
  status: { offset: 4, live: [2, 3] },
  /**
   * Электроника AC Evo: `SMEvoElectronics` на 1872, четыре блока по 128 байт
   * (текущее, минимум, максимум, что можно менять). Поля однобайтовые,
   * тормозной баланс — float.
   *
   * Живьём (BMW M4 GT3 Evo, 15.11): TC 3 при диапазоне 0–12, ABS 4 при 0–10,
   * баланс 0.62 при 0.50–0.80. Карту двигателя игра не пишет вовсе (0 при
   * диапазоне 0–0), а HUD показывает «MAP 1» — у машины одна карта, поэтому
   * в ячейке 1, и это единственное поле, которое берётся не из памяти.
   */
  electronics: {
    map: { page: 'graphics', offset: 1884, read: 'i8', max: 2140, single: 1 },
    tc: { page: 'graphics', offset: 1872, read: 'i8' },
    tcCut: { page: 'graphics', offset: 1873, read: 'i8' },
    abs: { page: 'graphics', offset: 1874, read: 'i8' },
    brakeBias: { page: 'graphics', offset: 1880, read: 'float' },
  },
  /** Версии формата: по ним видно, что Kunos сдвинули раскладку. */
  versions: [
    { title: 'формат', offset: 0, length: 15 },
    { title: 'игра', offset: 15, length: 15 },
  ],
  /**
   * Пит-стоп: у AC Evo своё окно в `SMEvoPitInfo`, но его полей в описании нет,
   * поэтому показываем то, что лежит прямо в графике. Повреждения — по тем же
   * пяти зонам, что в ACC: начало страницы физики у обеих игр совпадает.
   */
  pit: {
    fuelPerLap: { page: 'graphics', offset: 1460, read: 'float' },
    lapsWithFuel: { page: 'graphics', offset: 1464, read: 'float' },
    inPitLane: { page: 'graphics', offset: 3120, read: 'u8' },
    inPit: { page: 'graphics', offset: 3119, read: 'u8' },
  },
  /**
   * Подвеска AC Evo: смещение ACC (680) не проверено, поэтому поля нет —
   * сервер отдаёт `null`, а экран прочерк. Выдумывать нули нельзя.
   */
  damage: 224,
  /** ACC пишет проценты; AC Evo делит ту же физику — считаем, что и здесь проценты. */
  damageScale: 100,
  /** Пятая «зона» и у ACC — максимум из первых четырёх, а не отдельная деталь. */
  damageZones: 4,
};

/**
 * Assetto Corsa Rally: те же страницы `acpmf_*`, что у ACC, но в статике
 * пишутся только машина, трасса и длина этапа (520), а `smVersion` пуст —
 * по этому и отличаем (см. `detectProfile`). Физика совпадает с ACC по
 * смещениям, кроме нулевых полей: износа, развала, повреждений, подвески.
 * Графика содержит только часы этапа, дистанцию и координаты, поэтому
 * круг читается отдельно (`readRallyLap`).
 */
const ACRALLY = {
  ...ACC,
  id: 'acrally',
  title: 'Assetto Corsa Rally',
  kind: 'rally',
  /** Отсечка в физике на 588 — тип в памяти не подтверждён, читаем оба. */
  maxRpm: { page: 'physics', offset: 588, read: 'auto' },
  physics: {
    gas: 4,
    brake: 8,
    fuel: 12,
    gear: 16,
    rpms: 20,
    steerAngle: 24,
    speedKmh: 28,
    wheelSlip: 56,
    wheelsPressure: 88,
    tyreCoreTemperature: 152,
    brakeTemperature: 348,
    pitLimiter: 248,
  },
  graphics: {
    ...ACC.graphics,
    deltaTime: null,
    deltaPositive: null,
    gapAhead: null,
    gapBehind: null,
    valid: null,
  },
  electronics: {
    tc: { page: 'physics', offset: 204, read: 'float' },
    abs: { page: 'physics', offset: 252, read: 'float' },
    brakeBias: { page: 'physics', offset: 564, read: 'float' },
  },
  pit: undefined,
  damage: undefined,
  damageZones: 0,
  suspension: undefined,
};

const GAMES = [ACC, ACEVO, AMS2];

const round = (value, digits) => Number(value.toFixed(digits));

/** Время круга: миллисекунды или `null`, если круга ещё не было. */
function lapOrNull(milliseconds) {
  return milliseconds === NO_LAP || milliseconds <= 0 ? null : milliseconds;
}

/** Значения одного замера: педали, скорость, обороты, колёса. */
function readCar(profile, physics) {
  const offset = profile.physics;
  const wheels = (start, digits, map = (value) => value) =>
    Array.from({ length: WHEEL_COUNT }, (_, index) =>
      round(map(physics.float(start + index * 4)), digits),
    );
  /** Поля, которого нет в профиле игры, — `null`, а не выдуманный ноль. */
  const fieldWheels = (start, digits, map) =>
    start === undefined ? null : wheels(start, digits, map);
  const damageOffset = profile.damage;

  return {
    gas: round(physics.float(offset.gas), 3),
    brake: round(physics.float(offset.brake), 3),
    steer: round(physics.float(offset.steerAngle), 3),
    speed: round(physics.float(offset.speedKmh), 1),
    gear: physics.int(offset.gear),
    rpm: physics.int(offset.rpms),
    fuel: round(physics.float(offset.fuel), 2),
    slip: wheels(offset.wheelSlip, 2),
    pressure: wheels(offset.wheelsPressure, 1),
    tyres: wheels(offset.tyreCoreTemperature, 1),
    /** Развал, градусы. Игра пишет радианы — переводим. */
    camber:
      offset.camberRad === undefined
        ? null
        : wheels(offset.camberRad, 1, (radians) => (radians * 180) / Math.PI),
    /**
     * Износ шины. Игра пишет остаток протектора: 1.0 у ACC, 100 у старого AC
     * (`wearScale`). Наружу идёт доля износа 0…1 — та же шкала, что у кузова.
     * Нет поля (AC Rally) — `null`: ноль из памяти значил бы «новая шина».
     */
    wear: fieldWheels(offset.tyreWear, 3, (remainingRaw) => {
      const remaining = remainingRaw / (profile.wearScale ?? 1);
      return clamp01(1 - remaining);
    }),
    brakeTemp: wheels(offset.brakeTemperature, 0, Math.round),
    pitLimiter: offset.pitLimiter === undefined ? false : physics.int(offset.pitLimiter) !== 0,
    /**
     * Зоны кузова. Игра пишет проценты 0…100 и выше (`damageScale` = 100):
     * лёгкий удар — 13, тяжёлый — 160. Делим на 100; всё, что после деления
     * выше единицы, — «в хлам»: зона не может быть разрушена на 160 %.
     * Отрицательное не трогаем: это мусор из смещения, экран даст прочерк.
     */
    damage:
      damageOffset === undefined
        ? [null, null, null, null, null]
        : Array.from({ length: DAMAGE_COUNT }, (_, index) => {
            if (index >= (profile.damageZones ?? DAMAGE_COUNT)) return null;

            const value = physics.float(damageOffset + index * 4) / (profile.damageScale ?? 1);

            return round(Math.min(1, value), 3);
          }),
    /**
     * Подвеска: перед лев., перед прав., зад лев., зад прав. У AC Evo поля
     * нет (смещение не проверено), поэтому `null`, а не четыре нуля.
     */
    suspension:
      profile.suspension === undefined
        ? null
        : Array.from({ length: WHEEL_COUNT }, (_, index) =>
            round(physics.float(profile.suspension + index * 4), 3),
          ),
  };
}

const clamp01 = (value) => Math.min(1, Math.max(0, value));

/**
 * Поле «круг зачтён». Пока оно ни разу не сказало «зачтён», считается
 * мёртвым и отдаёт `null`: ошибка в смещении читает чужой ноль, и тогда
 * время любого круга красилось бы красным.
 */
function readValidity(profile, graphics, gate) {
  const field = profile.graphics.valid;
  const value = field.read === 'u8' ? graphics.u8(field.offset) : graphics.int(field.offset);

  if (value === 1) {
    if (!gate.alive) gate.justOpened = true;
    gate.alive = true;
    return true;
  }

  if (!gate.alive) return null;
  return value === 0 ? false : null;
}

/** Дельта текущего круга, как её отдаёт игра. `null` — поля нет или эталона. */
function readDelta(profile, graphics) {
  const offset = profile.graphics;
  if (!offset.deltaTime) return null;

  const magnitude = graphics.int(offset.deltaTime.offset);
  const positive = graphics.int(offset.deltaPositive.offset);

  if (magnitude <= 0) return null;

  return positive !== 0 ? magnitude : -magnitude;
}

/**
 * Отставание до машины впереди/позади, мс. `null` — поля нет (не ACC), машины
 * с этой стороны нет (0) или значение мусорное (больше часа). Смещения 1580/1584
 * — кандидат, проверяется живым заездом; валидация держит строго.
 */
function readGap(profile, graphics) {
  const offset = profile.graphics;
  if (!graphics || !offset.gapAhead) return null;

  const read = (field) => {
    const value = graphics.int(field.offset);
    return value > 0 && value < 3_600_000 ? value : null;
  };

  return { ahead: read(offset.gapAhead), behind: read(offset.gapBehind) };
}

/** Круги: времена, счётчик, позиция, положение на трассе, зачёт, дельта. */
function readLap(profile, graphics, gate) {
  if (!graphics) return null;

  const offset = profile.graphics;

  return {
    current: lapOrNull(graphics.int(offset.currentTime)),
    last: lapOrNull(graphics.int(offset.lastTime)),
    best: lapOrNull(graphics.int(offset.bestTime)),
    count: graphics.int(offset.completedLaps),
    position: graphics.int(offset.position),
    sector: offset.sector === null ? null : graphics.int(offset.sector),
    progress: round(graphics.float(offset.progress), 4),
    valid: readValidity(profile, graphics, gate),
    delta: readDelta(profile, graphics),
  };
}

/** Отсечка, об/мин. `null` — игра ещё не заполнила поле. */
function readMaxRpm(profile, pages) {
  const source = profile.maxRpm;
  const page = pages[source.page];
  if (!page) return null;

  if (source.read === 'auto') {
    const asFloat = page.float(source.offset);
    if (Number.isFinite(asFloat) && asFloat > 500 && asFloat < 30_000) {
      return Math.round(asFloat);
    }

    const asInt = page.int(source.offset);
    return asInt > 500 && asInt < 30_000 ? asInt : null;
  }

  const value = source.read === 'float' ? page.float(source.offset) : page.int(source.offset);
  return value > 0 ? value : null;
}

/** Одно поле по описанию из таблицы: страница, смещение, тип. */
function readField(pages, field) {
  const page = pages[field.page];
  if (!page) return null;

  // `max` — верхняя граница настройки, которую игра отдаёт рядом. Нулевая
  // верхняя граница значит «игра эту настройку не пишет»: тогда `single`
  // (значение для машины без выбора, как его показывает HUD) или прочерк.
  if (field.max !== undefined && page.i8(field.max) <= 0) return field.single ?? null;

  if (field.read === 'float') return page.float(field.offset);
  if (field.read === 'i8') return page.i8(field.offset);
  return page.int(field.offset);
}

/**
 * Электроника на руле: карта двигателя, TC, TC cut, ABS, тормозной баланс.
 * `null` в отдельном поле — игра этого не отдаёт или страница ещё не открыта.
 */
function readElectronics(profile, pages) {
  const fields = profile.electronics;
  if (!fields) return null;

  /** Поля, которого у игры нет, — прочерк, а не чтение по чужому смещению. */
  const read = (key) => (fields[key] ? readField(pages, fields[key]) : null);

  /**
   * Настройка на руле — небольшое неотрицательное целое (TC 0–12, ABS 0–10,
   * карта 1–8). Всё вне этого — мусор из чужого смещения: у старого AC
   * страницы короче, и на месте полей ACC лежат произвольные байты.
   */
  const setting = (key) => {
    const value = read(key);
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 20) {
      return null;
    }

    const rounded = Math.round(value);
    // AC Rally пишет TC/ABS float-ом (3.0) — принимаем только целые уровни.
    return Math.abs(value - rounded) < 0.01 ? rounded : null;
  };

  const bias = read('brakeBias');

  return {
    map: setting('map'),
    tc: setting('tc'),
    tcCut: setting('tcCut'),
    abs: setting('abs'),
    /**
     * float32 в памяти: 52.4 приходит как 52.4000015, округляем до тысячных.
     * Ноль — не «баланс 0 %» (так машина не тормозит), а незаполненная физика
     * в гараже: тогда прочерк, а не выдуманное значение.
     */
    brakeBias: bias === null || bias <= 0 ? null : round(bias, 3),
  };
}

/**
 * Пит-стоп: состояние, а не план. `null` — игра этого не отдаёт или страница
 * ещё не открыта. План из меню (сколько долить, давления, колодки) в общую
 * память не пишется вовсе, поэтому его здесь нет и выдумывать нечего.
 */
function readPit(profile, pages) {
  const fields = profile.pit;
  if (!fields) return null;

  const pit = {};

  for (const [key, field] of Object.entries(fields)) {
    const page = pages[field.page];

    if (!page) {
      pit[key] = null;
    } else if (field.read === 'text') {
      pit[key] = page.text(field.offset, NAME_LENGTH).trim() || null;
    } else if (field.read === 'float') {
      pit[key] = round(page.float(field.offset), 2);
    } else if (field.read === 'u8') {
      pit[key] = page.u8(field.offset) === 1;
    } else {
      pit[key] = page.int(field.offset);
    }
  }

  // Поля, которого у игры нет, не должно быть и в сообщении: у AC нет окна
  // пита и счётчика обязательных питов, но телефон ждёт одинаковый набор.
  for (const key of [
    'fuelPerLap',
    'lapsWithFuel',
    'pitWindowStart',
    'pitWindowEnd',
    'mandatoryLeft',
    'inPitLane',
    'inPit',
    'compound',
  ]) {
    if (!(key in pit)) pit[key] = null;
  }

  // Нули вместо значений — «поле не заполнено»: пит-окна в практике нет,
  // расход на круг до первого круга неизвестен. Показывать «круг 0» нельзя.
  for (const key of ['fuelPerLap', 'lapsWithFuel', 'pitWindowStart', 'pitWindowEnd']) {
    if (typeof pit[key] === 'number' && pit[key] <= 0) pit[key] = null;
  }

  // Правдоподобие. В старом AC страницы короче, и на месте полей ACC лежат
  // чужие байты: окно пита из трёх тысяч кругов или флаг «в боксе» со
  // значением 42 — это мусор. Такое отдаём прочерком, а не фактом.
  const lapNumber = (value) =>
    typeof value === 'number' && value >= 1 && value <= 200 ? value : null;

  pit.pitWindowStart = lapNumber(pit.pitWindowStart);
  pit.pitWindowEnd = lapNumber(pit.pitWindowEnd);

  pit.mandatoryLeft =
    typeof pit.mandatoryLeft === 'number' && pit.mandatoryLeft >= 0 && pit.mandatoryLeft <= 20
      ? pit.mandatoryLeft
      : null;

  if (typeof pit.fuelPerLap === 'number' && pit.fuelPerLap > 100) pit.fuelPerLap = null;
  if (typeof pit.lapsWithFuel === 'number' && pit.lapsWithFuel > 100) pit.lapsWithFuel = null;

  // Шина ACC — короткая латинская строка («dry»). Мусор из чужих байтов
  // в это не попадает.
  if (typeof pit.compound === 'string' && !/^[A-Za-z][A-Za-z0-9 ._-]{0,23}$/.test(pit.compound)) {
    pit.compound = null;
  }

  // ACC отдаёт флаги числом, AC Evo байтом — наружу оба идут булевым.
  for (const key of ['inPitLane', 'inPit']) {
    if (typeof pit[key] === 'number') {
      pit[key] = pit[key] === 0 ? false : pit[key] === 1 ? true : null;
    }
  }

  // У AC Evo части полей нет вовсе: наружу всё равно идёт одинаковый набор,
  // чтобы приложение не различало игры по наличию ключа.
  for (const key of [
    'fuelPerLap',
    'lapsWithFuel',
    'pitWindowStart',
    'pitWindowEnd',
    'mandatoryLeft',
    'inPitLane',
    'inPit',
    'compound',
  ]) {
    if (pit[key] === undefined) pit[key] = null;
  }

  return pit;
}

/** Марка машины или трасса. Пустая строка — страница ещё не открыта. */
function readName(profile, pages, key) {
  const source = profile[key];
  const page = pages[source.page];
  if (!page) return '';

  const length = source.length ?? NAME_LENGTH;
  const first = page.text(source.offset, length);
  if (source.secondOffset === undefined) return first;

  const second = page.text(source.secondOffset, length);
  return [first.trim(), second.trim()].filter(Boolean).join(' - ');
}

/**
 * Есть ли замер. ACC в гараже держит страницу и пишет нули, поэтому нули
 * по топливу, оборотам и скорости — это «данных нет». AC Evo сообщает
 * состояние само (2 — едем, 3 — пауза), но проверка по значениям остаётся:
 * если состояние прочиталось мусором, замер всё равно не потеряется.
 */
function isLive(profile, car, graphics) {
  const byValues = car.fuel > 0 || car.rpm > 0 || car.speed > 0;

  if (!profile.status || !graphics) return byValues;

  const status = graphics.int(profile.status.offset);
  return profile.status.live.includes(status) || byValues;
}

/**
 * ACC и AC делят имена страниц, поэтому игру различаем по версии формата:
 * старый AC (1.16) пишет `smVersion` 1.7, ACC — 1.8.x. `null` — ещё не
 * прочитали статику или формат ACC.
 */
function detectProfile(pages) {
  const statics = pages.statics;
  if (!statics) return null;

  const version = statics.text(0, 8).trim();
  if (version === AC_FORMAT) return AC;

  // AC Rally держит ту же статику, но `smVersion` пуст: заполнены только
  // машина, трасса и длина этапа (520, метры). ACC всегда пишет версию.
  if (version === '') {
    const stageLength = statics.float(520);
    if (stageLength > 0 && stageLength < 200_000) return ACRALLY;
  }

  return null;
}

/**
 * Поправка приборки к тормозному балансу по модели машины. В физике лежит
 * сырое значение, а машина показывает его со своим смещением — Appendix 4
 * («brakeBias», колонка «Dash Offset») документации ACC 1.8.12.
 *
 * Проверено на BMW M4 GT3: в памяти 0.655, на приборке 51.5 — смещение −14.
 * Неизвестная модель (мод, новая машина) остаётся без числа: показывать сырое
 * значение без поправки значит врать на десяток процентов.
 */
const BRAKE_BIAS_OFFSET = {
  /* GT3 2018 */
  amr_v12_vantage_gt3: -7,
  audi_r8_lms: -14,
  bentley_continental_gt3_2016: -7,
  bentley_continental_gt3_2018: -7,
  bmw_m6_gt3: -15,
  jaguar_g3: -7,
  ferrari_488_gt3: -17,
  honda_nsx_gt3: -14,
  lamborghini_gallardo_rex: -14,
  lamborghini_huracan_gt3: -14,
  lamborghini_huracan_st: -14,
  lexus_rc_f_gt3: -14,
  mclaren_650s_gt3: -17,
  mercedes_amg_gt3: -14,
  nissan_gt_r_gt3_2017: -15,
  nissan_gt_r_gt3_2018: -15,
  porsche_991_gt3_r: -21,
  porsche_991ii_gt3_cup: -5,
  /* GT3 2019 */
  amr_v8_vantage_gt3: -7,
  audi_r8_lms_evo: -14,
  honda_nsx_gt3_evo: -14,
  lamborghini_huracan_gt3_evo: -14,
  mclaren_720s_gt3: -17,
  porsche_991ii_gt3_r: -21,
  /* GT4 */
  alpine_a110_gt4: -15,
  amr_v8_vantage_gt4: -20,
  audi_r8_gt4: -15,
  bmw_m4_gt4: -22,
  chevrolet_camaro_gt4r: -18,
  ginetta_g55_gt4: -18,
  ktm_xbow_gt4: -20,
  maserati_mc_gt4: -15,
  mclaren_570s_gt4: -9,
  mercedes_amg_gt4: -20,
  porsche_718_cayman_gt4_mr: -20,
  /* GT3 2020 */
  ferrari_488_gt3_evo: -17,
  mercedes_amg_gt3_evo: -14,
  /* GT3 2021 */
  bmw_m4_gt3: -14,
  /* Challengers 2022 */
  audi_r8_lms_evo_ii: -14,
  bmw_m2_cs_racing: -17,
  ferrari_488_challenge_evo: -13,
  lamborghini_huracan_st_evo2: -14,
  porsche_992_gt3_cup: -5,
};

/**
 * Сырой баланс из физики (0…1) → число на приборке машины.
 * `null` — модели нет в таблице: лучше прочерк, чем число не с той шкалы.
 */
function displayBrakeBias(value, carModel) {
  if (value === null || value === undefined || !(value > 0)) return null;

  const offset = BRAKE_BIAS_OFFSET[carModel];
  if (offset === undefined) return null;

  return Math.min(1, Math.max(0.01, round(value + offset / 100, 3)));
}

module.exports = {
  GAMES,
  ACC,
  AC,
  ACEVO,
  ACRALLY,
  AMS2,
  AC_FORMAT,
  NAME_LENGTH,
  detectProfile,
  displayBrakeBias,
  readCar,
  readElectronics,
  readGap,
  readLap,
  readMaxRpm,
  readName,
  readPit,
  isLive,
};
