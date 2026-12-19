/*
 * Ждёт, пока в логе gap-watch появятся ненулевые gap (1580/1584), и печатает
 * их вместе с машинами из Broadcasting — чтобы сверить, что это действительно
 * отставание впереди/позади. Запуск: node server/check-gap.cjs [секунд]
 */
const fs = require('node:fs');
const path = require('node:path');

const file = path.join(__dirname, 'logs', 'gap-watch.jsonl');
const LIMIT_SECONDS = Number(process.argv[2]) || 180;

function readRows() {
  if (!fs.existsSync(file)) return [];
  return fs
    .readFileSync(file, 'utf8')
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

const started = Date.now();

const timer = setInterval(() => {
  const rows = readRows();
  const hit = rows.filter((row) => row.tail[1580] !== 0 || row.tail[1584] !== 0).at(-1);

  if (hit) {
    clearInterval(timer);
    const moving = hit.cars.filter((car) => car.kmh > 1).length;

    console.log('gapAhead (1580):', hit.tail[1580], 'мс =', (hit.tail[1580] / 1000).toFixed(2), 'с');
    console.log('gapBehind (1584):', hit.tail[1584], 'мс =', (hit.tail[1584] / 1000).toFixed(2), 'с');
    console.log('позиция', hit.position, 'скорость', hit.speed, 'прогресс', hit.progress);
    console.log('машин движется:', moving, 'из', hit.cars.length);

    // Машины, отсортированные по spline, рядом с позицией игрока.
    const mine = hit.progress;
    const near = hit.cars
      .map((car) => {
        const delta = (car.spline - mine + 1) % 1;
        return { ...car, delta };
      })
      .sort((left, right) => left.delta - right.delta)
      .slice(0, 4);

    console.log('ближайшие впереди (spline-дельта, км/ч):');
    for (const car of near) {
      console.log(`  поз ${car.pos} delta ${car.delta.toFixed(3)} ${car.kmh} км/ч`);
    }

    process.exit(0);
  }

  if (Date.now() - started > LIMIT_SECONDS * 1000) {
    clearInterval(timer);
    console.log(`${LIMIT_SECONDS} с — ненулевой gap не появился`);
    process.exit(0);
  }
}, 5000);
