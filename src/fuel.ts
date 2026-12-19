/**
 * Расчёт топлива. Чистые функции, без React и без телефона.
 *
 * Задача модуля — ответить на один вопрос: «сколько литров долить»,
 * а не «показать двадцать цифр». Всё остальное — подробности в ответе.
 *
 * Модель согласована 2026-11-09:
 *   FPL    = медиана чистых кругов (выбросы ±15 % отброшены)
 *   L_rem  = L_total - L_done  или  ceil(T_session / T_lap) + 1
 *   F_need = (L_rem + резерв) * FPL
 *   F_add  = clamp(ceil0.1(F_need - F_now), 0, C_tank - F_now)
 */

/** Меньше трёх кругов — медиана не медиана, цифра грубая. */
export const MIN_CLEAN_LAPS = 3;

/** Круг, отличающийся от медианы больше чем на 15 %, считается выбросом. */
export const OUTLIER_SHARE = 0.15;

/** Круг «на всякий случай» сверху расчёта. */
export const RESERVE_LAPS = 1;

export type FuelPerLap = {
  /** Расход, л на круг. */
  value: number;
  /** Сколько кругов осталось после отбраковки выбросов. */
  kept: number;
  /** Сколько кругов выброшено. */
  dropped: number;
  /** `median` — данных хватило на медиану, `rough` — считали по среднему. */
  confidence: 'median' | 'rough';
};

export type FuelPlanInput = {
  /** Расход по кругам, л. Пит-круги и выезды сюда не попадают — их отсекает вызывающий код. */
  fuelPerLapSamples: readonly number[];
  fuelNow: number | null;
  tankCapacity: number | null;
  lapsDone?: number | null;
  lapsTotal?: number | null;
  sessionSeconds?: number | null;
  lapTimeSeconds?: number | null;
  reserveLaps?: number;
};

export type FuelPlan =
  | {
      ok: false;
      reason: 'no-samples' | 'no-tank' | 'no-distance' | 'no-lap-time' | 'no-time-left';
    }
  | {
      ok: true;
      fuelPerLap: number;
      confidence: 'median' | 'rough';
      cleanLaps: number;
      droppedLaps: number;
      lapsRemaining: number;
      reserveLaps: number;
      /** Сколько нужно иметь в баке к финишу, л (без округления). */
      fuelNeeded: number;
      /** Сколько долить, л. Округлено вверх до 0,1 и ограничено баком. */
      fuelToAdd: number;
      /** Сколько кругов проедет на том, что уже в баке. */
      lapsOnBoard: number;
      /** Запас сверх расчёта, л. Положительный — излишек, отрицательный — нехватка. */
      surplus: number;
      /**
       * `ok` — топлива хватает до финиша, `tight` — не хватает не больше круга,
       * `short` — не хватает больше круга, темпом это не вытянуть.
       */
      status: 'ok' | 'tight' | 'short';
      /** `two-stops` — топлива в бак не хватит до финиша одним питом. */
      warning: 'two-stops' | null;
    };

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

/** Округление вверх до 0,1 л. `1e-9` гасит хвосты вида 279.99999999996. */
function ceil1(x: number): number {
  // Math.max отсекает -0: иначе на экране появляется «-0 л».
  return Math.max(0, Math.ceil(x * 10 - 1e-9) / 10);
}

function round1(x: number): number {
  return Math.round(x * 10) / 10;
}

/**
 * Расход на круг по замерам. Медиана, если кругов хватает,
 * иначе честное среднее с пометкой «грубо».
 */
export function fuelPerLapFromSamples(
  samples: readonly number[],
): FuelPerLap | null {
  const clean = samples.filter((v) => Number.isFinite(v) && v > 0);
  if (clean.length === 0) return null;

  if (clean.length < MIN_CLEAN_LAPS) {
    const sum = clean.reduce((acc, v) => acc + v, 0);
    return {
      value: sum / clean.length,
      kept: clean.length,
      dropped: 0,
      confidence: 'rough',
    };
  }

  const base = median(clean);
  const low = base * (1 - OUTLIER_SHARE);
  const high = base * (1 + OUTLIER_SHARE);
  const kept = clean.filter((v) => v >= low && v <= high);

  // Отбраковка съела слишком много — значит разброс настоящий, верим медиане.
  if (kept.length < MIN_CLEAN_LAPS) {
    return {
      value: base,
      kept: clean.length,
      dropped: 0,
      confidence: 'rough',
    };
  }

  return {
    value: median(kept),
    kept: kept.length,
    dropped: clean.length - kept.length,
    confidence: 'median',
  };
}

/** Сколько кругов осталось: по дистанции или по времени, что задано. */
export function lapsRemaining(
  input: Pick<
    FuelPlanInput,
    'lapsDone' | 'lapsTotal' | 'sessionSeconds' | 'lapTimeSeconds'
  >,
): number | null {
  const { lapsDone, lapsTotal, sessionSeconds, lapTimeSeconds } = input;

  if (typeof lapsTotal === 'number' && typeof lapsDone === 'number') {
    return Math.max(0, Math.ceil(lapsTotal) - Math.max(0, Math.floor(lapsDone)));
  }

  if (
    typeof sessionSeconds === 'number' &&
    typeof lapTimeSeconds === 'number' &&
    lapTimeSeconds > 0 &&
    sessionSeconds > 0
  ) {
    // +1 круг: флаг падает в середине круга, и этот круг тоже надо проехать.
    return Math.ceil(sessionSeconds / lapTimeSeconds) + 1;
  }

  return null;
}

export function planFuel(input: FuelPlanInput): FuelPlan {
  const perLap = fuelPerLapFromSamples(input.fuelPerLapSamples);
  if (!perLap) return { ok: false, reason: 'no-samples' };

  const tank = input.tankCapacity;
  if (typeof tank !== 'number' || !Number.isFinite(tank) || tank <= 0) {
    return { ok: false, reason: 'no-tank' };
  }

  const left = lapsRemaining(input);
  if (left === null) {
    if (typeof input.sessionSeconds === 'number' && input.sessionSeconds <= 0) {
      return { ok: false, reason: 'no-time-left' };
    }
    const byTime =
      typeof input.sessionSeconds === 'number' && input.sessionSeconds > 0;
    return { ok: false, reason: byTime ? 'no-lap-time' : 'no-distance' };
  }

  const fuelNow =
    typeof input.fuelNow === 'number' && Number.isFinite(input.fuelNow)
      ? Math.max(0, Math.min(input.fuelNow, tank))
      : 0;

  const reserve = Math.max(0, input.reserveLaps ?? RESERVE_LAPS);
  const fuelNeeded = (left + reserve) * perLap.value;

  const space = Math.max(0, tank - fuelNow);
  const fuelToAdd = Math.min(ceil1(Math.max(0, fuelNeeded - fuelNow)), round1(space));

  // Нехватку меньше круга ещё можно отыграть темпом и экономией, больше — нет.
  const surplus = fuelNow - fuelNeeded;
  const status: 'ok' | 'tight' | 'short' =
    surplus >= 0 ? 'ok' : surplus >= -perLap.value ? 'tight' : 'short';

  return {
    ok: true,
    fuelPerLap: perLap.value,
    confidence: perLap.confidence,
    cleanLaps: perLap.kept,
    droppedLaps: perLap.dropped,
    lapsRemaining: left,
    reserveLaps: reserve,
    fuelNeeded,
    fuelToAdd,
    lapsOnBoard: Math.floor(fuelNow / perLap.value),
    surplus,
    status,
    warning: fuelNeeded > tank ? 'two-stops' : null,
  };
}
