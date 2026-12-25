/**
 * Телеметрия из игры → WebSocket → телефон.
 *
 * Читает страницы shared memory 10 раз в секунду, отдаёт JSON всем
 * подключённым клиентам и пишет каждый замер в `logs/*.jsonl` — из этих
 * логов потом собирается разбор кругов.
 *
 * Игр две раскладки (см. `server/games.cjs`):
 *  - ACC и AC — `Local\acpmf_*`;
 *  - AC Evo — `Local\acevo_pmf_*`.
 * Профиль выбирается по тому, какая страница физики существует: спорить
 * с игрой о том, кто запущен, не нужно.
 *
 * Запуск: node server/telemetry-server.cjs
 * Порт: 8088, отдаёт ws://<адрес ПК>:8088
 *
 * Режим `--fake` гоняет по кругу синтетические значения — чтобы проверить
 * цепочку сервер → телефон без игры. В лог такие замеры не пишутся.
 */

const fs = require('fs');
const path = require('path');

const { WebSocketServer } = require('ws');

const {
  GAMES,
  detectProfile,
  displayBrakeBias,
  isLive,
  readCar,
  readElectronics,
  readGap,
  readLap,
  readMaxRpm,
  readName,
  readPit,
} = require('./games.cjs');
const { openMapping, closeMapping, pageView } = require('./shared-memory.cjs');
const {
  isAms2Live,
  readAms2Car,
  readAms2Gap,
  readAms2Lap,
  readRallyLap,
} = require('./games-extra.cjs');
const { BroadcastClient, playerDelta } = require('./broadcast.cjs');
const { createDiscoveryServer } = require('./discovery.cjs');
const { PAIRING_PAGE_PORT, printPairing, startPairingPage, openPairingBrowser } = require('./pairing.cjs');

const PORT = 8088;
const HZ = 10;

/* ---------- игра ---------- */

/**
 * Текущая игра: профиль, открытые страницы и их маппинги.
 * `pages` — просмотры по указателю; `null` — страница ещё не появилась.
 */
let game = null;

let carName = '';
let trackName = '';
let maxRpm = null;

/* ---------- соперники (Broadcasting API ACC) ---------- */

/** Клиент Broadcasting: подключается к ACC и шлёт события с чужими машинами. */
let broadcastClient = null;

/** Не раньше этого времени пробуем регистрацию снова. */
let broadcastRetryAt = 0;

/** Карточки участников: carId → номер и имя пилота. */
const entryCars = new Map();

/** Последнее обновление каждой машины: позиция, круги, последний круг. */
const carUpdates = new Map();

/** Готовый список соперников, который уходит в сообщение. */
let rivals = [];

/** Состояние поля «круг зачтён»: пока не ожило, время не красится. */
const gate = { alive: false, justOpened: false };

/**
 * Прошло ли время проверять, что игра на месте. Страницы ACC и AC Evo — разные
 * объекты памяти: когда владелец закрывает одну игру и запускает другую, старый
 * маппинг продолжает открываться, но данных в нём уже нет. Без этой проверки
 * сервер так и читал бы мёртвую страницу, а на телефоне «ничего не меняется».
 */
const GAME_CHECK_MS = 1000;

/** Сколько терпим замерший счётчик пакетов, прежде чем считать страницу мёртвой. */
const GAME_STALE_MS = 3000;

let lastCheck = 0;
let lastPacket = -1;
let lastPacketAt = 0;
let lastEmptySent = 0;

/** Страница ещё существует? Открываем и сразу закрываем, чтобы не течь хендлами. */
function pageAlive(name) {
  const mapping = openMapping(name);
  if (!mapping) return false;

  closeMapping(mapping);
  return true;
}

/** Отпускает игру: закрывает маппинги и лог, забывает имена и состояние кругов. */
function dropGame(reason) {
  if (!game) return;

  for (const mapping of game.handles) closeMapping(mapping);

  game = null;
  carName = '';
  trackName = '';
  maxRpm = null;
  namesAnnounced = false;
  gate.alive = false;
  gate.justOpened = false;
  lastPacket = -1;
  lastPacketAt = 0;
  stopBroadcast();
  closeLog();
  console.log(`игра отпущена: ${reason}`);
}

