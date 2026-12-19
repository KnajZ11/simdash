/**
 * Поиск поля топлива в SPageFilePhysics без документации.
 *
 * Ждёт, пока машина реально поедет (скорость выше 20 км/ч), берёт замер,
 * через 40 секунд берёт второй и печатает поля, похожие на литры (0,5–150),
 * которые за это время уменьшились. Если по ходу окна машина встала
 * (меню, пит, сворачивание) — окно выбрасывается и ожидание начинается заново.
 *
 * Запуск: node scan-fuel.cjs
 */

const koffi = require('koffi');

const kernel32 = koffi.load('kernel32.dll');

const OpenFileMappingA = kernel32.func(
  'void *OpenFileMappingA(uint32 dwDesiredAccess, bool bInheritHandle, const char *lpName)',
);
const MapViewOfFile = kernel32.func(
  'void *MapViewOfFile(void *hFileMappingObject, uint32 dwDesiredAccess, uint32 dwFileOffsetHigh, uint32 dwFileOffsetLow, size_t dwNumberOfBytesToMap)',
);

const handle = OpenFileMappingA(4, false, 'Local\\acpmf_physics');
if (!handle) {
  console.error('НЕ НАЙДЕНО: Local\\acpmf_physics');
  process.exit(1);
}

const ptr = MapViewOfFile(handle, 4, 0, 0, 0);

const SIZE = 2048;
const STEP = 4;
const WINDOW_MS = 40000;

const speed = () => koffi.decode(ptr, 28, 'float32');
const gear = () => koffi.decode(ptr, 16, 'int32');
const packet = () => koffi.decode(ptr, 0, 'int32');

function sample() {
  const values = [];
  for (let offset = 0; offset < SIZE; offset += STEP) {
    values.push({
      f: koffi.decode(ptr, offset, 'float32'),
      i: koffi.decode(ptr, offset, 'int32'),
    });
  }
  return values;
}

let stage = 'waiting';
let first = null;
let startedAt = 0;
let minSpeed = Infinity;

console.log('жду, пока машина поедет быстрее 20 км/ч...');

const timer = setInterval(() => {
  const current = speed();

  if (stage === 'waiting') {
    if (current > 20) {
      first = sample();
      startedAt = Date.now();
      minSpeed = current;
      stage = 'measuring';
      console.log(`замер начат: ${packet()} / ${current.toFixed(1)} км/ч / передача ${gear()}`);
    }
    return;
  }

  minSpeed = Math.min(minSpeed, current);

  if (Date.now() - startedAt < WINDOW_MS) return;

  if (minSpeed < 5) {
    console.log(`окно выброшено: машина вставала (минимум ${minSpeed.toFixed(1)} км/ч). Жду снова.`);
    stage = 'waiting';
    return;
  }

  const second = sample();
  const found = [];

  for (let index = 0; index < first.length; index += 1) {
    const a = first[index];
    const b = second[index];

    if (Number.isFinite(a.f) && a.f >= 0.5 && a.f <= 150 && b.f >= 0 && b.f < a.f - 0.2) {
      found.push({ kind: 'float', offset: index * STEP, before: a.f.toFixed(3), after: b.f.toFixed(3), drop: (a.f - b.f).toFixed(3) });
    }

    if (a.i >= 1 && a.i <= 150 && b.i >= 0 && b.i < a.i) {
      found.push({ kind: 'int', offset: index * STEP, before: String(a.i), after: String(b.i), drop: String(a.i - b.i) });
    }
  }

  found.sort((x, y) => Number(y.drop) - Number(x.drop));
  console.log(`замер окончен: минимум ${minSpeed.toFixed(1)} км/ч за 40 с`);
  console.log('kind  | offset | before  | after   | drop');
  for (const row of found.slice(0, 20)) {
    console.log(`${row.kind.padEnd(5)} | ${String(row.offset).padStart(6)} | ${row.before.padStart(7)} | ${row.after.padStart(7)} | ${row.drop}`);
  }
  if (found.length === 0) console.log('кандидатов нет');

  clearInterval(timer);
  process.exit(0);
}, 1000);
