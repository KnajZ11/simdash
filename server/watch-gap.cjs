/*
 * Следит за кандидат-смещениями gapAhead/gapBehind (1580/1584), пока идёт
 * гонка, и пишет рядом позиции машин из Broadcasting — чтобы по логу сверить,
 * какие два int действительно равны отставанию впереди/позади.
 *
 * Запуск: node server/watch-gap.cjs [порт]
 * Пишет в server/logs/gap-watch.jsonl, останавливается по Ctrl+C.
 */
const fs = require('node:fs');
const path = require('node:path');
const { openMapping, closeMapping, pageView } = require('./shared-memory.cjs');
const { BroadcastClient } = require('./broadcast.cjs');

/** Порт и пароль из broadcasting.json — тот же файл, что читает сервер. */
function readBroadcastConfig() {
  const home = process.env.USERPROFILE ?? '';
  const candidates = [
    path.join(home, 'Documents', 'Assetto Corsa Competizione', 'Config', 'broadcasting.json'),
    path.join(home, 'OneDrive', 'Документы', 'Assetto Corsa Competizione', 'Config', 'broadcasting.json'),
    path.join(home, 'OneDrive', 'Documents', 'Assetto Corsa Competizione', 'Config', 'broadcasting.json'),
  ];

  for (const file of candidates) {
    try {
      const bytes = fs.readFileSync(file);
      const text = bytes.toString('utf16le').replace(/^\uFEFF/, '');
      const raw = JSON.parse(text);
      return {
        port: Number(raw.updListenerPort) || null,
        connectionPassword: typeof raw.connectionPassword === 'string' ? raw.connectionPassword : '',
      };
    } catch {
      /* следующего пути может не быть */
    }
  }

  return null;
}

const config = readBroadcastConfig();
const port = Number(process.argv[2]) || config?.port;
const file = path.join(__dirname, 'logs', 'gap-watch.jsonl');

const updates = new Map();
let graphics = null;
let physics = null;
let gMapping = null;
let pMapping = null;

const client = new BroadcastClient({
  address: '127.0.0.1',
  port,
  connectionPassword: config?.connectionPassword ?? '',
  commandPassword: '',
  intervalMs: 250,
});

client.on('registered', () => client.requestEntryList());
client.on('car', (update) => updates.set(update.carId, update));
client.on('error', () => {});

client.connect('SimDash gap watch').then(() => console.log('broadcasting подключён'));

function openPages() {
  if (gMapping) return true;
  gMapping = openMapping('Local\\acpmf_graphics');
  pMapping = openMapping('Local\\acpmf_physics');
  if (!gMapping || !pMapping) {
    if (gMapping) closeMapping(gMapping);
    if (pMapping) closeMapping(pMapping);
    gMapping = null;
    pMapping = null;
    return false;
  }
  graphics = pageView(gMapping.ptr, 'utf16');
  physics = pageView(pMapping.ptr, 'utf16');
  return true;
}

setInterval(() => {
  if (!openPages()) return;

  const position = graphics.int(136);
  const current = graphics.int(140);
  const speed = physics.float(28);
  const progress = graphics.float(248);

  // Окно int'ов вокруг кандидатов: 1572..1592.
  const tail = {};
  for (let offset = 1572; offset <= 1592; offset += 4) {
    tail[offset] = graphics.int(offset);
  }

  const cars = [...updates.values()]
    .map((update) => ({
      pos: update.position,
      spline: update.splinePosition,
      kmh: update.kmh,
    }))
    .sort((left, right) => left.spline - right.spline);

  const row = { t: Date.now(), position, current, speed: +speed.toFixed(1), progress: +progress.toFixed(4), tail, cars };
  fs.appendFileSync(file, `${JSON.stringify(row)}\n`);
}, 1000);

console.log(`пишу в ${file} — жду страницы игры`);
