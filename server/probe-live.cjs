/**
 * Живая проверка полей, которые ещё не подтверждены: температуры тормозов
 * (physics 360) и «круг зачтён» (graphics).
 *
 * Запуск: node probe-live.cjs
 * Показывает известные поля, тормоза и все ненулевые int в graphics
 * от 240 до 720 — по ним видно, где лежит флаг 0/1.
 */

const koffi = require('koffi');

const kernel32 = koffi.load('kernel32.dll');
const OpenFileMappingA = kernel32.func(
  'void *OpenFileMappingA(uint32 dwDesiredAccess, bool bInheritHandle, const char *lpName)',
);
const MapViewOfFile = kernel32.func(
  'void *MapViewOfFile(void *hFileMappingObject, uint32 dwDesiredAccess, uint32 dwFileOffsetHigh, uint32 dwFileOffsetLow, size_t dwNumberOfBytesToMap)',
);

const open = (name) => {
  const handle = OpenFileMappingA(4, false, name);
  return handle ? MapViewOfFile(handle, 4, 0, 0, 0) : null;
};

const physics = open('Local\\acpmf_physics');
if (!physics) {
  console.log('physics: маппинга нет — игра не запущена');
  process.exit(0);
}

const f = (ptr, offset) => koffi.decode(ptr, offset, 'float32');
const i = (ptr, offset) => koffi.decode(ptr, offset, 'int32');

console.log(
  `physics: speed=${f(physics, 28).toFixed(1)} fuel=${f(physics, 12).toFixed(2)} rpm=${i(physics, 20)} gear=${i(physics, 16)}`,
);

const wheels = (ptr, offset) =>
  [0, 1, 2, 3].map((index) => f(ptr, offset + index * 4).toFixed(0)).join(' / ');

console.log(`тормоза 360..372: ${wheels(physics, 360)}`);
console.log(`шины 152..164:    ${wheels(physics, 152)}`);

const graphics = open('Local\\acpmf_graphics');
if (!graphics) {
  console.log('graphics: маппинга нет');
  process.exit(0);
}

console.log(
  `graphics: laps=${i(graphics, 132)} pos=${i(graphics, 136)} current=${i(graphics, 140)} last=${i(graphics, 144)} best=${i(graphics, 148)} sector=${i(graphics, 164)} progress=${f(graphics, 248).toFixed(3)}`,
);
console.log(
  `graphics хвост: iDeltaLapTime=${i(graphics, 1360)} isDeltaPositive=${i(graphics, 1400)} iSplit=${i(graphics, 1404)} isValidLap=${i(graphics, 1408)}`,
);

const rows = [];
for (let offset = 1280; offset <= 1500; offset += 4) {
  const value = i(graphics, offset);
  if (value === 0 || value === 1) rows.push(`${offset}=${value}`);
}

console.log(`флаги 0/1 в хвосте 1280..1500: ${rows.join(' ') || '—'}`);
