/**
 * Телеметрия из игры: типы, разбор адреса сервера и форматирование цифр.
 * Всё, что здесь есть, — либо пришло из игры, либо пустое; выдуманных
 * значений экран не показывает.
 */

/** Круг: времена, номер, позиция. `null` вместо времени — круга ещё не было. */
export type LapSample = {
  current: number | null;
  last: number | null;
  best: number | null;
  /** Пройдено кругов. `null` — игра не считает круги (этап AC Rally). */
  count: number | null;
  position: number;
  /** Сектор. `null` — игра его не отдаёт (AC Evo в описании графики его не имеет). */
  sector: number | null;
  /** Положение по трассе от 0 до 1 — по нему сравниваются круги. */
  progress: number;
  /**
   * Зачтён ли текущий круг. `null` — игра этого ещё не сообщила: поле в
   * shared memory пока не сверено, поэтому экран не красит время наугад.
   */
  valid: boolean | null;
  /**
   * Дельта текущего круга к лучшему, мс, как её считает сама игра.
   * `null` — эталона нет или игра поле не отдаёт (AC, AC Evo).
   */
  delta: number | null;
};

/** Настройки электроники: то, что водитель крутит на руле. */
export type Electronics = {
  /** Карта двигателя, ступень (в ACC это `EngineMap`). */
  map: number | null;
  /** Тяга-контроль (`TC`). */
  tc: number | null;
  /** Отсечка тяга-контроля (`TC cut`). */
  tcCut: number | null;
  /** ABS. */
  abs: number | null;
  /** Тормозной баланс (`BB`). */
  brakeBias: number | null;
};

/** Отставание до машины впереди и позади, мс. */
export type Gap = {
  /** До машины впереди, мс. `null` — нет машины или поля нет. */
  ahead: number | null;
  /** До машины позади, мс. */
  behind: number | null;
};

/** Один замер из `server/telemetry-server.cjs`. */
export type Sample = {  gas: number;
  brake: number;
  /**
   * Руль в радианах (ACC/AC/AC Evo/AC Rally). `null` — игра отдаёт только
   * нормированный поворот (AMS2), градусов из него не получить.
   */
  steer: number | null;
  speed: number;
  gear: number;
  rpm: number;
  fuel: number;
  /** Отсечка машины, об/мин. null — статика ещё не прочитана. */
  maxRpm: number | null;
  /** Скольжение колёс, 4 значения. */
  slip: number[];
  /** Давления в шинах, psi, 4 значения. */
  pressure: number[];
  /** Температура шин, °C, 4 значения. */
  tyres: number[];
  /**
   * Развал колёс, градусы, 4 значения (перед лев., перед прав., зад лев., зад прав.).
   * `null` — игра поля не отдаёт (AMS2, AC Rally).
   */
  camber: Array<number | null> | null;
  /**
   * Износ протектора, 4 значения, 0 — новая, 1 — стёрта. Игра пишет остаток,
   * сервер переводит его в износ, чтобы шкала совпадала с кузовом.
   * `null` — поля нет в памяти игры (AC Rally).
   */
  wear: Array<number | null> | null;
  /** Температура тормозных дисков, °C, 4 значения. */
  brakeTemp: number[];
  /** Ограничитель скорости в пит-лейне включён. */
  pitLimiter: boolean;
  /**
   * Зоны кузова: 0 — целая, 1 — разбита в хлам. Перед, зад, лево, право,
   * центр. `null` в зоне — игра её не отдаёт (у старого AC нет центра).
   */
  damage: Array<number | null>;
  /**
   * Подвеска по колёсам: перед лев., перед прав., зад лев., зад прав.
   * `null` — игра этого поля не отдаёт (AC Evo пока не проверен).
   */
  suspension: number[] | null;
  /** Круг из `acpmf_graphics`; null — страница недоступна. */
  lap: LapSample | null;
  /** Электроника; null — игра этих полей не отдаёт. */
  electronics: Electronics | null;
  /** Отставание до машин впереди/позади; null — игра не отдаёт. */
  gap: Gap | null;
};

/**
 * Состояние пита из игры. План из меню (сколько долить, давления, колодки)
 * в общую память не пишется, поэтому здесь только факты: окно, обязательные
 * питы, флаг «в пит-лейне», шина, расход на круг.
 */
