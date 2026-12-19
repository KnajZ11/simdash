import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createStore, deltaAt, timeAtProgress, trackLap } from './delta.ts';

/** Эталон: 0 с на старте, 50 с на середине, 100 с на финише. */
const reference = [
  { progress: 0.0, time: 0 },
  { progress: 0.5, time: 50000 },
  { progress: 1.0, time: 100000 },
];

test('время эталона в точке считается по интерполяции', () => {
  assert.equal(timeAtProgress(reference, 0.25), 25000);
  assert.equal(timeAtProgress(reference, 0.5), 50000);
  assert.equal(timeAtProgress(reference, 0.75), 75000);
});

test('точки вне эталона не дают времени', () => {
  const short = [
    { progress: 0.1, time: 1000 },
    { progress: 0.2, time: 2000 },
  ];

  assert.equal(timeAtProgress(short, 0.05), null);
  assert.equal(timeAtProgress(short, 0.9), null);
});

test('у самой отсечки дельта не пропадает из-за недобора замера', () => {
  const almostWhole = [
    { progress: 0.001, time: 10 },
    { progress: 0.998, time: 99000 },
  ];

  assert.equal(timeAtProgress(almostWhole, 0.999), 99000);
  assert.equal(timeAtProgress(almostWhole, 0.0005), 10);
});

test('эталон из одной точки не годится: сравнивать не с чем', () => {
  assert.equal(timeAtProgress([{ progress: 0.5, time: 1000 }], 0.5), null);
  assert.equal(timeAtProgress([], 0.5), null);
});

test('дельта отрицательная, когда круг быстрее эталона', () => {
  assert.equal(deltaAt({ progress: 0.5, time: 49000 }, reference), -1000);
  assert.equal(deltaAt({ progress: 0.5, time: 51000 }, reference), 1000);
  assert.equal(deltaAt({ progress: 0.5, time: 50000 }, reference), 0);
});

test('без покрытия точки дельты нет', () => {
  assert.equal(deltaAt({ progress: 2, time: 1000 }, reference), null);
});

/** Прогоняет круг из 21 замера: положение 0…1, время 0…`duration`. */
function driveLap(
  store: ReturnType<typeof createStore>,
  count: number,
  duration: number,
  valid: boolean | null = true,
) {
  for (let index = 0; index <= 20; index += 1) {
    const share = index / 20;

    trackLap(store, {
      current: Math.round(share * duration),
      last: null,
      count,
      progress: share,
      valid,
    });
  }
}

test('пока круг не закрыт, дельта не выдумывается', () => {
  const store = createStore();

  assert.equal(
    trackLap(store, {
      current: 1000,
      last: null,
      count: 1,
      progress: 0.01,
      valid: true,
    }),
    null,
  );
});

test('после закрытого круга дельта считается от него', () => {
  const store = createStore();
  driveLap(store, 1, 100000);

  // Круг закрылся: эталон — 100 с, новый круг идёт ровно по нему.
  assert.equal(
    trackLap(store, { current: 5000, last: 100000, count: 2, progress: 0.05, valid: true }),
    0,
  );

  assert.equal(
    trackLap(store, { current: 7000, last: 100000, count: 2, progress: 0.06, valid: true }),
    1000,
  );

  assert.equal(
    trackLap(store, { current: 4500, last: 100000, count: 2, progress: 0.05, valid: true }),
    -500,
  );
});

test('срезанный круг не становится эталоном, даже если он быстрее', () => {
  const store = createStore();
  driveLap(store, 1, 100000);
  // Круг 2 — срез: 90 с, быстрее эталона, но игра его не зачла.
  driveLap(store, 2, 90000, false);

  assert.equal(store.referenceTime, 100000);
  assert.equal(
    trackLap(store, { current: 5000, last: 90000, count: 3, progress: 0.05, valid: true }),
    0,
  );
});

test('медленный круг не становится эталоном', () => {
  const store = createStore();
  driveLap(store, 1, 100000);
  driveLap(store, 2, 120000);

  assert.equal(store.referenceTime, 100000);
});

test('остаток прошлого круга в начале нового не ломает сравнение', () => {
  const store = createStore();
  driveLap(store, 1, 100000);

  // Первый замер нового круга — ещё положение 1.000, время почти ноль.
  trackLap(store, { current: 20, last: 100000, count: 2, progress: 1, valid: true });

  const delta = trackLap(store, {
    current: 5000,
    last: 100000,
    count: 2,
    progress: 0.05,
    valid: true,
  });

  assert.equal(delta, 0);
  assert.equal(store.points.length, 1);
});

test('замер не по порядку отбрасывается, а не сбивает поиск', () => {
  const store = createStore();
  driveLap(store, 1, 100000);

  trackLap(store, { current: 30000, last: null, count: 2, progress: 0.3, valid: true });
  trackLap(store, { current: 20000, last: null, count: 2, progress: 0.2, valid: true });

  assert.equal(store.lastProgress, 0.3);
});

test('круг, записанный наполовину, не становится эталоном', () => {
  const store = createStore();

  // Приложение открыли на середине круга: в замерах только хвост трассы.
  for (let index = 0; index < 30; index += 1) {
    const progress = 0.45 + (index / 29) * 0.54;

    trackLap(store, {
      current: Math.round(progress * 100000),
      last: null,
      count: 1,
      progress,
      valid: true,
    });
  }

  assert.equal(
    trackLap(store, { current: 100, last: 100000, count: 2, progress: 0, valid: true }),
    null,
  );
  assert.equal(store.reference, null);
});

test('новая сессия сбрасывает эталон', () => {
  const store = createStore();
  driveLap(store, 1, 100000);

  // Счётчик пошёл назад — это уже другая сессия.
  assert.equal(
    trackLap(store, { current: 1000, last: null, count: 0, progress: 0.01, valid: true }),
    null,
  );
  assert.equal(store.reference, null);
});

test('пропажа круга (гараж) не стирает эталон', () => {
  const store = createStore();
  driveLap(store, 1, 100000);
  // Круг закрылся: эталон зафиксирован.
  trackLap(store, { current: 100, last: 100000, count: 2, progress: 0, valid: true });
  assert.equal(store.referenceTime, 100000);

  assert.equal(trackLap(store, null), null);
  assert.equal(store.referenceTime, 100000);
  assert.equal(store.reference !== null, true);
});
