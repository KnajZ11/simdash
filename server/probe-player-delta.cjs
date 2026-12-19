/*
 * Проверка дельты игрока из Broadcasting: сверяем машину с общей памятью
 * по позиции, числу кругов и времени последнего круга.
 * Запуск: node server/probe-player-delta.cjs [порт]
 */
const { openMapping, closeMapping, pageView } = require('./shared-memory.cjs');
const { BroadcastClient, playerDelta } = require('./broadcast.cjs');

const port = Number(process.argv[2]) || 9000;

const mapping = openMapping('Local\\acpmf_graphics');
if (!mapping) {
  console.log('страницы графики нет — игра закрыта?');
  process.exit(1);
}

const graphics = pageView(mapping.ptr, 'utf16');
const lap = {
  count: graphics.int(132),
  position: graphics.int(136),
  current: graphics.int(140),
  last: graphics.int(144),
  best: graphics.int(148),
  progress: Number(graphics.float(248).toFixed(4)),
  delta: graphics.int(1360),
};

console.log('память игры:', JSON.stringify(lap));

const client = new BroadcastClient({
  address: '127.0.0.1',
  port,
  connectionPassword: '',
  commandPassword: '',
  intervalMs: 250,
});

const updates = new Map();

client.on('registered', () => {
  client.requestEntryList();
  client.requestTrackData();
});
client.on('car', (update) => updates.set(update.carId, update));
client.on('error', (error) => console.log('ошибка:', error.message));

client
  .connect('SimDash probe')
  .then((ok) => {
    console.log(ok ? 'broadcasting подключён' : 'broadcasting не ответил');
    if (!ok) process.exit(1);

    setTimeout(() => {
      for (const update of updates.values()) {
        console.log(
          `car ${update.carId}: поз ${update.position}, круги ${update.laps}, ` +
            `посл ${update.lastLap?.lapTimeMs}, дельта ${update.delta}`,
        );
      }

      console.log('дельта игрока по памяти игры:', playerDelta(updates, lap));

      // Страницы в меню обнулены — проверим поиск на живой машине из потока.
      const sample = [...updates.values()].find((item) => item.position > 1);
      if (sample) {
        const synthetic = {
          count: sample.laps,
          position: sample.position,
          last: sample.lastLap?.lapTimeMs ?? null,
        };
        console.log(
          `проверка на машине ${sample.carId} (${JSON.stringify(synthetic)}):`,
          playerDelta(updates, synthetic),
        );
      }

      client.close();
      closeMapping(mapping);
      process.exit(0);
    }, 3000);
  })
  .catch((error) => {
    console.log('ошибка подключения:', error.message);
    process.exit(1);
  });
