/* Разовый слепок graphics: круги, дельта, флаги хвоста страницы.
   Запускать при запущенной ACC. */
const koffi = require('koffi');
const k = koffi.load('kernel32.dll');
const open = k.func('void *OpenFileMappingA(uint32, bool, const char *)');
const map = k.func('void *MapViewOfFile(void *, uint32, uint32, uint32, size_t)');
const h = open(4, false, 'Local\\acpmf_graphics');
if (!h) { console.log('нет маппинга graphics'); process.exit(0); }
const p = map(h, 4, 0, 0, 0);
const int = (o) => koffi.decode(p, o, 'int32');
const flt = (o) => koffi.decode(p, o, 'float32');

const KNOWN = {
  132: 'completedLaps', 136: 'position', 140: 'iCurrentTime', 144: 'iLastTime',
  148: 'iBestTime', 164: 'sectorIndex', 248: 'progress(float)',
  1360: 'iDeltaLapTime', 1392: 'iEstimatedLapTime?', 1400: 'isDeltaPositive',
  1404: 'iSplit', 1408: 'isValidLap', 1484: 'missingMandatoryPits',
};
console.log('== известные ==');
for (const [off, name] of Object.entries(KNOWN)) {
  console.log(`${off} ${name}: ${int(Number(off))}`);
}
console.log('progress float:', flt(248).toFixed(4));

console.log('== флаги 0/1 в хвосте 1280..1500 ==');
for (let off = 1280; off <= 1500; off += 4) {
  const v = int(off);
  if (v === 0 || v === 1) console.log(`${off}: ${v}`);
}
