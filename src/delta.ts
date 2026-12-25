/**
 * Дельта по трассе.
 *
 * ACC не отдаёт «отставание от лучшего круга» — такого поля в shared memory
 * нет. Зато есть положение по трассе и время текущего круга, поэтому дельта
 * считается честно: берём собственный зачётный круг, запоминаем время в
 * каждой точке трассы и сравниваем с текущим кругом в той же точке.
 * Пока эталона нет — дельты нет, а не ноль.
 */

/** Замер круга: положение по трассе (0–1) и время от старта круга, мс. */
export type LapPoint = { progress: number; time: number };

/**
 * Насколько точка может выйти за пределы записанного эталона. Первый и
 * последний замер круга никогда не совпадают с линией ровно, и без допуска
 * дельта мигала бы прочерком у самой отсечки.
 */
const EDGE = 0.01;

/** Время эталона в точке `progress`, мс. Линейная интерполяция между замерами. */
export function timeAtProgress(
  points: LapPoint[],
  progress: number,
): number | null {
  if (points.length < 2) return null;
  if (!Number.isFinite(progress)) return null;

  const first = points[0];
  const last = points[points.length - 1];

  if (progress < first.progress - EDGE) return null;
  if (progress > last.progress + EDGE) return null;

  if (progress <= first.progress) return first.time;
  if (progress >= last.progress) return last.time;

  let low = 0;
  let high = points.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (points[middle].progress <= progress) low = middle;
    else high = middle;
  }

  const before = points[low];
  const after = points[high];
  if (after.progress === before.progress) return before.time;

  const share = (progress - before.progress) / (after.progress - before.progress);

  return before.time + share * (after.time - before.time);
}

/**
 * Дельта: насколько текущий круг медленнее эталона в этой же точке, мс.
 * Минус — быстрее эталона, плюс — медленнее. `null` — сравнить не с чем.
 */
export function deltaAt(current: LapPoint, reference: LapPoint[]): number | null {
  const referenceTime = timeAtProgress(reference, current.progress);
  if (referenceTime === null) return null;

  return Math.round(current.time - referenceTime);
}

/**
 * Состояние сравнения: замеры текущего круга и эталон.
 * Живёт в `useRef`, поэтому функции правят его на месте — 10 раз в секунду
 * копировать массивы незачем.
 */
export type DeltaStore = {
  /** Номер круга на прошлом замере. */
  count: number | null;
  /** Замеры текущего круга. */
  points: LapPoint[];
  /** Положение последнего записанного замера — сторож порядка. */
  lastProgress: number | null;
  /** Замеры лучшего круга — эталон сравнения. */
  reference: LapPoint[] | null;
  /** Время эталона, мс. */
  referenceTime: number | null;
  /** Зачтён ли круг на последнем замере. `null` — игра не сказала. */
  lapValid: boolean | null;
};

export function createStore(): DeltaStore {
  return {
    count: null,
    points: [],
    lastProgress: null,
    reference: null,
    referenceTime: null,
    lapValid: null,
  };
}

/** Что нужно от круга, чтобы сравнение работало. */
type LapSlice = {
  current: number | null;
  last: number | null;
  count: number | null;
  progress: number;
  valid: boolean | null;
};

/**
 * Провал положения больше половины круга — это переход через линию
 * старта-финиша. Замеры приходят 10 раз в секунду, и первым замером нового
 * круга нередко оказывается остаток прошлого: положение уже 1.000, а счётчик
 * кругов уже щёлкнул. Такой замер ломает порядок точек, а с ним и
 * интерполяцию, поэтому набор начинается заново.
 */
const WRAP = 0.5;

/** Меньше этого числа замеров круг не годится в эталон. */
const MIN_LAP_POINTS = 20;

/**
 * Границы, в которых круг считается записанным целиком. Приложение могли
 * открыть на середине круга — тогда в замерах только хвост трассы, и эталон
 * из него врёт: на первой половине круга дельты просто нет.
 */
const COVER_START = 0.02;
const COVER_END = 0.97;

/** Дописывает точку в текущий круг, не давая порядку сбиться. */
function pushPoint(store: DeltaStore, progress: number, time: number): void {
  const last = store.lastProgress;

  if (last !== null) {
    if (progress + WRAP < last) {
      store.points = [];
      store.lastProgress = null;
    } else if (progress <= last) {
      // Замер пришёл не по порядку: он бы сломал поиск по положению.
      return;
    }
  }

  store.points.push({ progress, time });
  store.lastProgress = progress;
}

/**
 * Один замер: дописывает точку в текущий круг, при смене круга решает,
 * стал ли он новым эталоном, и возвращает дельту. `null` — сравнивать не с чем.
 *
 * Эталоном становится только зачтённый круг: срезанный круг обычно быстрее
 * честного, и сравнение с ним врёт на каждом повороте. Зачёт берётся из
 * игры; если она его не сообщает, берётся самый быстрый круг.
 */
export function trackLap(store: DeltaStore, lap: LapSlice | null): number | null {
  // Пропал замер (гараж, обрыв связи) — накопленное не трогаем: круг мог
  // просто мигнуть. Счётчик кругов пошёл назад — вот это уже новая сессия.
  if (!lap || lap.current === null) return null;

  if (lap.count !== null && store.count !== null && lap.count < store.count) {
    store.points = [];
    store.lastProgress = null;
    store.reference = null;
    store.referenceTime = null;
    store.lapValid = null;
  } else if (lap.count !== null && store.count !== null && lap.count !== store.count) {
    const points = store.points;
    const head = points[0];
    const tail = points[points.length - 1];
    const duration = tail ? tail.time : null;
    const covered =
      head !== undefined &&
      tail !== undefined &&
      head.progress <= COVER_START &&
      tail.progress >= COVER_END;

    if (
      covered &&
      store.lapValid !== false &&
      duration !== null &&
      points.length >= MIN_LAP_POINTS &&
      (store.referenceTime === null || duration < store.referenceTime)
    ) {
      store.reference = points;
      store.referenceTime = duration;
    }

    store.points = [];
    store.lastProgress = null;
    store.lapValid = null;
  }

  if (lap.count !== null) store.count = lap.count;
  if (lap.valid !== null) store.lapValid = lap.valid;

  if (lap.progress >= 0 && lap.progress <= 1) {
    pushPoint(store, lap.progress, lap.current);
  }

  if (!store.reference) return null;

  return deltaAt({ progress: lap.progress, time: lap.current }, store.reference);
}