/** Ищет страницу физики по профилям. `null` — ни одна игра не пишет. */
function openGame() {
  for (const profile of GAMES) {
    const mapping = openMapping(profile.pages.physics);
    if (!mapping) continue;

    return {
      profile,
      pages: {
        physics: pageView(mapping.ptr, profile.text),
        graphics: null,
        statics: null,
      },
      handles: [mapping],
    };
  }

  return null;
}

/**
 * Досылает страницу, которая появилась позже физики. Маппинг открываем один
 * раз: повторное открытие на каждом тике утекало бы хендлы.
 */
function openPage(name) {
  if (!game.profile.pages[name]) return null;

  const mapping = openMapping(game.profile.pages[name]);
  if (!mapping) return null;

  game.handles.push(mapping);
  return pageView(mapping.ptr, game.profile.text);
}

/**
 * Читает отсечку, марку машины и трассу. Вызывается на каждом тике: отсечка
 * нужна shift light, а игра заполняет её не мгновенно и меняет при смене
 * машины. В консоль попадают только изменения.
 */
let namesAnnounced = false;

function readStatics() {
  const rpm = readMaxRpm(game.profile, game.pages);
  if (rpm !== null && rpm !== maxRpm) {
    maxRpm = rpm;
    console.log(`отсечка: ${maxRpm} об/мин`);
  }

  if (carName === '') carName = readName(game.profile, game.pages, 'car');
  if (trackName === '') trackName = readName(game.profile, game.pages, 'track');

  if (!namesAnnounced && carName !== '') {
    namesAnnounced = true;
    console.log(`машина: ${carName} / трасса: ${trackName || '?'}`);
  }
}

/** Досылает страницы, которые появились позже физики. */
function ensurePages() {
  game.pages.graphics = game.pages.graphics ?? openPage('graphics');
  game.pages.statics = game.pages.statics ?? openPage('statics');

  // ACC, AC и AC Rally пишут одни и те же страницы `acpmf_*`. Различаем их по
  // статике: у AC 1.16 версия формата 1.7, у AC Rally она пуста и заполнена
  // длина этапа. До открытия статики профиль — ACC; у AC Evo свои страницы,
  // и его по `acpmf_*` не проверяем.
  if (!game.profile.legacy && game.profile.kind !== 'acevo') {
    const detected = detectProfile(game.pages);

    if (detected && detected !== game.profile) {
      game.profile = detected;
      console.log(
        detected.kind === 'rally'
          ? 'формат AC Rally: этап, без кругов, развала и повреждений'
          : 'формат 1.7 — старый AC: проценты повреждений, без MAP/TC/ABS',
      );
    }
  }
}

/* ---------- соперники ---------- */

/**
 * Настройки Broadcasting ACC из её конфига. Файл пишется игрой, когда в ней
 * включён Broadcasting; если его нет — соперников не будет, и это честно.
 * Документы могут лежать и в обычной папке, и в OneDrive; игра пишет JSON в
 * UTF-16LE, поэтому читаем байты и снимаем BOM сами.
 */
function readBroadcastConfig() {
  const home = process.env.USERPROFILE ?? '';
  const candidates = [
    path.join(home, 'Documents', 'Assetto Corsa Competizione', 'Config', 'broadcasting.json'),
    path.join(home, 'OneDrive', 'Документы', 'Assetto Corsa Competizione', 'Config', 'broadcasting.json'),
    path.join(home, 'OneDrive', 'Documents', 'Assetto Corsa Competizione', 'Config', 'broadcasting.json'),
  ];

  for (const file of candidates) {
    try {
      const raw = decodeConfig(fs.readFileSync(file));
      return {
        port: Number(raw.updListenerPort) || null,
        connectionPassword: typeof raw.connectionPassword === 'string' ? raw.connectionPassword : '',
        commandPassword: typeof raw.commandPassword === 'string' ? raw.commandPassword : '',
      };
    } catch {
      /* следующего пути может не быть */
    }
  }

  return null;
}

