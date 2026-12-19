/*
 * Ждёт, пока в rivals-watch.jsonl появится реальное время круга (не сентинел),
 * и печатает первые данные — подтверждение, что в гонке Broadcasting заполняет
 * круги/времена. Заодно показывает gap из свежего лога сервера.
 * Запуск: node server/check-rivals.cjs [секунд]
 */
const fs = require('node:fs');
const path = require('node:path');

const watch = path.join(__dirname, 'logs', 'rivals-watch.jsonl');
const LIMIT_SECONDS = Number(process.argv[2]) || 300;

function readWatch() {
  if (!fs.existsSync(watch)) return [];
  return fs.readFileSync(watch, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse);
}

const started = Date.now();

const timer = setInterval(() => {
  const rows = readWatch();
  const hit = rows
    .flatMap((row) => row.cars)
    .find((car) => car.last !== null && car.last > 0 && car.last !== 2147483647);

  if (hit) {
    clearInterval(timer);
    console.log('появилось реальное время круга в Broadcasting:');
    const last = rows.at(-1).cars
      .filter((car) => car.last > 0 && car.last !== 2147483647)
      .map((car) => `поз ${car.pos} круги ${car.laps} last ${car.last}ms delta ${car.delta} км/ч ${car.kmh}`);
    for (const line of last.slice(0, 8)) console.log('  ' + line);
    console.log('машин с реальным временем:', last.length);

    // gap из лога сервера
    const logs = fs.readdirSync(path.join(__dirname, 'logs')).filter((f) => /^\d{4}-.*\.jsonl$/.test(f));
    const newest = logs.sort().at(-1);
    if (newest) {
      const samples = fs.readFileSync(path.join(__dirname, 'logs', newest), 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse);
      const withGap = samples.filter((s) => s.gap && (s.gap.ahead || s.gap.behind));
      if (withGap.length) {
        const g = withGap.at(-1).gap;
        console.log(`gap (из ${newest}): ahead=${g.ahead}ms behind=${g.behind}ms`);
      } else {
        console.log(`gap в логе сервера не появлялся (${newest}, замеров ${samples.length})`);
      }
    }
    process.exit(0);
  }

  if (Date.now() - started > LIMIT_SECONDS * 1000) {
    clearInterval(timer);
    console.log(`${LIMIT_SECONDS} с — реального времени круга так и не появилось`);
    process.exit(0);
  }
}, 5000);
