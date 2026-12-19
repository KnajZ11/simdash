/**
 * Что игра пишет в повреждения: сырые значения без перестановок.
 *
 * Нужен, когда зоны на экране «Повреждения» не совпадают с местом удара:
 * по выводу видно, какой индекс растёт от удара в нос, в корму и в борт,
 * а заодно — в каком масштабе идут повреждения подвески (0…1 или проценты).
 *
 * Запуск (игра открыта, машина на трассе):
 *   node server/probe-damage.cjs          # печатает изменения
 *   node server/probe-damage.cjs --once   # один замер
 */

const { GAMES, detectProfile } = require('./games.cjs');
const { openMapping, closeMapping, pageView } = require('./shared-memory.cjs');

const SAMPLE_MS = 250;
const once = process.argv.includes('--once');

/** Подписи — порядок из документации ACC; AC подтверждает его живьём. */
const NAMES = ['перед', 'зад', 'лево', 'право', 'центр'];
const WHEELS = ['ПЛ', 'ПП', 'ЗЛ', 'ЗП'];

function openPhysics(profile) {
  const mapping = openMapping(profile.pages.physics);
  if (!mapping) return null;

  return pageView(mapping.ptr, profile.text);
}

/** ACC и AC делят страницы, поэтому профиль уточняем по версии формата. */
function detect(gameProfile) {
  const mapping = openMapping(gameProfile.pages.statics);
  if (!mapping) return gameProfile;

  try {
    return detectProfile({ statics: pageView(mapping.ptr, gameProfile.text) }) ?? gameProfile;
  } finally {
    closeMapping(mapping);
  }
}

function readDamage(physics, offset) {
  return Array.from({ length: 5 }, (_, index) =>
    Number(physics.float(offset + index * 4).toFixed(3)),
  );
}

function readSuspension(physics, offset) {
  if (offset === undefined) return null;

  return Array.from({ length: 4 }, (_, index) =>
    Number(physics.float(offset + index * 4).toFixed(3)),
  );
}

function formatDamage(values, previous) {
  return values
    .map((value, index) => {
      const changed = previous && previous[index] !== value;
      const mark = changed ? '*' : ' ';
      return `${mark}${index}:${NAMES[index]}=${value.toFixed(3)}`;
    })
    .join('  ');
}

function formatSuspension(values, previous) {
  if (!values) return 'подвеска: поле не описано для этой игры';

  return `подвеска ${values
    .map((value, index) => {
      const changed = previous && previous[index] !== value;
      const mark = changed ? '*' : ' ';
      return `${mark}${WHEELS[index]}=${value.toFixed(3)}`;
    })
    .join('  ')}`;
}

function sleep(milliseconds) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}

function main() {
  const found = GAMES.find((game) => openPhysics(game));

  if (!found) {
    console.log('страниц физики нет: игра не запущена или сессия не загружена');
    console.log(`ждал: ${GAMES.map((game) => game.pages.physics).join(' или ')}`);
    return;
  }

  const profile = detect(found);
  const physics = openPhysics(profile);
  console.log(
    `игра: ${profile.title} (${profile.id}), кузов: ${profile.damage}${
      profile.damageScale === 100 ? ' в процентах' : ' долей'
    }, подвеска: ${profile.suspension ?? '—'}`,
  );
  console.log('индексы как в памяти. Звёздочка — значение изменилось.');

  if (once) {
    console.log(formatDamage(readDamage(physics, profile.damage), null));
    console.log(formatSuspension(readSuspension(physics, profile.suspension), null));
    return;
  }

  console.log('жди удара: бей по одной зоне и смотри, какой индекс растёт. Ctrl+C — выход.');

  let damage = readDamage(physics, profile.damage);
  let suspension = readSuspension(physics, profile.suspension);
  let printed = `${formatDamage(damage, null)} | ${formatSuspension(suspension, null)}`;
  console.log(printed);

  for (;;) {
    sleep(SAMPLE_MS);
    const currentDamage = readDamage(physics, profile.damage);
    const currentSuspension = readSuspension(physics, profile.suspension);
    const shown = `${formatDamage(currentDamage, damage)} | ${formatSuspension(
      currentSuspension,
      suspension,
    )}`;

    if (shown !== printed) {
      console.log(shown);
      printed = shown;
    }
    damage = currentDamage;
    suspension = currentSuspension;
  }
}

main();
