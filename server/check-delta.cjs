/**
 * Проверка дельты по записанному логу.
 *
 * Берёт последний лог, режет его по номеру круга, считает время каждого
 * круга и дельту по нашей формуле (время в точке трассы минус время эталона
 * в той же точке). Нужен, чтобы увидеть, врёт ли формула, а не догадываться.
 *
 * Запуск: node check-delta.cjs [файл]
 */

const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, 'logs');
const file =
  process.argv[2] ??
  fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.jsonl'))
    .sort()
    .at(-1);

const lines = fs.readFileSync(path.join(dir, file), 'utf8').split('\n').filter(Boolean);

const laps = new Map();

for (const line of lines) {
  let sample;
  try {
    sample = JSON.parse(line);
  } catch {
    continue;
  }

  const lap = sample.lap;
  if (!lap || typeof lap.count !== 'number' || lap.current === null) continue;
  if (!Number.isFinite(lap.progress)) continue;

  if (!laps.has(lap.count)) laps.set(lap.count, []);
  laps.get(lap.count).push({ progress: lap.progress, time: lap.current });
}

function timeAt(points, progress) {
  if (points.length < 2) return null;

  const first = points[0];
  const last = points[points.length - 1];
  if (progress < first.progress || progress > last.progress) return null;

  for (let index = 1; index < points.length; index += 1) {
    const after = points[index];
    if (after.progress >= progress) {
      const before = points[index - 1];
      const span = after.progress - before.progress;
      if (span <= 0) return after.time;
      const share = (progress - before.progress) / span;
      return before.time + share * (after.time - before.time);
    }
  }

  return last.time;
}

const summary = [...laps.entries()]
  .map(([count, points]) => ({
    count,
    samples: points.length,
    start: points[0].progress,
    end: points[points.length - 1].progress,
    duration: points[points.length - 1].time,
  }))
  .sort((a, b) => a.count - b.count);

console.log(`файл: ${file}, строк: ${lines.length}`);
console.log('круги:');
for (const lap of summary) {
  console.log(
    `  ${lap.count}: замеров ${lap.samples}, прогресс ${lap.start.toFixed(3)}–${lap.end.toFixed(3)}, длительность ${(lap.duration / 1000).toFixed(3)} с`,
  );
}

const completed = summary.filter((lap) => lap.end > 0.95 && lap.samples > 50);
if (completed.length < 2) {
  console.log('кругов для сравнения мало');
  process.exit(0);
}

const reference = completed.reduce((best, lap) =>
  lap.duration < best.duration ? lap : best,
);

console.log(
  `эталон: круг ${reference.count}, ${(reference.duration / 1000).toFixed(3)} с`,
);

const referencePoints = laps.get(reference.count);

for (const lap of completed) {
  if (lap.count === reference.count) continue;

  const points = laps.get(lap.count);
  const checks = [0.1, 0.25, 0.5, 0.75, 0.9];

  const deltas = checks.map((progress) => {
    const referenceTime = timeAt(referencePoints, progress);
    const currentTime = timeAt(points, progress);
    if (referenceTime === null || currentTime === null) return `${progress}: нет`;
    return `${progress}: ${((currentTime - referenceTime) / 1000).toFixed(3)}`;
  });

  console.log(`круг ${lap.count}: ${deltas.join(' | ')}`);
}
