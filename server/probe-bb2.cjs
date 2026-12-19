/* Ищем реальное поле тормозного баланса (должно быть ~0.585 = 58,5 %).
   Сканируем физику на float в диапазоне 0.55..0.62. */
const koffi = require('koffi');
const k = koffi.load('kernel32.dll');
const open = k.func('void *OpenFileMappingA(uint32, bool, const char *)');
const map = k.func('void *MapViewOfFile(void *, uint32, uint32, uint32, size_t)');
const h = open(4, false, 'Local\\acpmf_physics');
if (!h) { console.log('нет физики'); process.exit(0); }
const p = map(h, 4, 0, 0, 0);
const f = (o) => koffi.decode(p, o, 'float32');
for (let o = 0; o <= 1200; o += 4) {
  const v = f(o);
  if (v >= 0.55 && v <= 0.62) console.log(`${o}: ${v.toFixed(4)}`);
}
