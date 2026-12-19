/*
 * Ищем живой тормозной баланс: игра показывает 51,8 %, значит в памяти должен
 * быть float 0.518 (или 51.8). Печатаем всё, что попало в этот диапазон, и
 * отдельно то, что читаем сейчас как `brakeBias` (564).
 */
const koffi = require('koffi');
const k = koffi.load('kernel32.dll');
const open = k.func('void *OpenFileMappingA(uint32, bool, const char *)');
const map = k.func('void *MapViewOfFile(void *, uint32, uint32, uint32, size_t)');

function scan(name, max) {
  const handle = open(4, false, name);
  if (!handle) {
    console.log(`${name}: маппинга нет`);
    return;
  }

  const page = map(handle, 4, 0, 0, 0);
  const float = (offset) => koffi.decode(page, offset, 'float32');

  for (let offset = 0; offset <= max; offset += 4) {
    const value = float(offset);
    if ((value >= 0.505 && value <= 0.53) || (value >= 50.5 && value <= 53)) {
      console.log(`${name} ${offset}: ${value.toFixed(4)}`);
    }
  }
}

scan('Local\\acpmf_physics', 800);
scan('Local\\acpmf_graphics', 3600);
scan('Local\\acpmf_static', 800);
