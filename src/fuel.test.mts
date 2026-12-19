import assert from 'node:assert/strict';
import { test } from 'node:test';

import { fuelPerLapFromSamples, lapsRemaining, planFuel } from './fuel.ts';

const base = {
  fuelNow: 2.7,
  tankCapacity: 60,
  lapsDone: 0,
  lapsTotal: 10,
};

test('медиана трёх кругов, 10 кругов впереди → долить 28,1 л', () => {
  const plan = planFuel({
    ...base,
    fuelPerLapSamples: [2.8, 2.82, 2.79],
  });

  assert.equal(plan.ok, true);
  if (!plan.ok) return;

  assert.equal(plan.confidence, 'median');
  assert.ok(Math.abs(plan.fuelPerLap - 2.8) < 1e-9);
  // (10 кругов + 1 резервный) * 2,8 = 30,8 нужно, в баке 2,7 → 28,1
  assert.equal(plan.fuelToAdd, 28.1);
});

test('пит-круг не двигает медиану', () => {
  const perLap = fuelPerLapFromSamples([2.8, 2.82, 2.79, 3.6]);

  assert.ok(perLap);
  assert.equal(perLap.dropped, 1);
  assert.equal(perLap.kept, 3);
  assert.ok(Math.abs(perLap.value - 2.8) < 1e-9);
});

test('менее трёх кругов → среднее, без медианы', () => {
  const perLap = fuelPerLapFromSamples([2.8, 3.0]);

  assert.ok(perLap);
  assert.equal(perLap.confidence, 'rough');
  assert.ok(Math.abs(perLap.value - 2.9) < 1e-9);
});

test('нули и мусор в замерах отбрасываются', () => {
  const perLap = fuelPerLapFromSamples([2.8, 0, Number.NaN, -1, 2.82, 2.79]);

  assert.ok(perLap);
  assert.equal(perLap.kept, 3);
  assert.equal(perLap.confidence, 'median');
});

test('гонка по времени: 600 с при круге 100 с → 7 кругов, не 6', () => {
  const laps = lapsRemaining({ sessionSeconds: 600, lapTimeSeconds: 100 });

  assert.equal(laps, 7);
});

test('пустые данные → рекомендации нет', () => {
  const plan = planFuel({ ...base, fuelPerLapSamples: [] });

  assert.equal(plan.ok, false);
  if (plan.ok) return;
  assert.equal(plan.reason, 'no-samples');
});

test('нет дистанции → рекомендации нет', () => {
  const plan = planFuel({ fuelPerLapSamples: [2.8, 2.82], fuelNow: 2.7, tankCapacity: 60 });

  assert.equal(plan.ok, false);
  if (plan.ok) return;
  assert.equal(plan.reason, 'no-distance');
});

test('время сессии вышло → отдельная причина, а не «нет дистанции»', () => {
  const plan = planFuel({
    fuelPerLapSamples: [2.8, 2.82, 2.79],
    fuelNow: 2.7,
    tankCapacity: 60,
    sessionSeconds: 0,
    lapTimeSeconds: 105,
  });

  assert.equal(plan.ok, false);
  if (plan.ok) return;
  assert.equal(plan.reason, 'no-time-left');
});

test('топлива больше бака → предупреждение о двух питах', () => {
  const plan = planFuel({
    fuelPerLapSamples: [3.0, 3.0, 3.0],
    fuelNow: 20,
    tankCapacity: 60,
    lapsDone: 0,
    lapsTotal: 30,
  });

  assert.equal(plan.ok, true);
  if (!plan.ok) return;

  assert.equal(plan.warning, 'two-stops');
  // Нужно больше бака, но залить можно только до полного.
  assert.equal(plan.fuelToAdd, 40);
});

test('27,94 л округляется вверх до 28,0', () => {
  const plan = planFuel({
    fuelPerLapSamples: [2.794, 2.794, 2.794],
    fuelNow: 0,
    tankCapacity: 60,
    lapsDone: 0,
    lapsTotal: 9,
    reserveLaps: 1,
  });

  assert.equal(plan.ok, true);
  if (!plan.ok) return;

  assert.ok(Math.abs(plan.fuelNeeded - 27.94) < 1e-6);
  assert.equal(plan.fuelToAdd, 28);
});

test('бак заполнен → доливать нечего, но отрицательных литров нет', () => {
  const plan = planFuel({
    fuelPerLapSamples: [2.8, 2.8, 2.8],
    fuelNow: 60,
    tankCapacity: 60,
    lapsDone: 0,
    lapsTotal: 3,
  });

  assert.equal(plan.ok, true);
  if (!plan.ok) return;

  assert.equal(plan.fuelToAdd, 0);
});

test('кругов проехано больше, чем в гонке → ноль, а не минус', () => {
  const plan = planFuel({
    fuelPerLapSamples: [2.8, 2.8, 2.8],
    fuelNow: 5,
    tankCapacity: 60,
    lapsDone: 12,
    lapsTotal: 10,
  });

  assert.equal(plan.ok, true);
  if (!plan.ok) return;

  assert.equal(plan.lapsRemaining, 0);
  assert.equal(plan.fuelToAdd, 0);
});

test('топлива хватает — статус ok и положительный запас', () => {
  const plan = planFuel({
    fuelPerLapSamples: [2.8, 2.8, 2.8],
    fuelNow: 40,
    tankCapacity: 60,
    lapsDone: 0,
    lapsTotal: 10,
  });

  assert.equal(plan.ok, true);
  if (!plan.ok) return;

  assert.equal(plan.status, 'ok');
  assert.ok(plan.surplus > 0);
  assert.equal(plan.fuelToAdd, 0);
});

test('не хватает меньше круга — статус tight, это отыгрывается темпом', () => {
  const plan = planFuel({
    fuelPerLapSamples: [2.8, 2.8, 2.8],
    fuelNow: 28,
    tankCapacity: 60,
    lapsDone: 0,
    lapsTotal: 10,
  });

  assert.equal(plan.ok, true);
  if (!plan.ok) return;

  // Нужно (10 + 1) * 2.8 = 30.8, есть 28 — нехватка 2.8, ровно один круг.
  assert.equal(plan.status, 'tight');
  assert.ok(plan.surplus < 0);
});

test('не хватает больше круга — статус short, темпом не вытянуть', () => {
  const plan = planFuel({
    fuelPerLapSamples: [2.8, 2.8, 2.8],
    fuelNow: 10,
    tankCapacity: 60,
    lapsDone: 0,
    lapsTotal: 10,
  });

  assert.equal(plan.ok, true);
  if (!plan.ok) return;

  assert.equal(plan.status, 'short');
  assert.ok(plan.surplus < -plan.fuelPerLap);
});
