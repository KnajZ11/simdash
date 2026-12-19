const koffi = require('koffi');
const k = koffi.load('kernel32.dll');
const open = k.func('void *OpenFileMappingA(uint32, bool, const char *)');
const map = k.func('void *MapViewOfFile(void *, uint32, uint32, uint32, size_t)');
const h = open(4, false, 'Local\\acpmf_physics');
if (!h) { console.log('physics: нет маппинга'); process.exit(0); }
const p = map(h, 4, 0, 0, 0);
console.log('--- physics floats 300..520 ---');
for (let off = 300; off <= 520; off += 4) {
  const v = koffi.decode(p, off, 'float32');
  const i = koffi.decode(p, off, 'int32');
  console.log(off + ' float=' + v.toFixed(2) + ' int=' + i);
}
