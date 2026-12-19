/**
 * Что игра пишет в память прямо сейчас: какие страницы существуют и что в них.
 *
 * Нужен, когда приложение показывает прочерки: по выводу видно, дело в игре
 * (страниц нет, сессия не загружена) или в наших смещениях (страницы есть,
 * а цифры нули или мусор).
 *
 * Запуск (игру открыть, сессию загрузить):
 *   node server/probe-games.cjs
 *   node server/probe-games.cjs --once        # один замер вместо десяти
 *   node server/probe-games.cjs --game acevo  # только AC Evo
 */

const {
  GAMES,
  isLive,
  readCar,
  readElectronics,
  readLap,
  readMaxRpm,
  readName,
} = require('./games.cjs');
const { openMapping, pageView } = require('./shared-memory.cjs');

const SAMPLE_MS = 500;
const SAMPLE_COUNT = 10;
const PAGES = ['physics', 'graphics', 'statics'];

const args = process.argv.slice(2);
const once = args.includes('--once');
const only = args.includes('--game') ? args[args.indexOf('--game') + 1] : null;

function openPages(profile) {
  const pages = { physics: null, graphics: null, statics: null };
  const missing = [];

  for (const name of PAGES) {
    const mapping = openMapping(profile.pages[name]);
    if (!mapping) {
      missing.push(name);
      continue;
    }
    pages[name] = pageView(mapping.ptr, profile.text);
  }

  return { pages, missing };
}

function describe(profile, pages) {
  const lines = [];
  const car = readName(profile, pages, 'car');
  const track = readName(profile, pages, 'track');
  const rpm = readMaxRpm(profile, pages);

  lines.push(`игра: ${car || '?'} / трасса: ${track || '?'}`);
  lines.push(`отсечка: ${rpm ?? '—'}`);

  for (const version of profile.versions ?? []) {
    const page = pages[version.page ?? 'statics'];
    const value = page ? page.text(version.offset, version.length) : '—';
    lines.push(`${version.title}: ${value || '—'}`);
  }

  if (profile.status && pages.graphics) {
    lines.push(`состояние: ${pages.graphics.int(profile.status.offset)} (2 — едем, 3 — пауза)`);
  }

  return lines;
}

/** Одна строка замера: только то, что видно на приборке. */
function line(profile, pages, gate) {
  const car = readCar(profile, pages.physics);
  const lap = readLap(profile, pages.graphics, gate);

  const wheels = (values) => values.map((value) => value.toFixed(1)).join(' ');

  const parts = [
    `v=${car.speed}`,
    `g=${car.gear}`,
    `rpm=${car.rpm}`,
    `fuel=${car.fuel}`,
    `tyres=${wheels(car.tyres)}`,
    `brakes=${car.brakeTemp.join(' ')}`,
    `press=${wheels(car.pressure)}`,
  ];

  if (lap) {
    parts.push(
      `lap=${lap.current ?? '—'}/${lap.last ?? '—'}/${lap.best ?? '—'}`,
      `n=${lap.count}`,
      `pos=${lap.position}`,
      `npos=${lap.progress}`,
      `valid=${lap.valid === null ? '—' : lap.valid ? 'да' : 'нет'}`,
    );
  }

  const electronics = readElectronics(profile, pages);
  if (electronics) {
    const shown = [electronics.map, electronics.tc, electronics.tcCut, electronics.abs];
    const bias = electronics.brakeBias;
    parts.push(
      `MAP=${shown[0] ?? '—'}`,
      `TC1=${shown[1] ?? '—'}`,
      `TC2=${shown[2] ?? '—'}`,
      `ABS=${shown[3] ?? '—'}`,
      `BB=${bias === null ? '—' : Number(bias.toFixed(3))}`,
    );
  }

  parts.push(`live=${isLive(profile, car, pages.graphics) ? 'да' : 'нет'}`);

  return parts.join('  ');
}

function probe(profile) {
  console.log(`\n=== ${profile.title} (${profile.id}) ===`);

  const first = openPages(profile);

  if (!first.pages.physics) {
    console.log('страницы нет — игра не запущена или сессия не загружена');
    console.log(`ждал: ${profile.pages.physics}`);
    return;
  }

  console.log(`страница есть: ${profile.pages.physics}`);
  if (first.missing.length > 0) console.log(`не открылись: ${first.missing.join(', ')}`);

  for (const text of describe(profile, first.pages)) console.log(text);

  if (once) {
    console.log(line(profile, first.pages, { alive: false }));
    return;
  }

  const gate = { alive: false, justOpened: false };
  let previous = null;
  let moving = false;

  for (let index = 0; index < SAMPLE_COUNT; index += 1) {
    const shown = line(profile, first.pages, gate);
    console.log(shown);
    if (previous !== null && shown !== previous) moving = true;
    previous = shown;
    sleep(SAMPLE_MS);
  }

  console.log(
    moving
      ? 'значения меняются — раскладка та, что нужно'
      : 'значения стоят — машина в гараже, круг не начат или смещения не те',
  );
}

/** Пауза без зависимостей: ждём на семафоре, не сжигая процессор. */
function sleep(milliseconds) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}

const selected = only ? GAMES.filter((profile) => profile.id === only) : GAMES;

if (selected.length === 0) {
  console.log(`неизвестная игра «${only}», есть: ${GAMES.map((g) => g.id).join(', ')}`);
} else {
  for (const profile of selected) probe(profile);
}
