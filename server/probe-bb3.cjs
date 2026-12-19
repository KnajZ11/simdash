/* Ищем настоящее поле тормозного баланса: ищем float ~0.518 (51,8 %).
   Сканируем физику 0..720, печатаем всё в 0.40..0.65. */
const koffi = require('koffi');
const k = koffi.load('kernel32.dll');
const open = k.func('void *OpenFileMappingA(uint32, bool, const char *)');
const map = k.func('void *MapViewOfFile(void *, uint32, uint32, uint32, size_t)');
const h = open(4, false, 'Local\\acpmf_physics');
if (!h) { console.log('нет физики'); process.exit(0); }
const p = map(h, 4, 0, 0, 0);
const f = (o) => koffi.decode(p, o, 'float32');
for (let o = 0; o <= 720; o += 4) {
  const v = f(o);
  if (v >= 0.40 && v <= 0.65) console.log(`${o}: ${v.toFixed(4)}`);
}
