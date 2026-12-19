/* Ищем реальное поле тормозного баланса в физике: дамп 540..620. */
const koffi = require('koffi');
const k = koffi.load('kernel32.dll');
const open = k.func('void *OpenFileMappingA(uint32, bool, const char *)');
const map = k.func('void *MapViewOfFile(void *, uint32, uint32, uint32, size_t)');
const h = open(4, false, 'Local\\acpmf_physics');
if (!h) { console.log('нет физики'); process.exit(0); }
const p = map(h, 4, 0, 0, 0);
const f = (o) => koffi.decode(p, o, 'float32');
const i = (o) => koffi.decode(p, o, 'int32');
for (let o = 540; o <= 620; o += 4) {
  console.log(`${o}: float=${f(o).toFixed(4)} int=${i(o)}`);
}
