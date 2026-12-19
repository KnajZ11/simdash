/*
 * Ждёт страницу физики (игра могла быть в меню), потом следит за тормозным
 * балансом: печатает 564 и все поля, которые ходят в диапазоне баланса.
 * Запуск: node server/wait-bb.cjs [секунд ожидания] [секунд наблюдения]
 */
const koffi = require('koffi');

const kernel32 = koffi.load('kernel32.dll');
const open = kernel32.func('void *OpenFileMappingA(uint32, bool, const char *)');
const map = kernel32.func(
  'void *MapViewOfFile(void *, uint32, uint32, uint32, size_t)',
);

const WAIT_SECONDS = Number(process.argv[2]) || 120;
const WATCH_SECONDS = Number(process.argv[3]) || 30;

let page = null;
let waited = 0;

const waitTimer = setInterval(() => {
  const handle = open(4, false, 'Local\\acpmf_physics');

  if (!handle) {
    waited += 2;
    if (waited >= WAIT_SECONDS) {
      console.log(`${WAIT_SECONDS} с — страницы физики так и нет`);
      clearInterval(waitTimer);
      process.exit(0);
    }
    return;
  }

  clearInterval(waitTimer);
  page = map(handle, 4, 0, 0, 0);
  console.log(`страница физики появилась через ${waited} с`);

  const float = (offset) => koffi.decode(page, offset, 'float32');
  const int = (offset) => koffi.decode(page, offset, 'int32');

  console.log(
    `speed ${float(28).toFixed(1)} км/ч, rpm ${int(20)}, 564 = ${float(564).toFixed(4)}`,
  );

  let previous = null;
  let ticks = 0;

  const watchTimer = setInterval(() => {
    const speed = float(28);
    const bias = float(564);
    const found = [];

    for (let offset = 0; offset <= 800; offset += 4) {
      const value = float(offset);
      if (value >= 0.35 && value <= 0.75) {
        found.push(`${offset}:${value.toFixed(4)}`);
      }
    }

    const row = found.join(' ');
    if (row !== previous || ticks % 10 === 0) {
      console.log(`speed ${speed.toFixed(1)} | 564 ${bias.toFixed(4)} | ${row}`);
      previous = row;
    }

    ticks += 1;
    if (ticks >= WATCH_SECONDS * 2) {
      clearInterval(watchTimer);
      process.exit(0);
    }
  }, 500);
}, 2000);
