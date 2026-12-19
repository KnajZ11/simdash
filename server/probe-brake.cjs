const koffi = require('koffi');
const k = koffi.load('kernel32.dll');
const open = k.func('void *OpenFileMappingA(uint32, bool, const char *)');
const map = k.func('void *MapViewOfFile(void *, uint32, uint32, uint32, size_t)');
const h = open(4, false, 'Local\\acpmf_physics');
if (!h) { console.log('physics: нет маппинга'); process.exit(0); }
const p = map(h, 4, 0, 0, 0);
console.log('physics: есть, speed=' + koffi.decode(p, 28, 'float32').toFixed(1) + ' brake=' + koffi.decode(p, 8, 'float32').toFixed(2));
for (let off = 340; off <= 440; off += 4) {
  const v = koffi.decode(p, off, 'float32');
  if (Number.isFinite(v) && Math.abs(v) > 0.001 && Math.abs(v) < 2000) console.log(off + ': ' + v.toFixed(2));
}
