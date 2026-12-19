/*
 * Разбор среза физики из `logs/bb-watch.jsonl`: какие поля вообще менялись,
 * пока владелец крутил тормозной баланс. Печатает смещения-кандидаты: float,
 * который ходит в диапазоне тормозного баланса (0.3…0.8), и целые, что ходят
 * в 30…80 (если игра хранит проценты целым).
 *
 * Запуск: node server/analyze-bb.cjs [путь]
 */
const fs = require('node:fs');
const path = require('node:path');

const file = process.argv[2] ?? path.join(__dirname, 'logs', 'bb-watch.jsonl');
const rows = fs
  .readFileSync(file, 'utf8')
  .split('\n')
  .filter(Boolean)
  .map((line) => JSON.parse(line));

if (rows.length < 2) {
  console.log(`мало кадров: ${rows.length}`);
  process.exit(0);
}

console.log(`кадров: ${rows.length}, ${((rows.at(-1).t - rows[0].t) / 1000).toFixed(1)} с`);

const count = rows[0].f.length;
let printed = 0;

for (let index = 0; index < count; index += 1) {
  const floats = rows.map((row) => row.f[index]);
  const ints = rows.map((row) => row.i[index]);
  const min = Math.min(...floats);
  const max = Math.max(...floats);

  const biasLike = min >= 0.3 && max <= 0.8 && max - min >= 0.004;
  const intLike = ints.some((value) => value >= 30 && value <= 80) && new Set(ints).size > 1;

  if (biasLike || intLike) {
    printed += 1;
    console.log(
      `смещение ${index * 4}: float ${min.toFixed(4)}…${max.toFixed(4)}, int ${Math.min(...ints)}…${Math.max(...ints)}`,
    );
  }
}

if (printed === 0) console.log('ни одно поле в диапазоне баланса не двигалось');
