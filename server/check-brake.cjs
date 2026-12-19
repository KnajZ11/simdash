/**
 * Разбор лога: что на самом деле лежит в `brakeTemp[4]`.
 *
 * Если смещение 360 верное, все четыре числа — температуры дисков: сотни
 * градусов, растут на торможении. Если второе число около нуля, а третье и
 * четвёртое — около 80, значит 360 читает не тормоза, а clutch и внутренние
 * температуры шин, и настоящее смещение другое.
 *
 * Запуск: node check-brake.cjs [файл]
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

const stats = [0, 1, 2, 3].map(() => ({ min: Infinity, max: -Infinity, sum: 0, n: 0 }));

const stream = fs.createReadStream(path.join(dir, file), { encoding: 'utf8' });
let rest = '';

stream.on('data', (chunk) => {
  const lines = (rest + chunk).split('\n');
  rest = lines.pop() ?? '';

  for (const line of lines) {
    if (!line) continue;

    let sample;
    try {
      sample = JSON.parse(line);
    } catch {
      continue;
    }

    const temps = sample.brakeTemp;
    if (!Array.isArray(temps) || temps.length !== 4) continue;

    temps.forEach((value, index) => {
      if (!Number.isFinite(value)) return;
      const bucket = stats[index];
      bucket.min = Math.min(bucket.min, value);
      bucket.max = Math.max(bucket.max, value);
      bucket.sum += value;
      bucket.n += 1;
    });
  }
});

stream.on('end', () => {
  console.log(`файл: ${file}`);
  stats.forEach((bucket, index) => {
    if (bucket.n === 0) {
      console.log(`[${index}] замеров нет`);
      return;
    }
    const mean = bucket.sum / bucket.n;
    console.log(
      `[${index}] мин ${bucket.min.toFixed(0)}, макс ${bucket.max.toFixed(0)}, среднее ${mean.toFixed(1)}, замеров ${bucket.n}`,
    );
  });
});
