/**
 * Дамп сырых полей SPageFilePhysics: первые 160 байт как int32 и float32.
 * Нужен, чтобы точно определить смещение топлива, а не угадывать.
 *
 * Запуск: node dump-physics.cjs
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

const handle = OpenFileMappingA(FILE_MAP_READ, false, 'Local\\acpmf_physics');
if (!handle) {
  console.error('НЕ НАЙДЕНО: Local\\acpmf_physics');
  process.exit(1);
}

const ptr = MapViewOfFile(handle, FILE_MAP_READ, 0, 0, 0);
if (!ptr) {
  console.error('MapViewOfFile вернул null');
  process.exit(1);
}

const rows = [];

for (let offset = 0; offset < 160; offset += 4) {
  rows.push({
    offset,
    int: koffi.decode(ptr, offset, 'int32'),
    float: Number(koffi.decode(ptr, offset, 'float32').toPrecision(6)),
  });
}

console.log('offset | int32      | float32');
for (const row of rows) {
  console.log(
    `${String(row.offset).padStart(6)} | ${String(row.int).padStart(10)} | ${row.float}`,
  );
}