/** JSON из байтов: игра пишет UTF-16LE (с BOM или без), но принимаем и UTF-8. */
function decodeConfig(bytes) {
  let text;

  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    text = bytes.toString('utf16le').replace(/^\uFEFF/, '');
  } else if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    text = bytes.toString('utf8').slice(3);
  } else {
    // Без BOM различаем по нулевым байтам: у UTF-16LE каждый второй байт
    // у ASCII-символов нулевой.
    let nulls = 0;
    for (let index = 1; index < Math.min(bytes.length, 32); index += 2) {
      if (bytes[index] === 0) nulls += 1;
    }
    text = nulls > 8 ? bytes.toString('utf16le') : bytes.toString('utf8');
  }

  return JSON.parse(text);
}

/** Ключ вида `--broadcast-port=9000` или `--broadcast-password=asd`. */
function cliFlag(name) {
  const prefix = `--${name}=`;
  const arg = process.argv.find((value) => value.startsWith(prefix));
  return arg ? arg.slice(prefix.length) : undefined;
}

/** Подключается к ACC по UDP и слушает машины соперников. */
function startBroadcast() {
  stopBroadcast();

  const config = readBroadcastConfig();
  const port = Number(cliFlag('broadcast-port')) || config?.port;
  if (!port) {
    console.log('соперники: broadcasting.json не найден, вкладка будет пустой');
    broadcastRetryAt = Date.now() + 5000;
    return;
  }

  const client = new BroadcastClient({
    address: '127.0.0.1',
    port,
    connectionPassword: cliFlag('broadcast-password') ?? config.connectionPassword,
    commandPassword: config.commandPassword,
    intervalMs: 250,
  });

  client.on('registered', () => {
    console.log(`соперники: подключён к ACC, порт ${port}`);
    client.requestEntryList();
    client.requestTrackData();
  });

  client.on('entryList', (list) => {
    console.log(`соперники: список участников, ${list.ids.length} машин`);
  });

  client.on('entryCar', (card) => {
    const driver =
      card.drivers[Math.max(0, card.currentDriverId ?? 0)] ?? card.drivers[0];
    entryCars.set(card.id, {
      number: card.raceNumber,
      name: driver?.shortName || driver?.firstName || card.teamName || '?',
    });
    console.log(`соперники: машина ${card.id}, №${card.raceNumber}, ${driver?.shortName || '?'}`);
  });

  client.on('track', (data) => {
    console.log(`соперники: трасса ${data.name}`);
  });

  client.on('car', (update) => {
    carUpdates.set(update.carId, update);
  });

  client.on('error', (error) => {
    console.log(`соперники: ${error.message}`);
  });

  broadcastClient = client;
  client.connect('SimDash MV').then((ok) => {
    if (!ok) {
      console.log('соперники: игра не ответила на регистрацию, повтор через 5 с');
      stopBroadcast();
      broadcastRetryAt = Date.now() + 5000;
    }
  });
}

/** Отключает Broadcasting и чистит список соперников. */
function stopBroadcast() {
  if (broadcastClient) {
    broadcastClient.close();
    broadcastClient = null;
  }
  entryCars.clear();
  carUpdates.clear();
  rivals = [];
  /* Разрешаем повторное подключение сразу: иначе после перезапуска игры
     вкладка соперников оставалась пустой, а клиент не переподключался. */
  broadcastRetryAt = 0;
}

/**
 * Включает Broadcasting, когда запущена именно ACC. У AC и AC Evo этого
 * протокола нет: там вкладка соперников остаётся пустой по делу.
 * При неудачной регистрации повторяем через 5 секунд, а не каждый тик.
 */
function maybeStartBroadcast(now) {
  if (game.profile.id === 'acc') {
    if (!broadcastClient && now >= broadcastRetryAt) {
      startBroadcast();
    }
  } else if (broadcastClient) {
    stopBroadcast();
  }
}

