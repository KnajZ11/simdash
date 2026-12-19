/*
 * Наблюдение за физикой: пишет срез страницы 0..800 каждые 250 мс.
 * Нужно, чтобы поймать, какое поле меняется, когда владелец крутит BB в машине.
 * Запуск: node server/watch-bb.cjs  (останавливается сам через 10 минут)
 */
const fs = require('node:fs');
const path = require('node:path');
const koffi = require('koffi');

const k = koffi.load('kernel32.dll');
const open = k.func('void *OpenFileMappingA(uint32, bool, const char *)');
const map = k.func('void *MapViewOfFile(void *, uint32, uint32, uint32, size_t)');

const handle = open(4, false, 'Local\\acpmf_physics');
if (!handle) {
  console.log('физики нет — игра закрыта?');
  process.exit(1);
}

const page = map(handle, 4, 0, 0, 0);
const floats = [];
for (let offset = 0; offset <= 800; offset += 4) floats.push(offset);

const file = path.join(__dirname, 'logs', 'bb-watch.jsonl');
fs.mkdirSync(path.dirname(file), { recursive: true });

const started = Date.now();
const LIMIT_MS = 10 * 60 * 1000;

const timer = setInterval(() => {
  const row = {
    t: Date.now(),
    f: floats.map((offset) => Number(koffi.decode(page, offset, 'float32').toFixed(5))),
    i: floats.map((offset) => koffi.decode(page, offset, 'int32')),
  };
  fs.appendFileSync(file, `${JSON.stringify(row)}\n`);

  if (Date.now() - started > LIMIT_MS) {
    clearInterval(timer);
    console.log('наблюдение закончено');
    process.exit(0);
  }
}, 250);

console.log(`пишу в ${file}, 10 минут`);
