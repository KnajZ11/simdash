/* Ищем тормозной баланс 51,8 %: сканируем физику и графику на 0.50..0.54 и 50..54. */
const koffi = require('koffi');
const k = koffi.load('kernel32.dll');
const open = k.func('void *OpenFileMappingA(uint32, bool, const char *)');
const map = k.func('void *MapViewOfFile(void *, uint32, uint32, uint32, size_t)');

function scan(name, max) {
  const h = open(4, false, name);
  if (!h) { console.log(`${name}: нет маппинга`); return; }
  const p = map(h, 4, 0, 0, 0);
  const f = (o) => koffi.decode(p, o, 'float32');
  for (let o = 0; o <= max; o += 4) {
    const v = f(o);
    if ((v >= 0.50 && v <= 0.54) || (v >= 50 && v <= 54)) {
      console.log(`${name} ${o}: ${v.toFixed(4)}`);
    }
  }
}

scan('Local\\acpmf_physics', 720);
scan('Local\\acpmf_graphics', 1500);
scan('Local\\acpmf_static', 700);
