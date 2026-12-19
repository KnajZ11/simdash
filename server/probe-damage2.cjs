/* Слепок повреждений в физике: 5 float на 224 и соседи. */
const koffi = require('koffi');
const k = koffi.load('kernel32.dll');
const open = k.func('void *OpenFileMappingA(uint32, bool, const char *)');
const map = k.func('void *MapViewOfFile(void *, uint32, uint32, uint32, size_t)');
const h = open(4, false, 'Local\\acpmf_physics');
if (!h) { console.log('нет физики'); process.exit(0); }
const p = map(h, 4, 0, 0, 0);
const f = (o) => koffi.decode(p, o, 'float32');
console.log('== damage 224..244 (5 зон) ==');
for (let o = 224; o < 244; o += 4) console.log(`  ${o}: ${f(o).toFixed(4)}`);
console.log('== соседи 200..224 и 244..260 ==');
for (let o = 200; o < 224; o += 4) console.log(`  ${o}: ${f(o).toFixed(4)}`);
for (let o = 244; o < 260; o += 4) console.log(`  ${o}: ${f(o).toFixed(4)}`);