/** Собирает список соперников из карточек и последних обновлений машин. */
function buildRivals() {
  const list = [];

  /* 0 и 2147483647 — «круга ещё не было» (это int32 max, сентинел ACC/Broadcasting). */
  const lapTime = (value) =>
    typeof value === 'number' && value > 0 && value !== 2147483647 ? value : null;

  for (const [carId, card] of entryCars) {
    const update = carUpdates.get(carId);

    list.push({
      id: carId,
      position: update?.position ?? 0,
      number: card.number,
      name: card.name,
      laps: update?.laps ?? 0,
      lastLap: lapTime(update?.lastLap?.lapTimeMs),
      delta: update?.delta && Math.abs(update.delta) < 3_600_000 ? update.delta : null,
      inPit: update ? ['pitlane', 'pitentry', 'pitexit'].includes(update.location) : false,
    });
  }

  /* Лидер — машина на позиции 1. Отставание по последнему кругу от него.
     `bestSessionLap` Broadcasting держит сентинелом, `lastLap` в заезде есть. */
  let leaderLast = null;
  for (const rival of list) {
    if (rival.position === 1 && rival.lastLap !== null) {
      leaderLast = rival.lastLap;
      break;
    }
  }
  for (const rival of list) {
    rival.gapToLeader =
      rival.lastLap !== null && leaderLast !== null ? rival.lastLap - leaderLast : null;
  }

  list.sort((left, right) => {
    const leftPos = left.position || Number.MAX_SAFE_INTEGER;
    const rightPos = right.position || Number.MAX_SAFE_INTEGER;
    return leftPos - rightPos;
  });

  return list;
}

/* ---------- запись ---------- */

const logDir = path.join(__dirname, 'logs');
fs.mkdirSync(logDir, { recursive: true });

function logName() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}.jsonl`;
}

let stream = null;
let samples = 0;

function openLog() {
  stream = fs.createWriteStream(path.join(logDir, logName()), { flags: 'a' });
  samples = 0;
}

function closeLog() {
  if (!stream) return;
  stream.end();
  console.log(`лог закрыт: ${samples} замеров`);
  stream = null;
  samples = 0;
}

/* ---------- сервер ---------- */

// Один порт на всё: WebSocket для телеметрии и GET /simdash для автопоиска.
// Телефон сканирует свою подсеть и находит ПК сам, без QR и ручного IP.
const httpServer = createDiscoveryServer({
  port: PORT,
  getGame: () => game?.profile?.id ?? null,
});
const wss = new WebSocketServer({ server: httpServer });
const clients = new Set();

wss.on('connection', (socket) => {
  clients.add(socket);
  console.log(`клиент подключился, всего ${clients.size}`);
  socket.on('close', () => {
    clients.delete(socket);
    console.log(`клиент отключился, всего ${clients.size}`);
  });
});

wss.on('error', (error) => {
  console.error(`WebSocket: ${error.message}`);
});

httpServer.on('error', (error) => {
  console.error(`порт ${PORT} не открылся: ${error.message}`);
  console.error('Закройте другую копию SIMDASH-Сервер или программу, занявшую порт 8088.');
  process.exit(1);
});

httpServer.listen(PORT, () => {
  console.log(`сервер слушает порт ${PORT}`);
  printPairing({ port: PORT });

  // Запуск из SIMDASH-Server.exe: та же инструкция крупным QR открывается в
  // браузере на 127.0.0.1:8089 — новичку не нужно читать консоль.
  if (process.argv.includes('--open-browser')) {
    const page = startPairingPage({ port: PAIRING_PAGE_PORT, pairingPort: PORT });
    page.once('listening', () => openPairingBrowser(`http://127.0.0.1:${PAIRING_PAGE_PORT}/`));
  }
});

function broadcast(message) {
  const text = JSON.stringify(message);
  for (const socket of clients) {
    if (socket.readyState === 1) socket.send(text);
  }
}

/* ---------- синтетика ---------- */

/** Начало синтетической сессии: по нему считаются круги. */
const FAKE_START = Date.now();

/**
 * Синтетический замер для проверки без игры: медленный круг на 9 секунд,
 * газ, тормоз, передачи и обороты меняются согласованно.
 */
