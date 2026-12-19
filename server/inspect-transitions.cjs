/**
 * Разбор записанного лога: что происходило на переходах через линию.
 *
 * Печатает по каждому кругу последнее и первое значение `last`/`best`,
 * сколько раз `valid` был true/false, и какое время круг показал. Нужно,
 * чтобы понять, обновляется ли «лучшее время» в тот же замер, когда меняется
 * счётчик кругов, и живёт ли поле зачёта.
 *
 * Запуск: node inspect-transitions.cjs [файл]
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

const lines = fs
  .readFileSync(path.join(dir, file), 'utf8')
  .split('\n')
  .filter(Boolean);

const laps = new Map();
let validTrue = 0;
let validFalse = 0;
let validNull = 0;

for (const line of lines) {
  let sample;
  try {
    sample = JSON.parse(line);
  } catch {
    continue;
  }

  const lap = sample.lap;
  if (!lap || typeof lap.count !== 'number') continue;

  if (lap.valid === true) validTrue += 1;
  else if (lap.valid === false) validFalse += 1;
  else validNull += 1;

  if (!laps.has(lap.count)) laps.set(lap.count, []);
  laps.get(lap.count).push(lap);
}

console.log(`файл: ${file}`);
console.log(
  `замеров с зачётом: true ${validTrue}, false ${validFalse}, null ${validNull}`,
);
console.log('');

for (const [count, items] of [...laps.entries()].sort((a, b) => a[0] - b[0])) {
  const first = items[0];
  const last = items[items.length - 1];
  const duration = last.current;

  console.log(
    `круг ${count}: замеров ${items.length}, длительность ${duration}, ` +
      `first last=${first.last} best=${first.best}, ` +
      `end last=${last.last} best=${last.best}`,
  );
}
