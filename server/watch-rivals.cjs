/*
 * Логирует, что Broadcasting реально отдаёт для каждой машины во время сессии:
 * круги, последний круг, лучший круг сессии и дельту. Нужен, чтобы понять,
 * какие из этих полей ACC заполняет (а какие держит сентинелом 2147483647).
 *
 * Запуск: node server/watch-rivals.cjs [порт]
 * Пишет в server/logs/rivals-watch.jsonl.
 */
const fs = require('node:fs');
const path = require('node:path');
const { BroadcastClient } = require('./broadcast.cjs');

function readConfig() {
  const home = process.env.USERPROFILE ?? '';
  const files = [
    path.join(home, 'Documents', 'Assetto Corsa Competizione', 'Config', 'broadcasting.json'),
    path.join(home, 'OneDrive', 'Документы', 'Assetto Corsa Competizione', 'Config', 'broadcasting.json'),
    path.join(home, 'OneDrive', 'Documents', 'Assetto Corsa Competizione', 'Config', 'broadcasting.json'),
  ];
  for (const file of files) {
    try {
      const raw = JSON.parse(fs.readFileSync(file).toString('utf16le').replace(/^\uFEFF/, ''));
      return {
        port: Number(raw.updListenerPort) || 9000,
        password: typeof raw.connectionPassword === 'string' ? raw.connectionPassword : '',
      };
    } catch {
      /* дальше */
    }
  }
  return { port: 9000, password: '' };
}

const config = readConfig();
const port = Number(process.argv[2]) || config.port;
const file = path.join(__dirname, 'logs', 'rivals-watch.jsonl');

const updates = new Map();

const client = new BroadcastClient({
  address: '127.0.0.1',
  port,
  connectionPassword: config.password,
  commandPassword: '',
  intervalMs: 250,
});

client.on('registered', () => client.requestEntryList());
client.on('car', (update) => updates.set(update.carId, update));
client.on('error', () => {});

client.connect('SimDash rivals watch').then(() => console.log('подключён'));

setInterval(() => {
  if (updates.size === 0) return;

  const cars = [...updates.values()].map((car) => ({
    id: car.carId,
    pos: car.position,
    laps: car.laps,
    delta: car.delta,
    kmh: car.kmh,
    last: car.lastLap ? car.lastLap.lapTimeMs : null,
    best: car.bestSessionLap ? car.bestSessionLap.lapTimeMs : null,
  }));

  fs.appendFileSync(file, `${JSON.stringify({ t: Date.now(), cars })}\n`);
}, 1000);

console.log(`пишу в ${file}`);
