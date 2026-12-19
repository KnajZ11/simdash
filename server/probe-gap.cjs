/*
 * Проверка смещений gapAhead/gapBehind (кандидаты 1580/1584) живым заездом.
 * Печатает окно int'ов из хвоста графики и позиции машин из Broadcasting,
 * чтобы найти, какие два поля равны отставанию до машины впереди/позади.
 *
 * Запуск во время гонки: node server/probe-gap.cjs [порт]
 */
const { openMapping, closeMapping, pageView } = require('./shared-memory.cjs');
const { BroadcastClient } = require('./broadcast.cjs');

const port = Number(process.argv[2]) || 9000;

const gMapping = openMapping('Local\\acpmf_graphics');
const pMapping = openMapping('Local\\acpmf_physics');

if (!gMapping || !pMapping) {
  console.log('страниц нет — запусти гонку');
  if (gMapping) closeMapping(gMapping);
  if (pMapping) closeMapping(pMapping);
  process.exit(1);
}

const graphics = pageView(gMapping.ptr, 'utf16');
const physics = pageView(pMapping.ptr, 'utf16');

console.log('память: position', graphics.int(136), 'current', graphics.int(140), 'speed', physics.float(28).toFixed(1), 'progress', graphics.float(248).toFixed(4));

console.log('хвост графики, int:');
const tail = [];
for (let offset = 1572; offset <= 1592; offset += 4) {
  tail.push(`${offset}=${graphics.int(offset)}`);
}
console.log(tail.join('  '));

const client = new BroadcastClient({
  address: '127.0.0.1',
  port,
  connectionPassword: '',
  commandPassword: '',
  intervalMs: 250,
});

client.on('registered', () => {
  client.requestEntryList();
});

const updates = new Map();
client.on('car', (update) => updates.set(update.carId, update));

client.connect('SimDash gap probe').then((ok) => {
  if (!ok) {
    console.log('broadcasting не ответил');
    finish();
    return;
  }

  setTimeout(() => {
    console.log('машины из Broadcasting (позиция, spline, км/ч):');
    for (const update of updates.values()) {
      console.log(
        `  поз ${update.position} spline ${update.splinePosition?.toFixed(3)} ${update.kmh} км/ч`,
      );
    }
    finish();
  }, 3000);
});

function finish() {
  client.close();
  closeMapping(gMapping);
  closeMapping(pMapping);
  process.exit(0);
}
