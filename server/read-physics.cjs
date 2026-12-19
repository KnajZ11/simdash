/**
 * Прототип чтения shared memory ACC.
 *
 * Открывает маппинг `Local\acpmf_physics` и читает первые восемь полей:
 * packetId, gas, brake, fuel, gear, rpms, steerAngle, speedKmh.
 * Раскладка сверена с живой игрой 2026-11-11: газ 0,98 на разгоне, передачи
 * целые 1–6, обороты 5–7 тыс., скорость сходится с velocity (56,5 м/с = 205 км/ч),
 * давления шин на байтах 88–100 равны 25,1/25,3/24,9/25,1 psi.
 *
 * Запуск: node read-physics.cjs
 * Требует запущенной Assetto Corsa Competizione в сессии: в меню маппинг не создаётся.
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

/** Смещения первых полей SPageFilePhysics, байты. */
const OFFSET = {
  packetId: 0,
  gas: 4,
  brake: 8,
  fuel: 12,
  gear: 16,
  rpms: 20,
  steerAngle: 24,
  speedKmh: 28,
};

function open(name) {
  const handle = OpenFileMappingA(FILE_MAP_READ, false, name);
  if (!handle) return null;
  const ptr = MapViewOfFile(handle, FILE_MAP_READ, 0, 0, 0);
  if (!ptr) return null;
  return ptr;
}

const ptr = open('Local\\acpmf_physics');

if (!ptr) {
  console.error('НЕ НАЙДЕНО: Local\\acpmf_physics');
  console.error('Проверь, что ACC запущен (достаточно меню).');
  process.exit(1);
}

const asInt = (offset) => koffi.decode(ptr, offset, 'int32');
const asFloat = (offset) => koffi.decode(ptr, offset, 'float32');

let lastPacket = null;
let stable = 0;

const timer = setInterval(() => {
  const packet = asInt(OFFSET.packetId);

  // packetId не меняется — значит игра ничего не пишет (меню или пауза).
  stable = packet === lastPacket ? stable + 1 : 0;
  lastPacket = packet;

  const row = {
    packetId: packet,
    speedKmh: Number(asFloat(OFFSET.speedKmh).toFixed(1)),
    gear: asInt(OFFSET.gear),
    rpms: asInt(OFFSET.rpms),
    fuel: Number(asFloat(OFFSET.fuel).toFixed(2)),
    gas: Number(asFloat(OFFSET.gas).toFixed(3)),
    brake: Number(asFloat(OFFSET.brake).toFixed(3)),
    steerAngle: Number(asFloat(OFFSET.steerAngle).toFixed(3)),
  };

  const note = stable > 3 ? '  (данные не обновляются)' : '';
  console.log(JSON.stringify(row) + note);
}, 500);

process.on('SIGINT', () => {
  clearInterval(timer);
  process.exit(0);
});
