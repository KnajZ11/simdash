/* Слепок graphics + physics для сверки кругов, дельты и баланса.
   Запускать при запущенной ACC. */
const koffi = require('koffi');
const k = koffi.load('kernel32.dll');
const open = k.func('void *OpenFileMappingA(uint32, bool, const char *)');
const map = k.func('void *MapViewOfFile(void *, uint32, uint32, uint32, size_t)');

function view(name) {
  const h = open(4, false, name);
  if (!h) return null;
  const p = map(h, 4, 0, 0, 0);
  return {
    int: (o) => koffi.decode(p, o, 'int32'),
    float: (o) => koffi.decode(p, o, 'float32'),
  };
}

const g = view('Local\\acpmf_graphics');
const ph = view('Local\\acpmf_physics');
if (!g || !ph) { console.log('нет маппинга'); process.exit(0); }

console.log('== круги (graphics) ==');
for (const [off, name] of [[132, 'completedLaps'], [136, 'position'], [140, 'iCurrentTime'], [144, 'iLastTime'], [148, 'iBestTime'], [164, 'sector']]) {
  console.log(`${off} ${name}: ${g.int(off)}`);
}
console.log('progress(float 248):', g.float(248).toFixed(4));

console.log('== хвост graphics (дельта/зачёт) ==');
for (let off = 1356; off <= 1420; off += 4) {
  console.log(`${off}: int=${g.int(off)} float=${g.float(off).toFixed(2)}`);
}

console.log('== физика (баланс 564) ==');
console.log('brakeBias(564) float:', ph.float(564).toFixed(4));
console.log('brakeBias(564) int:', ph.int(564));
console.log('соседи 556..572:');
for (let off = 556; off <= 572; off += 4) {
  console.log(`  ${off}: float=${ph.float(off).toFixed(3)} int=${ph.int(off)}`);
}