function fakeSample() {
  // Круг и счётчик кругов считаются от одного начала: иначе положение на
  // трассе и номер круга расходятся, и накопление эталона рвётся не по-настоящему.
  const elapsed = Date.now() - FAKE_START;
  const lapIndex = Math.floor(elapsed / 9000);
  const into = elapsed % 9000;
  const cycle = into / 1000;

  const gas = cycle < 5.5 ? Math.min(1, Math.max(0, (cycle - 0.8) / 0.6)) : 0;
  const brake = cycle >= 5.5 && cycle < 7 ? Math.min(1, (cycle - 5.5) / 0.5) : 0;
  const speed = Math.round(60 + 140 * Math.sin((cycle / 9) * Math.PI * 2) ** 2);

  /* Круги разной длины: без этого дельта всегда 0.000 и её не проверить. */
  const bias = [0, 600, -400][lapIndex % 3];
  const before = [0, 600, -400][(lapIndex + 2) % 3];

  return {
    gas: Number(gas.toFixed(3)),
    brake: Number(brake.toFixed(3)),
    steer: Number((Math.sin(cycle * 1.4) * 0.4).toFixed(3)),
    speed,
    gear: Math.min(9, 2 + Math.round(speed / 30)),
    rpm: Math.min(7000, 2500 + Math.round(speed * 23)),
    fuel: Number((60 - elapsed / 400000).toFixed(2)),
    maxRpm: 7000,
    slip: [0, 0, 0, 0],
    pressure: [25.1, 25.3, 24.9, 25.1],
    tyres: [72.4, 73.1, 68.9, 69.5],
    camber: [-3.2, -3.2, -3.8, -3.8],
    /* Износ долей: перед лев. стёрт сильнее — так видно разницу колёс. */
    wear: [0.12, 0.08, 0.05, 0.05],
    brakeTemp: [320, 335, 290, 305],
    pitLimiter: into > 6500 && into < 7800,
    damage: [0, 0, 0, 0, 0.12],
    suspension: [0, 0.18, 0, 0],
    electronics: { map: 4, tc: 4, tcCut: 1, abs: 3, brakeBias: 52.4 },
    pit: {
      fuelPerLap: 2.8,
      pitWindowStart: 10,
      pitWindowEnd: 20,
      mandatoryLeft: 1,
      inPitLane: false,
      inPit: false,
      compound: 'dry',
    },
    lap: {
      current: into + Math.round((into / 9000) * bias),
      last: 9000 + before,
      best: 8600,
      count: 3 + lapIndex,
      position: 7,
      sector: 2,
      progress: Number((into / 9000).toFixed(4)),
      /* Раз в три круга срез — так видно и зелёное, и красное время. */
      valid: lapIndex % 3 !== 2,
    },
    gap: { ahead: 1200, behind: 800 },
  };
}

const FAKE = process.argv.includes('--fake');

/** Синтетический список соперников для `--fake`: фиксированные пять машин. */
function fakeRivals() {
  return [
    { position: 1, number: 23, name: 'RAD', laps: 9, lastLap: 85200, gapToLeader: null, delta: null, inPit: false },
    { position: 2, number: 11, name: 'VET', laps: 9, lastLap: 85900, gapToLeader: 700, delta: 700, inPit: false },
    { position: 3, number: 7, name: 'HAM', laps: 9, lastLap: 86150, gapToLeader: 950, delta: 950, inPit: false },
    { position: 4, number: 42, name: 'YOU', laps: 9, lastLap: 87000, gapToLeader: 1800, delta: 1800, inPit: false },
    { position: 5, number: 5, name: 'NOR', laps: 8, lastLap: 90500, gapToLeader: 5300, delta: 5300, inPit: true },
  ];
}

/* ---------- тик ---------- */

