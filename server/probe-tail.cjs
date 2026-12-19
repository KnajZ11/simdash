/* Быстрая сверка хвоста графики: проверяет сдвиг +8 по якорям (часы, шина MFD)
   и читает кандидатов gap. Запуск: node server/probe-tail.cjs */
const koffi = require('koffi');

const kernel32 = koffi.load('kernel32.dll');
const open = kernel32.func('void *OpenFileMappingA(uint32, bool, const char *)');
const map = kernel32.func('void *MapViewOfFile(void *, uint32, uint32, uint32, size_t)');

const handle = open(4, false, 'Local\\acpmf_graphics');
if (!handle) {
  console.log('графики нет');
  process.exit(0);
}

const page = map(handle, 4, 0, 0, 0);
const int = (offset) => koffi.decode(page, offset, 'int32');
const float = (offset) => koffi.decode(page, offset, 'float32');

const now = new Date();
const localSeconds = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();

console.log('местное время, с:', localSeconds);
console.log('Clock (1488, float):', float(1488).toFixed(1));
console.log('mfdTyreSet (1532):', int(1532));
console.log('mfdFuelToAdd (1536, float):', float(1536).toFixed(2));
console.log('mfdTyrePressureLF (1540, float):', float(1540).toFixed(2));
console.log('mfdTyrePressureRR (1552, float):', float(1552).toFixed(2));
console.log('trackGripStatus (1556):', int(1556));
console.log('gapAhead (1580):', int(1580));
console.log('gapBehind (1584):', int(1584));
console.log('position (136):', int(136), 'speed (physics 28):', (() => {
  const p = open(4, false, 'Local\\acpmf_physics');
  if (!p) return 'n/a';
  const ph = map(p, 4, 0, 0, 0);
  return koffi.decode(ph, 28, 'float32').toFixed(1);
})());
