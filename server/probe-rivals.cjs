/*
 * Дамп полного RealtimeCarUpdate из Broadcasting: круги, дельта и все три
 * круга (лучший, последний, текущий) с флагами. Чтобы понять, что ACC реально
 * отдаёт для чужих машин. Запуск: node server/probe-rivals.cjs [порт]
 */
const { BroadcastClient } = require('./broadcast.cjs');

const port = Number(process.argv[2]) || 9000;
const updates = new Map();

const client = new BroadcastClient({
  address: '127.0.0.1',
  port,
  connectionPassword: 'asd',
  commandPassword: '',
  intervalMs: 250,
});

client.on('registered', () => client.requestEntryList());
client.on('car', (update) => updates.set(update.carId, update));
client.on('error', (error) => console.log('ошибка:', error.message));

client.connect('SimDash rivals probe').then((ok) => {
  if (!ok) {
    console.log('не ответил');
    process.exit(1);
  }
  console.log('слушаю 15 с...');

  setTimeout(() => {
    const cars = [...updates.values()].sort((a, b) => (a.position || 99) - (b.position || 99));
    for (const car of cars) {
      const lap = (l) => (l ? `ms=${l.lapTimeMs} inv=${l.invalid ? 1 : 0} best=${l.validForBest ? 1 : 0}` : 'null');
      console.log(
        `car ${car.carId} поз ${car.position} круги ${car.laps} дельта ${car.delta} км/ч ${car.kmh}\n` +
          `  best=${lap(car.bestSessionLap)}\n  last=${lap(car.lastLap)}\n  cur=${lap(car.currentLap)}`,
      );
    }
    client.close();
    process.exit(0);
  }, 15000);
});