function tick() {
  if (FAKE) {
    const sample = fakeSample();
    broadcast({
      live: true,
      t: Date.now(),
      game: 'fake',
      sample,
      electronics: sample.electronics,
      pit: sample.pit,
      rivals: fakeRivals(),
    });
    return;
  }

  const now = Date.now();
  /** Счётчик записи: у ACC/AC/AC Rally/Rally/Evo — packetId в нуле, у AMS2 — mSequenceNumber. */
  const packetOf = (target) => target.pages.physics.int(target.profile.packetOffset ?? 0);

  // Раз в секунду проверяем, что читаем живую память: страница могла исчезнуть
  // вместе с закрытой игрой, а счётчик пакетов — замереть, если маппинг остался
  // от прошлого запуска той же игры.
  if (now - lastCheck >= GAME_CHECK_MS) {
    lastCheck = now;

    if (game && !pageAlive(game.profile.pages.physics)) {
      dropGame('страница физики исчезла');
    } else if (game) {
      const packet = packetOf(game);

      if (packet !== lastPacket) {
        lastPacket = packet;
        lastPacketAt = now;
      } else if (now - lastPacketAt > GAME_STALE_MS) {
        dropGame('счётчик пакетов замер');
      }
    }
  }

  if (!game) {
    game = openGame();
    if (!game) {
      // Игры нет: телефон должен видеть пустоту, а не цифры прошлой сессии.
      // Шлём раз в секунду, а не 10 раз: связи нет — торопиться некуда.
      if (now - lastEmptySent >= GAME_CHECK_MS) {
        lastEmptySent = now;
        broadcast({ live: false, t: now, game: null, sample: null, electronics: null, rivals: [] });
      }
      return;
    }

    lastPacket = packetOf(game);
    lastPacketAt = now;
    openLog();
    ensurePages();
    maybeStartBroadcast(now);
    console.log(`игра: ${game.profile.title}`);
    readStatics();
  }

  ensurePages();
  maybeStartBroadcast(now);
  readStatics();

  const kind = game.profile.kind;
  const car =
    kind === 'ams2'
      ? readAms2Car(game.profile, game.pages.physics)
      : readCar(game.profile, game.pages.physics);
  const electronics = readElectronics(game.profile, game.pages);

  // Приборка ACC показывает баланс со смещением модели (Appendix 4): сырое
  // 0.655 у BMW M4 GT3 — это 51.5 на экране. Модель ещё не прочитана или её
  // нет в таблице — прочерк, а не число с чужой шкалы.
  if (electronics && game.profile.id === 'acc') {
    electronics.brakeBias = displayBrakeBias(electronics.brakeBias, carName);
  }
  const pit = readPit(game.profile, game.pages);
  const lap =
    kind === 'ams2'
      ? readAms2Lap(game.profile, game.pages.physics)
      : kind === 'rally'
        ? readRallyLap(game.pages.graphics, game.pages.statics)
        : readLap(game.profile, game.pages.graphics, gate);
  const gap =
    kind === 'ams2'
      ? readAms2Gap(game.profile, game.pages.physics)
      : readGap(game.profile, game.pages.graphics);

  if (gate.justOpened && game.profile.graphics?.valid) {
    gate.justOpened = false;
    const offset = game.profile.graphics.valid.offset;
    console.log(`зачёт круга: поле на ${offset} ожило (${game.profile.title})`);
  }

  // В пит-лейне «круг зачтён» ничего не значит: показывать время зелёным там
  // — врать, будто идёт засчитываемый круг. На треке поле снова оживает.
  if (lap && (pit?.inPit === true || pit?.inPitLane === true)) {
    lap.valid = null;
  }

  // В гонке ACC не пишет дельту в общую память: `iDeltaLapTime` стоит нулём
  // весь заезд. Ту же дельту к лучшему кругу Broadcasting отдаёт для каждой
  // машины — берём свою, когда игра своё поле не заполнила.
  if (lap && lap.delta === null) {
    lap.delta = playerDelta(carUpdates, lap);
  }

  const sample = { ...car, maxRpm, electronics, lap, gap };

  // Нули в гараже — не замер: телефон должен показать прочерки, а не нули.
  // Настройки руля и состояние пита при этом остаются в сообщении: игра
  // отдаёт их и без движения, и это реальные значения, а не догадка.
  const live =
    kind === 'ams2'
      ? isAms2Live(game.profile, game.pages.physics, car)
      : isLive(game.profile, car, game.pages.graphics);

  if (!live) {
    broadcast({ live: false, t: now, game: game.profile.id, sample: null, electronics, pit, rivals: buildRivals() });
    return;
  }

  broadcast({ live: true, t: now, game: game.profile.id, sample, electronics, pit, rivals: buildRivals() });
  stream.write(
    `${JSON.stringify({ t: now, game: game.profile.id, car: carName, track: trackName, ...sample })}\n`,
  );
  samples += 1;

  // Лог разрастается быстрее 10 МБ в час — режем по 500 000 строк.
  if (samples >= 500000) {
    closeLog();
    openLog();
  }
}

setInterval(tick, 1000 / HZ);

process.on('SIGINT', () => {
  stopBroadcast();
  closeLog();
  process.exit(0);
});