export type Pit = {
  fuelPerLap: number | null;
  /** AC Evo считает сам, сколько кругов хватит топлива; ACC такого поля не отдаёт. */
  lapsWithFuel?: number | null;
  pitWindowStart: number | null;
  pitWindowEnd: number | null;
  mandatoryLeft: number | null;
  inPitLane: boolean | null;
  inPit: boolean | null;
  compound: string | null;
};

/**
 * Один соперник из Broadcasting API ACC. Отрыва до лидера в протоколе нет,
 * поэтому вкладка показывает позицию, круги, последний круг и дельту.
 */
export type Rival = {
  /** Внутренний id машины из Broadcasting — уникальный ключ строки. */
  id: number;
  /** Позиция в заезде; 0 — игра её ещё не отдала. */
  position: number;
  /** Номер на борту машины. */
  number: number;
  /** Короткое имя текущего пилота. */
  name: string;
  /** Пройдено кругов. */
  laps: number;
  /** Последний круг, мс. `null` — круга ещё не было. */
  lastLap: number | null;
  /** Отставание от лидера по последнему кругу, мс. У лидера — null. */
  gapToLeader: number | null;
  /** Дельта к своему лучшему кругу, мс. `null` — её ещё нет. */
  delta: number | null;
  /** Машина сейчас в пит-лейне. */
  inPit: boolean;
};

/**
 * Сообщение сервера.
 *
 * `sample` пустой, когда машина в гараже или маппинга ещё нет: педали и
 * скорость там нули, показывать их нельзя. `electronics` и `pit` идут отдельно
 * и без этого условия — игра отдаёт их и в гараже, это реальные значения.
 */
export type Snapshot = {
  live: boolean;
  t: number;
  /** `acc`, `ac`, `acevo`, `acrally`, `ams2` или `fake`; null — сервер игру не нашёл. */
  game?: string | null;
  sample: Sample | null;
  electronics?: Electronics | null;
  pit?: Pit | null;
  /** Соперники из Broadcasting API; пусто, когда игра его не отдаёт. */
  rivals?: Rival[] | null;
};

/** Состояние связи с ПК. */
export type Link = 'offline' | 'connecting' | 'live';

export const TELEMETRY_PORT = 8088;

/**
 * Адрес сервера телеметрии.
 *
 * Порядок: явная настройка → адрес, с которого приложение получило бандл
 * (в Expo Go это адрес ПК), → адрес из манифеста Expo, → localhost.
 * Второй и третий источники расходятся между версиями Expo Go, поэтому
 * берём хост, а не готовую ссылку: порт всегда наш.
 */
export function resolveTelemetryUrl(
  override?: string | null,
  scriptUrl?: string | null,
  hostUri?: string | null,
): string {
  const explicit = override?.trim();
  if (explicit) return explicit;

  const fromScript = scriptUrl?.match(/^[a-z]+:\/\/([^/:?]+)/i)?.[1];
  if (fromScript) return `ws://${fromScript}:${TELEMETRY_PORT}`;

  const fromManifest = hostUri?.trim().match(/^([^/:]+)/)?.[1];
  if (fromManifest) return `ws://${fromManifest}:${TELEMETRY_PORT}`;

  return `ws://localhost:${TELEMETRY_PORT}`;
}

/**
 * Передача. В памяти ACC нумерация сдвинута на единицу: 0 — задний ход,
 * 1 — нейтраль, 2 — первая. Проверено на телефоне: в игре 1, в памяти 2.
 */
export function formatGear(gear: number): string {
  if (!Number.isFinite(gear) || gear <= 0) return 'R';
  if (gear === 1) return 'N';
  return String(gear - 1);
}

/** Скорость без десятых: на приборке они мигают и мешают читать. */
export function formatSpeed(speed: number): string {
  return String(Math.round(Math.abs(speed)));
}

