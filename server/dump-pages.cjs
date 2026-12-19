/**
 * Дамп страниц ACC `acpmf_static` и `acpmf_graphics`.
 *
 * Печатает первые байты как int32, float32 и UTF-16LE — в ACC строки лежат
 * двухбайтовыми (`wchar_t`), поэтому «1:45.321» ищется в дампе как текст.
 * По дампу определяются смещения отсечки (maxRpm) и времён кругов.
 *
 * Запуск: node dump-pages.cjs
 */

const koffi = require('koffi');

const kernel32 = koffi.load('kernel32.dll');

const OpenFileMappingA = kernel32.func(
  'void *OpenFileMappingA(uint32 dwDesiredAccess, bool bInheritHandle, const char *lpName)',
);
const MapViewOfFile = kernel32.func(
  'void *MapViewOfFile(void *hFileMappingObject, uint32 dwDesiredAccess, uint32 dwFileOffsetHigh, uint32 dwFileOffsetLow, size_t dwNumberOfBytesToMap)',
);

const FILE_MAP_READ = 4;

function open(name) {
  const handle = OpenFileMappingA(FILE_MAP_READ, false, name);
  if (!handle) return null;
  return MapViewOfFile(handle, FILE_MAP_READ, 0, 0, 0);
}

function ascii(ptr, offset, length) {
  let text = '';
  for (let index = 0; index < length; index += 1) {
    const code = koffi.decode(ptr, offset + index, 'uint8');
    text += code >= 32 && code < 127 ? String.fromCharCode(code) : '.';
  }
  return text;
}

function wide(ptr, offset, length) {
  let text = '';
  for (let index = 0; index < length; index += 1) {
    const code = koffi.decode(ptr, offset + index * 2, 'uint16');
    text += code >= 32 && code < 0x3000 ? String.fromCharCode(code) : '.';
  }
  return text;
}

function dump(name, size) {
  const ptr = open(name);
  if (!ptr) {
    console.log(`\n=== ${name}: НЕ НАЙДЕНО ===`);
    return;
  }

  console.log(`\n=== ${name}, первые ${size} байт ===`);
  console.log('offset | int32      | float32     | wide (UTF-16)');

  for (let offset = 0; offset < size; offset += 4) {
    const int = koffi.decode(ptr, offset, 'int32');
    const float = koffi.decode(ptr, offset, 'float32');
    const text = wide(ptr, offset, 12);

    console.log(
      `${String(offset).padStart(6)} | ${String(int).padStart(10)} | ${String(Number(float.toPrecision(6))).padStart(11)} | ${text}`,
    );
  }
}

console.log('ASCII в static (версии, машина, трасса):');
const staticPtr = open('Local\\acpmf_static');
console.log(staticPtr ? ascii(staticPtr, 0, 160) : 'НЕ НАЙДЕНО');

dump('Local\\acpmf_static', 260);
dump('Local\\acpmf_graphics', 420);
