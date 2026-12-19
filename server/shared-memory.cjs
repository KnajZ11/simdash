/**
 * Именованные страницы памяти Windows: открыть, закрыть, прочитать.
 *
 * Одна обёртка на все игры — чтобы сервер и диагностика читали одинаково.
 * Наружу отдаётся «просмотр» (`pageView`) с набором функций по смещению:
 * так те же функции чтения можно проверить на обычном Buffer, без игры
 * и без koffi.
 */

const koffi = require('koffi');

const kernel32 = koffi.load('kernel32.dll');

const OpenFileMappingA = kernel32.func(
  'void *OpenFileMappingA(uint32 dwDesiredAccess, bool bInheritHandle, const char *lpName)',
);
const MapViewOfFile = kernel32.func(
  'void *MapViewOfFile(void *hFileMappingObject, uint32 dwDesiredAccess, uint32 dwFileOffsetHigh, uint32 dwFileOffsetLow, size_t dwNumberOfBytesToMap)',
);
const CloseHandle = kernel32.func('bool CloseHandle(void *hObject)');

const FILE_MAP_READ = 4;

/**
 * Открывает маппинг по имени. `null` — страницы нет: игра закрыта, сессия
 * не загружена или игра вообще не пишет эту страницу (тогда не тот профиль).
 */
function openMapping(name) {
  const handle = OpenFileMappingA(FILE_MAP_READ, false, name);
  if (!handle) return null;

  const ptr = MapViewOfFile(handle, FILE_MAP_READ, 0, 0, 0);
  if (!ptr) {
    CloseHandle(handle);
    return null;
  }

  return { handle, ptr };
}

function closeMapping(mapping) {
  const closed = CloseHandle(mapping.handle);
  return Boolean(closed);
}

/**
 * Строка с нулём на конце. В ACC символы двухбайтовые, в AC Evo — обычные
 * однобайтовые, поэтому кодировка задаётся профилем игры.
 */
function readText(ptr, offset, length, encoding) {
  if (encoding === 'utf16') {
    let value = '';
    for (let index = 0; index < length; index += 1) {
      const code = koffi.decode(ptr, offset + index * 2, 'uint16');
      if (code === 0) break;
      value += String.fromCharCode(code);
    }
    return value;
  }

  const bytes = [];
  for (let index = 0; index < length; index += 1) {
    const code = koffi.decode(ptr, offset + index, 'uint8');
    if (code === 0) break;
    bytes.push(code);
  }
  return Buffer.from(bytes).toString('utf8');
}

/** Просмотр страницы по указателю. Тот же набор методов, что у тестового Buffer. */
function pageView(ptr, encoding) {
  return {
    int: (offset) => koffi.decode(ptr, offset, 'int32'),
    float: (offset) => koffi.decode(ptr, offset, 'float32'),
    u8: (offset) => koffi.decode(ptr, offset, 'uint8'),
    i8: (offset) => koffi.decode(ptr, offset, 'int8'),
    u16: (offset) => koffi.decode(ptr, offset, 'uint16'),
    text: (offset, length) => readText(ptr, offset, length, encoding),
  };
}

module.exports = { openMapping, closeMapping, pageView };