/** Обороты с пробелом между тысячами: 6914 → 6 914. */
export function formatRpm(rpm: number): string {
  return String(Math.round(rpm)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/** Угол руля в градусах со знаком: в памяти он в радианах. `null` — прочерк. */
export function formatSteer(steer: number | null | undefined): string | undefined {
  if (steer === null || steer === undefined || !Number.isFinite(steer)) return undefined;

  const degrees = Math.round((steer * 180) / Math.PI);
  return degrees > 0 ? `+${degrees}` : String(degrees);
}

/** Топливо с одним знаком: литры, точнее на пите не нужно. */
export function formatFuel(fuel: number): string {
  return fuel.toFixed(1);
}

/** Нажатие педали в процентах. */
export function formatPercent(value: number): string {
  return String(Math.round(value * 100));
}

/**
 * Тормозной баланс. ACC пишет долю (0.524), AC Evo — проценты (52.4);
 * доля переводится в проценты, иначе на приборке было бы «0.5» вместо «52.4».
 */
export function formatBrakeBias(value: number): string {
  const percent = value > 0 && value <= 1 ? value * 100 : value;

  return `${percent.toFixed(1)}%`;
}

/**
 * Время круга: миллисекунды в «1:45.321». `undefined` — круга ещё не было,
 * и экран покажет прочерк, а не 0:00.000.
 */
export function formatLapTime(milliseconds: number | null): string | undefined {
  if (milliseconds === null || !Number.isFinite(milliseconds)) return undefined;
  // 0 и сентинел ACC/Broadcasting (2147483647, «круга нет») — прочерк.
  if (milliseconds <= 0 || milliseconds > 3_600_000) return undefined;

  const total = Math.round(milliseconds);
  const minutes = Math.floor(total / 60000);
  const seconds = Math.floor((total % 60000) / 1000);
  const rest = total % 1000;

  return `${minutes}:${String(seconds).padStart(2, '0')}.${String(rest).padStart(3, '0')}`;
}

/** С какой доли отсечки начинают зажигаться лампы. */
const SHIFT_START = 0.75;

/** Доля отсечки, на которой зажжены все лампы: это и есть точка переключения. */
const SHIFT_END = 0.97;

/**
 * Сколько сегментов shift light зажечь. Без отсечки — ни одного: зажигать
 * лампы «примерно» значит подсказывать переключение не там.
 */
export function shiftLit(
  rpm: number,
  maxRpm: number | null,
  leds: number,
): number {
  if (leds <= 0) return 0;
  if (!maxRpm || maxRpm <= 0) return 0;
  if (!Number.isFinite(rpm) || rpm <= 0) return 0;

  const fraction = rpm / maxRpm;
  if (fraction <= SHIFT_START) return 0;
  if (fraction >= SHIFT_END) return leds;

  const lit = Math.ceil(
    ((fraction - SHIFT_START) / (SHIFT_END - SHIFT_START)) * leds,
  );

  return Math.max(1, Math.min(leds, lit));
}

/** Насколько прогрета деталь — шина или тормозной диск. */
export type TempState = 'cold' | 'ok' | 'hot';

/**
 * Границы рабочего окна для слика GT3, °C. Взяты по HUD ACC: ниже 70 шина
 * холодная и не держит, выше 90 перегрета и поплывёт. Это не измерение,
 * а порог для цвета — цифра на экране всегда настоящая.
 */
export const TYRE_COLD_BELOW = 70;
export const TYRE_HOT_ABOVE = 90;

/** Состояние шины по температуре. `null` — температуры нет. */
export function tyreState(temperature: number | undefined): TempState | null {
  if (temperature === undefined) return null;
  if (!Number.isFinite(temperature) || temperature <= 0) return null;
  if (temperature < TYRE_COLD_BELOW) return 'cold';
  if (temperature > TYRE_HOT_ABOVE) return 'hot';
  return 'ok';
}

/** Температура шины как в HUD: одно значение, один знак после точки. */
export function formatTyreTemperature(value: number | undefined): string | undefined {
  if (value === undefined || !Number.isFinite(value)) return undefined;
  return value.toFixed(1);
}

/** Давление шины: `25.5psi` — число и единица без пробела, как в HUD. */
export function formatTyrePressure(value: number | undefined): string | undefined {
  if (value === undefined || !Number.isFinite(value)) return undefined;
  return `${value.toFixed(1)}psi`;
}

/**
 * Заполнение полосы шины: 20 °C — пусто, 120 °C — полная. Полоса нужна,
 * чтобы прогрев было видно боковым зрением, не читая цифру.
 */
export function tyreFill(temperature: number | undefined): number {
  if (temperature === undefined) return 0;
  if (!Number.isFinite(temperature)) return 0;

  const share = (temperature - 20) / 100;

  return Math.max(0, Math.min(1, share));
}

/**
 * Границы рабочего окна тормозных дисков, °C. Ниже 200 диск холодный и
 * держит слабее, выше 550 перегрет и поплывёт. Порог для цвета, не
 * измерение: цифра на экране — то, что отдаёт игра.
 */
export const BRAKE_COLD_BELOW = 200;
export const BRAKE_HOT_ABOVE = 550;

/** Что выше — уже не температура диска, а мусор из смещения. */
const BRAKE_SANE_MAX = 1500;

/** Состояние тормозного диска по температуре. */
export function brakeState(temperature: number | undefined): TempState | null {
  if (temperature === undefined) return null;
  if (!Number.isFinite(temperature) || temperature <= 0) return null;
  if (temperature > BRAKE_SANE_MAX) return null;
  if (temperature < BRAKE_COLD_BELOW) return 'cold';
  if (temperature > BRAKE_HOT_ABOVE) return 'hot';
  return 'ok';
}

/**
 * Четыре зоны кузова в том порядке, в каком их отдаёт игра. Смещение 224
 * в физике, сразу после `cgHeight`; ACC, AC и AC Evo кладут сюда одно и то же.
 * Пятого float в памяти нет: игра пишет туда максимум из первых четырёх
 * (удар в нос — одинаковые числа в «переде» и в пятом), поэтому «Центра»
 * в списке нет — иначе он всегда дублировал бы худшую зону.
 */
export const DAMAGE_ZONES = ['Перед', 'Зад', 'Лево', 'Право'] as const;

/** Порядок колёс в памяти: перед лев., перед прав., зад лев., зад прав. */
export const WHEEL_ZONES = ['Перед лев.', 'Перед прав.', 'Зад лев.', 'Зад прав.'] as const;

/** Порог для цвета: до 10 % — царапина, до 40 % — помято, дальше — разбито. */
export const DAMAGE_LIGHT_ABOVE = 0.1;
export const DAMAGE_HEAVY_ABOVE = 0.4;

export type DamageState = 'clean' | 'light' | 'heavy';

/** Состояние зоны кузова или колеса. `null` — значения нет или это мусор. */
export function damageState(value: number | null | undefined): DamageState | null {
  if (value === null || value === undefined) return null;
  if (!Number.isFinite(value) || value < 0 || value > 1) return null;
  if (value <= DAMAGE_LIGHT_ABOVE) return 'clean';
  if (value <= DAMAGE_HEAVY_ABOVE) return 'light';
  return 'heavy';
}

/** Заполнение полосы зоны: доля повреждения как есть, 0…1. */
export function damageFill(value: number | null | undefined): number {
  if (value === null || value === undefined || !Number.isFinite(value)) return 0;

  return Math.max(0, Math.min(1, value));
}

/** Повреждение в процентах: 0.12 → «12 %». */
export function formatDamage(value: number | null | undefined): string | undefined {
  if (damageState(value) === null) return undefined;

  return `${Math.round(damageFill(value) * 100)} %`;
}

/**
 * Износ шины в процентах: 0.12 → «12 %». Ноль здесь настоящий — новая шина,
 * поэтому он показывается, а не превращается в прочерк.
 */
export function formatWear(value: number | null | undefined): string | undefined {
  if (value === null || value === undefined || !Number.isFinite(value)) return undefined;
  if (value < 0 || value > 1) return undefined;

  return `${Math.round(value * 100)} %`;
}

/**
 * Дельта круга: `+0.41` — отставание, `-0.41` — выигрыш. `undefined` — * эталона ещё нет, и показывать ноль было бы враньём.
 */
export function formatDelta(milliseconds: number | null): string | undefined {
  if (milliseconds === null || !Number.isFinite(milliseconds)) return undefined;

  const seconds = milliseconds / 1000;
  const sign = seconds < 0 ? '-' : '+';

  return `${sign}${Math.abs(seconds).toFixed(2)}`;
}

/**
 * Отставание в мс → секунды с одним знаком: `1.2`. `undefined` — машины с этой
 * стороны нет или поле не отдано.
 */
export function formatGap(milliseconds: number | null): string | undefined {
  if (milliseconds === null || !Number.isFinite(milliseconds) || milliseconds <= 0) {
    return undefined;
  }

  return (milliseconds / 1000).toFixed(1);
}

/**
 * Отставание от лидера по последнему кругу: `+4.235`. `undefined` — у лидера
 * отставания нет, или круга ещё не поставили.
 */
export function formatGapToLeader(milliseconds: number | null): string | undefined {
  if (milliseconds === null || !Number.isFinite(milliseconds) || milliseconds <= 0) {
    return undefined;
  }

  return `+${(milliseconds / 1000).toFixed(3)}`;
}
