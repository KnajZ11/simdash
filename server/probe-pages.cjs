/**
 * Проверка страниц `acpmf_static` и `acpmf_graphics` по конкретным смещениям.
 *
 * Печатает то, что нужно приборке: отсечку, имя машины и трассы, времена
 * кругов, номер круга, позицию на трассе. Запускать в сессии.
 *
 * Запуск: node probe-pages.cjs [секунды]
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

function open(name) {
  const handle = OpenFileMappingA(FILE_MAP_READ, false, name);
  if (!handle) return null;
  return MapViewOfFile(handle, FILE_MAP_READ, 0, 0, 0);
}

const int = (ptr, offset) => koffi.decode(ptr, offset, 'int32');
const float = (ptr, offset) => koffi.decode(ptr, offset, 'float32');

/** Строка в ACC — двухбайтовые символы (`wchar_t`) до нуля. */
function text(ptr, offset, length) {
  let value = '';
  for (let index = 0; index < length; index += 1) {
    const code = koffi.decode(ptr, offset + index * 2, 'uint16');
    if (code === 0) break;
    value += String.fromCharCode(code);
  }
  return value;
}

const statics = open('Local\\acpmf_static');
const graphics = open('Local\\acpmf_graphics');

if (!statics || !graphics) {
  console.error(`НЕ НАЙДЕНО: static=${Boolean(statics)} graphics=${Boolean(graphics)}`);
  process.exit(1);
}

function snapshot() {
  return {
    /* static: 0–59 версии, 60 сессии, 64 машины, 68 машина, 134 трасса */
    car: text(statics, 68, 33),
    track: text(statics, 134, 33),
    /* static: 398 кругов в секторе, 402 момент, 406 мощность, 410 отсечка, 414 бак */
    /* static: строки по 33 двухбайтовых знака, дальше int выравнивается на 4 байта */
    sectorCount: int(statics, 400),
    maxTorque: Number(float(statics, 404).toFixed(1)),
    maxPower: Number(float(statics, 408).toFixed(1)),
    maxRpm: Number(float(statics, 412).toFixed(0)),
    maxFuel: Number(float(statics, 416).toFixed(1)),

    /* graphics: 12 течение, 42 прошлый, 72 лучший, 102 сектор (по 30 байт) */
    packetId: int(graphics, 0),
    status: int(graphics, 4),
    session: int(graphics, 8),
    currentTime: text(graphics, 12, 15),
    lastTime: text(graphics, 42, 15),
    bestTime: text(graphics, 72, 15),
    split: text(graphics, 102, 15),
    completedLaps: int(graphics, 132),
    position: int(graphics, 136),
    iCurrentTime: int(graphics, 140),
    iLastTime: int(graphics, 144),
    iBestTime: int(graphics, 148),
    sessionTimeLeft: Number(float(graphics, 152).toFixed(1)),
    distanceTraveled: Number(float(graphics, 156).toFixed(0)),
    isInPit: int(graphics, 160),
    sectorIndex: int(graphics, 164),
    lastSectorTime: int(graphics, 168),
    tyreCompound: text(graphics, 176, 33),
  };
}

const seconds = Number(process.argv[2] ?? 6);
let left = Math.max(1, Math.round(seconds / 2));

console.log(JSON.stringify(snapshot()));

const timer = setInterval(() => {
  left -= 1;
  console.log(JSON.stringify(snapshot()));
  if (left <= 0) {
    clearInterval(timer);
    process.exit(0);
  }
}, 2000);
