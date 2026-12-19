/* Печатает живой тормозной баланс из физики несколько раз: 564 и шаг. */
const koffi = require('koffi');

const kernel32 = koffi.load('kernel32.dll');
const open = kernel32.func('void *OpenFileMappingA(uint32, bool, const char *)');
const map = kernel32.func(
  'void *MapViewOfFile(void *, uint32, uint32, uint32, size_t)',
);

const handle = open(4, false, 'Local\\acpmf_physics');
if (!handle) {
  console.log('физики нет');
  process.exit(0);
}

const page = map(handle, 4, 0, 0, 0);
const float = (offset) => koffi.decode(page, offset, 'float32');

let ticks = 0;
const timer = setInterval(() => {
  const value = float(564);
  console.log(
    `${new Date().toISOString().slice(11, 19)}  speed ${float(28).toFixed(1)}  BB ${value.toFixed(4)} (${(value * 100).toFixed(1)} %)`,
  );
  ticks += 1;
  if (ticks >= 8) {
    clearInterval(timer);
    process.exit(0);
  }
}, 400);
