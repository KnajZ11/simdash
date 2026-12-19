const koffi = require('koffi');
const k = koffi.load('kernel32.dll');
const open = k.func('void *OpenFileMappingA(uint32, bool, const char *)');
const map = k.func('void *MapViewOfFile(void *, uint32, uint32, uint32, size_t)');
const h = open(4, false, 'Local\\acpmf_physics');
const p = map(h, 4, 0, 0, 0);
const out = [];
for (let off = 0; off <= 300; off += 4) {
  const v = koffi.decode(p, off, 'float32');
  const i = koffi.decode(p, off, 'int32');
  out.push(off + ' f=' + v.toFixed(2) + ' i=' + i);
}
console.log(out.join('\n'));
