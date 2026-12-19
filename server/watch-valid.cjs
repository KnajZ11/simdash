/**
 * Проверка поля «круг зачтён» в `acpmf_graphics`.
 *
 * Смещение 1408 взято из официального описания ACC 1.8.12. Скрипт раз в
 * секунду печатает это поле и соседние с ним (дельта, iSplit), а также все
 * смещения в конце страницы, где лежит 0 или 1, и помечает изменившиеся.
 * Так видно, что `valid` действительно переключается после среза.
 *
 * Запуск: node watch-valid.cjs [секунды]
 * Писать в файл: node watch-valid.cjs 180 > valid.txt
 */

const koffi = require('koffi');

const kernel32 = koffi.load('kernel32.dll');

const OpenFileMappingA = kernel32.func(
  'void *OpenFileMappingA(uint32 dwDesiredAccess, bool bInheritHandle, const char *lpName)',
);
const MapViewOfFile = kernel32.func(
  'void *MapViewOfFile(void *hFileMappingObject, uint32 dwDesiredAccess, uint32 dwFileOffsetHigh, uint32 dwFileOffsetLow, size_t dwNumberOfBytesToMap)',
);

const FILE_MAP_READ = 4;

const handle = OpenFileMappingA(FILE_MAP_READ, false, 'Local\\acpmf_graphics');
if (!handle) {
  console.error('маппинга graphics нет — игра в меню или не запущена');
  process.exit(1);
}

const ptr = MapViewOfFile(handle, FILE_MAP_READ, 0, 0, 0);
if (!ptr) {
  console.error('не удалось отобразить graphics в память');
  process.exit(1);
}

/** Поля, которые уже проверены: печатаются всегда, чтобы видеть контекст. */
const KNOWN = {
  132: 'completedLaps',
  136: 'position',
  140: 'iCurrentTime',
  144: 'iLastTime',
  148: 'iBestTime',
  164: 'sectorIndex',
  248: 'progress',
  1360: 'iDeltaLapTime',
  1400: 'isDeltaPositive',
  1404: 'iSplit',
  1408: 'isValidLap',
};

const int = (offset) => koffi.decode(ptr, offset, 'int32');

let previous = new Map();
const seconds = Math.max(10, Number(process.argv[2] ?? 120));
const started = Date.now();

function snapshot() {
  const flags = new Map();

  /* Хвост страницы, где ACC добавила свои поля, — а не только начало. */
  for (let offset = 1280; offset <= 1500; offset += 4) {
    const value = int(offset);
    if (value === 0 || value === 1) flags.set(offset, value);
  }

  const known = Object.entries(KNOWN)
    .map(([offset, name]) => `${name}=${int(Number(offset))}`)
    .join(' ');

  const changed = [...flags.entries()]
    .filter(([offset, value]) => previous.get(offset) !== value)
    .map(([offset, value]) => `${offset}:${value}`)
    .join(' ');

  console.log(`${new Date().toISOString().slice(11, 19)} ${known} | изменились: ${changed || '—'}`);

  previous = flags;
}

snapshot();

const timer = setInterval(() => {
  snapshot();
  if (Date.now() - started > seconds * 1000) {
    clearInterval(timer);
    process.exit(0);
  }
}, 1000);
