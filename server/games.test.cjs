/**
 * Проверка раскладок shared memory без игры: страница подделывается обычным
 * Buffer, смещения читаются теми же функциями, что и в сервере.
 *
 * Смысл — поймать опечатку в смещении до заезда: игра ошибку не покажет,
 * она покажет правдоподобные нули.
 */

const assert = require('node:assert/strict');
const { test } = require('node:test');

const {
  ACC,
  AC,
  ACEVO,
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

/** Просмотр Buffer'а теми же методами, что отдаёт страница в проде. */
function view(buffer, encoding = 'utf8') {
  return {
    int: (offset) => buffer.readInt32LE(offset),
    float: (offset) => buffer.readFloatLE(offset),
    u8: (offset) => buffer.readUInt8(offset),
    i8: (offset) => buffer.readInt8(offset),
    u16: (offset) => buffer.readUInt16LE(offset),
    text: (offset, length) => {
      if (encoding === 'utf16') {
        let value = '';
        for (let index = 0; index < length; index += 1) {
          const code = buffer.readUInt16LE(offset + index * 2);
          if (code === 0) break;
          value += String.fromCharCode(code);
        }
        return value;
      }

      const end = buffer.indexOf(0, offset);
      const stop = end === -1 || end > offset + length ? offset + length : end;
      return buffer.subarray(offset, stop).toString('utf8');
    },
  };
}

const pages = (overrides = {}) => ({
  physics: null,
  graphics: null,
  statics: null,
  ...overrides,
});

/** Физика ACC и AC Evo: поля общие, поэтому и наполнение одно. */
function physicsPage(offset, values) {
  const buffer = Buffer.alloc(1024);

  buffer.writeFloatLE(values.gas, offset.gas);
  buffer.writeFloatLE(values.brake, offset.brake);
  buffer.writeFloatLE(values.fuel, offset.fuel);
  buffer.writeInt32LE(values.gear, offset.gear);
  buffer.writeInt32LE(values.rpms, offset.rpms);
  buffer.writeFloatLE(values.steerAngle, offset.steerAngle);
  buffer.writeFloatLE(values.speedKmh, offset.speedKmh);

  values.pressure.forEach((pressure, index) => {
    buffer.writeFloatLE(pressure, offset.wheelsPressure + index * 4);
  });
  values.tyres.forEach((temperature, index) => {
    buffer.writeFloatLE(temperature, offset.tyreCoreTemperature + index * 4);
  });
  values.brakeTemp.forEach((temperature, index) => {
    buffer.writeFloatLE(temperature, offset.brakeTemperature + index * 4);
  });

  return buffer;
}

const PHYSICS_VALUES = {
  gas: 0.842,
  brake: 0,
  fuel: 42.35,
  gear: 5,
  rpms: 6820,
  steerAngle: -0.137,
  speedKmh: 187.4,
  pressure: [25.1, 25.3, 24.9, 25.1],
  tyres: [72.4, 73.1, 68.9, 69.5],
  brakeTemp: [320, 335, 290, 305],
};

test('ACC: физика читается по смещениям acpmf_physics', () => {
  const car = readCar(ACC, view(physicsPage(ACC.physics, PHYSICS_VALUES)));

  assert.equal(car.gas, 0.842);
  assert.equal(car.fuel, 42.35);
  assert.equal(car.gear, 5);
  assert.equal(car.rpm, 6820);
  assert.equal(car.steer, -0.137);
  assert.equal(car.speed, 187.4);
  assert.deepEqual(car.pressure, [25.1, 25.3, 24.9, 25.1]);
  assert.deepEqual(car.tyres, [72.4, 73.1, 68.9, 69.5]);
  assert.deepEqual(car.brakeTemp, [320, 335, 290, 305]);
});

test('AC Evo: физика читается по смещениям acevo_pmf_physics', () => {
  const car = readCar(ACEVO, view(physicsPage(ACEVO.physics, PHYSICS_VALUES)));

  assert.equal(car.speed, 187.4);
  assert.equal(car.gear, 5);
  assert.equal(car.rpm, 6820);
  assert.deepEqual(car.brakeTemp, [320, 335, 290, 305]);
});

test('ограничитель скорости в пите: 1 — включён, 0 — выключен', () => {
  const on = physicsPage(ACC.physics, PHYSICS_VALUES);
  on.writeInt32LE(1, ACC.physics.pitLimiter);
  assert.equal(readCar(ACC, view(on)).pitLimiter, true);

  const off = physicsPage(ACC.physics, PHYSICS_VALUES);
  off.writeInt32LE(0, ACC.physics.pitLimiter);
  assert.equal(readCar(ACC, view(off)).pitLimiter, false);
});

test('шины и диски у обеих игр на одних смещениях — это заявлено в описании', () => {
  for (const key of ['wheelsPressure', 'tyreCoreTemperature', 'brakeTemperature']) {
    assert.equal(ACEVO.physics[key], ACC.physics[key], key);
  }
});

test('износ: игра пишет остаток, наружу идёт доля износа', () => {
  const acc = physicsPage(ACC.physics, PHYSICS_VALUES);
  [1, 0.75, 0.5, 0].forEach((remaining, index) => {
    acc.writeFloatLE(remaining, ACC.physics.tyreWear + index * 4);
  });
  assert.deepEqual(readCar(ACC, view(acc)).wear, [0, 0.25, 0.5, 1]);

  /* Старый AC пишет проценты: 99.7 остатка — это 0.3 % износа. */
  const ac = physicsPage(AC.physics, PHYSICS_VALUES);
  [100, 99.7, 42.3, 0].forEach((remaining, index) => {
    ac.writeFloatLE(remaining, AC.physics.tyreWear + index * 4);
  });
  assert.deepEqual(readCar(AC, view(ac)).wear, [0, 0.003, 0.577, 1]);
});

test('ACC: отсечка из статики, круг зачтён — int', () => {
  const statics = Buffer.alloc(512);
  statics.writeInt32LE(7000, ACC.maxRpm.offset);

  const graphics = Buffer.alloc(1600);
  graphics.writeInt32LE(132, ACC.graphics.completedLaps);
  graphics.writeInt32LE(109485, ACC.graphics.lastTime);
  graphics.writeInt32LE(109790, ACC.graphics.bestTime);
  graphics.writeFloatLE(0.4231, ACC.graphics.progress);
  graphics.writeInt32LE(1, ACC.graphics.valid.offset);

  assert.equal(readMaxRpm(ACC, pages({ statics: view(statics) })), 7000);

  const gate = { alive: false, justOpened: false };
  const lap = readLap(ACC, view(graphics), gate);

  assert.equal(lap.last, 109485);
  assert.equal(lap.best, 109790);
  assert.equal(lap.current, null);
  assert.equal(lap.count, 132);
  assert.equal(lap.progress, 0.4231);
  assert.equal(lap.valid, true);
  assert.equal(gate.alive, true);
  assert.equal(gate.justOpened, true);
});

test('AC Evo: времена круга по графике, сектора нет, зачёт — байт', () => {
  const graphics = Buffer.alloc(3200);
  graphics.writeInt32LE(102351, ACEVO.graphics.currentTime);
  graphics.writeInt32LE(98432, ACEVO.graphics.lastTime);
  graphics.writeInt32LE(97800, ACEVO.graphics.bestTime);
  graphics.writeInt32LE(7, ACEVO.graphics.completedLaps);
  graphics.writeInt32LE(3, ACEVO.graphics.position);
  graphics.writeFloatLE(0.7712, ACEVO.graphics.progress);
  graphics.writeUInt8(0, ACEVO.graphics.valid.offset);

  const gate = { alive: true, justOpened: false };
  const lap = readLap(ACEVO, view(graphics), gate);

  assert.equal(lap.current, 102351);
  assert.equal(lap.last, 98432);
  assert.equal(lap.best, 97800);
  assert.equal(lap.count, 7);
  assert.equal(lap.position, 3);
  assert.equal(lap.progress, 0.7712);
  assert.equal(lap.sector, null);
  assert.equal(lap.valid, false);
});

test('AC Evo: отсечка из физики (588), а не из статики', () => {
  const physics = Buffer.alloc(1024);
  physics.writeInt32LE(8400, ACEVO.maxRpm.offset);

  assert.equal(readMaxRpm(ACEVO, pages({ physics: view(physics) })), 8400);
  assert.equal(readMaxRpm(ACEVO, pages({ statics: view(Buffer.alloc(256)) })), null);
});

test('пустая отсечка — null, а не ноль', () => {
  assert.equal(readMaxRpm(ACEVO, pages({ physics: view(Buffer.alloc(1024)) })), null);
});

test('строки: ACC двухбайтовые, AC Evo однобайтовые, марка у Evo в графике', () => {
  const acc = Buffer.alloc(512);
  'bmw_m4_gt3'.split('').forEach((letter, index) => {
    acc.writeUInt16LE(letter.charCodeAt(0), ACC.car.offset + index * 2);
  });

  assert.equal(readName(ACC, pages({ statics: view(acc, ACC.text) }), 'car'), 'bmw_m4_gt3');

  const evoGraphics = Buffer.alloc(3200);
  Buffer.from('ferrari_296_gt3').copy(evoGraphics, ACEVO.car.offset);

  assert.equal(
    readName(ACEVO, pages({ graphics: view(evoGraphics, ACEVO.text) }), 'car'),
    'ferrari_296_gt3',
  );
});

test('электроника: ACC берёт карту/TC/ABS из графики, баланс из физики', () => {
  const graphics = Buffer.alloc(1600);
  graphics.writeInt32LE(4, ACC.electronics.map.offset);
  graphics.writeInt32LE(6, ACC.electronics.tc.offset);
  graphics.writeInt32LE(1, ACC.electronics.tcCut.offset);
  graphics.writeInt32LE(3, ACC.electronics.abs.offset);

  const physics = Buffer.alloc(1024);
  physics.writeFloatLE(0.524, ACC.electronics.brakeBias.offset);

  const shown = readElectronics(
    ACC,
    pages({ graphics: view(graphics, ACC.text), physics: view(physics) }),
  );

  assert.deepEqual(shown, { map: 4, tc: 6, tcCut: 1, abs: 3, brakeBias: 0.524 });
});

test('электроника: AC Evo читает байты SMEvoElectronics и float баланса', () => {
  const graphics = Buffer.alloc(3200);
  graphics.writeInt8(4, ACEVO.electronics.map.offset);
  graphics.writeInt8(8, ACEVO.electronics.map.max);
  graphics.writeInt8(6, ACEVO.electronics.tc.offset);
  graphics.writeInt8(1, ACEVO.electronics.tcCut.offset);
  graphics.writeInt8(3, ACEVO.electronics.abs.offset);
  graphics.writeFloatLE(52.4, ACEVO.electronics.brakeBias.offset);

  const shown = readElectronics(ACEVO, pages({ graphics: view(graphics, ACEVO.text) }));

  assert.deepEqual(shown, { map: 4, tc: 6, tcCut: 1, abs: 3, brakeBias: 52.4 });
});

test('электроника: карту игра не пишет — показываем одну, как в HUD', () => {
  const graphics = Buffer.alloc(3200);
  graphics.writeInt8(0, ACEVO.electronics.map.offset);
  graphics.writeInt8(0, ACEVO.electronics.map.max);
  graphics.writeInt8(3, ACEVO.electronics.tc.offset);

  const shown = readElectronics(ACEVO, pages({ graphics: view(graphics, ACEVO.text) }));

  assert.equal(shown.map, 1);
  assert.equal(shown.tc, 3);
});

test('электроника: без страницы — null в каждом поле, а не выдуманный ноль', () => {
  const shown = readElectronics(ACEVO, pages());

  assert.deepEqual(shown, { map: null, tc: null, tcCut: null, abs: null, brakeBias: null });
});

test('электроника: нулевой баланс — незаполненная физика, а не 0 %', () => {
  const physics = Buffer.alloc(1024);
  physics.writeFloatLE(0, ACC.electronics.brakeBias.offset);

  const shown = readElectronics(ACC, pages({ physics: view(physics) }));

  assert.equal(shown.brakeBias, null);
});

test('электроника: TC и ABS, выставленные в ноль, остаются нулём', () => {
  const graphics = Buffer.alloc(1600);
  graphics.writeInt32LE(0, ACC.electronics.tc.offset);
  graphics.writeInt32LE(0, ACC.electronics.abs.offset);

  const shown = readElectronics(ACC, pages({ graphics: view(graphics, ACC.text) }));

  assert.equal(shown.tc, 0);
  assert.equal(shown.abs, 0);
});

test('замер: гараж — не замер, движение — замер', () => {
  const zero = { fuel: 0, rpm: 0, speed: 0 };

  assert.equal(isLive(ACC, zero, null), false);
  assert.equal(isLive(ACC, { ...zero, fuel: 30 }, null), true);

  const graphics = Buffer.alloc(64);
  graphics.writeInt32LE(0, ACEVO.status.offset);
  assert.equal(isLive(ACEVO, zero, view(graphics)), false);

  graphics.writeInt32LE(2, ACEVO.status.offset);
  assert.equal(isLive(ACEVO, zero, view(graphics)), true);

  graphics.writeInt32LE(0, ACEVO.status.offset);
  assert.equal(isLive(ACEVO, { ...zero, speed: 60 }, view(graphics)), true);
});

test('зачёт круга: пока поле не ожило, оно null и время не красится', () => {
  const graphics = Buffer.alloc(3200);
  const gate = { alive: false, justOpened: false };

  graphics.writeUInt8(1, ACEVO.graphics.valid.offset);
  assert.equal(readLap(ACEVO, view(graphics), gate).valid, true);

  graphics.writeUInt8(0, ACEVO.graphics.valid.offset);
  assert.equal(readLap(ACEVO, view(graphics), gate).valid, false);

  const dead = { alive: false, justOpened: false };
  const deadGraphics = Buffer.alloc(3200);
  assert.equal(readLap(ACEVO, view(deadGraphics), dead).valid, null);
  assert.equal(dead.alive, false);
});

test('у игр разные страницы: игру выбирает имя, а не догадка', () => {
  assert.notEqual(ACC.pages.physics, ACEVO.pages.physics);
  assert.notEqual(ACC.pages.graphics, ACEVO.pages.graphics);
  assert.notEqual(ACC.pages.statics, ACEVO.pages.statics);
});

test('повреждения: пять float после cgHeight, но пятая — максимум, а не зона', () => {
  assert.equal(ACEVO.damage, ACC.damage);

  const physics = physicsPage(ACC.physics, PHYSICS_VALUES);
  // ACC пишет проценты, как и старый AC: лёгкий удар — 2, сильный — 41.
  [2, 41, 0, 0, 41].forEach((value, index) => {
    physics.writeFloatLE(value, ACC.damage + index * 4);
  });

  // Пятое число повторяет максимум из первых четырёх, поэтому его не показываем.
  assert.deepEqual(readCar(ACC, view(physics)).damage, [0.02, 0.41, 0, 0, null]);
});

test('старый AC: повреждения в процентах, центральной зоны нет', () => {
  const physics = physicsPage(AC.physics, PHYSICS_VALUES);
  [46.78, 37.847, 91.746, 66.113, 91.746].forEach((value, index) => {
    physics.writeFloatLE(value, AC.damage + index * 4);
  });

  assert.deepEqual(readCar(AC, view(physics)).damage, [0.468, 0.378, 0.917, 0.661, null]);
});

test('старый AC: больше 100 % — «в хлам», а не 160 % на экране', () => {
  const physics = physicsPage(AC.physics, PHYSICS_VALUES);
  physics.writeFloatLE(134.614, AC.damage);

  assert.deepEqual(readCar(AC, view(physics)).damage[0], 1);
});

test('подвеска: четыре колеса на 680; у AC и AC Evo поля нет — null, не нули', () => {
  const physics = physicsPage(ACC.physics, PHYSICS_VALUES);
  [0, 0.25, 0.5, 1].forEach((value, index) => {
    physics.writeFloatLE(value, ACC.suspension + index * 4);
  });

  assert.equal(ACC.suspension, 680);
  assert.deepEqual(readCar(ACC, view(physics)).suspension, [0, 0.25, 0.5, 1]);

  // AC: страница физики кончается раньше, поле 680 не пишется.
  assert.equal(readCar(AC, view(physicsPage(AC.physics, PHYSICS_VALUES))).suspension, null);

  const acevo = readCar(ACEVO, view(physicsPage(ACEVO.physics, PHYSICS_VALUES)));
  assert.equal(acevo.suspension, null);
});

test('старый AC: MAP/TC/ABS на своих смещениях графики, баланс из физики', () => {
  const graphics = Buffer.alloc(1600);
  graphics.writeInt32LE(5, 308); // TC
  graphics.writeInt32LE(2, 312); // TCCUT
  graphics.writeInt32LE(3, 316); // EngineMap
  graphics.writeInt32LE(4, 320); // ABS
  graphics.writeInt32LE(1, 276); // в пит-лейне

  const physics = physicsPage(ACC.physics, PHYSICS_VALUES);
  physics.writeFloatLE(0.72, AC.electronics.brakeBias.offset);

  const value = readElectronics(AC, pages({ graphics: view(graphics), physics: view(physics) }));

  assert.deepEqual(value, {
    map: 3,
    tc: 5,
    tcCut: 2,
    abs: 4,
    brakeBias: 0.72,
  });

  const pit = readPit(AC, pages({ graphics: view(graphics) }));
  assert.equal(pit.inPitLane, true);
  // Окна пита и обязательных питов у AC нет: прочерк, а не байты ACC.
  assert.equal(pit.pitWindowStart, null);
  assert.equal(pit.mandatoryLeft, null);
});

test('AC и ACC различаются версией формата, а не догадкой', () => {
  const statics1 = Buffer.alloc(64);
  '1.7'.split('').forEach((letter, index) => {
    statics1.writeUInt16LE(letter.charCodeAt(0), index * 2);
  });
  assert.equal(detectProfile(pages({ statics: view(statics1, 'utf16') })), AC);

  const statics2 = Buffer.alloc(64);
  '1.8.12'.split('').forEach((letter, index) => {
    statics2.writeUInt16LE(letter.charCodeAt(0), index * 2);
  });
  assert.equal(detectProfile(pages({ statics: view(statics2, 'utf16') })), null);
  assert.equal(detectProfile(pages()), null);
});

test('пит ACC: окно из статики, флаги и шина из графики', () => {
  const graphics = Buffer.alloc(1600);
  graphics.writeFloatLE(2.8, ACC.pit.fuelPerLap.offset);
  graphics.writeInt32LE(1, ACC.pit.mandatoryLeft.offset);
  graphics.writeInt32LE(1, ACC.pit.inPitLane.offset);
  graphics.writeInt32LE(0, ACC.pit.inPit.offset);
  'dry'.split('').forEach((letter, index) => {
    graphics.writeUInt16LE(letter.charCodeAt(0), ACC.pit.compound.offset + index * 2);
  });

  const statics = Buffer.alloc(800);
  statics.writeInt32LE(10, ACC.pit.pitWindowStart.offset);
  statics.writeInt32LE(20, ACC.pit.pitWindowEnd.offset);

  const pit = readPit(
    ACC,
    pages({ graphics: view(graphics, 'utf16'), statics: view(statics) }),
  );

  assert.equal(pit.fuelPerLap, 2.8);
  assert.equal(pit.pitWindowStart, 10);
  assert.equal(pit.pitWindowEnd, 20);
  assert.equal(pit.mandatoryLeft, 1);
  assert.equal(pit.inPitLane, true);
  assert.equal(pit.inPit, false);
  assert.equal(pit.compound, 'dry');
});

test('пит AC Evo: расход, круги на остатке и флаги байтами', () => {
  const graphics = Buffer.alloc(3200);
  graphics.writeFloatLE(2.6, ACEVO.pit.fuelPerLap.offset);
  graphics.writeFloatLE(9.5, ACEVO.pit.lapsWithFuel.offset);
  graphics.writeUInt8(1, ACEVO.pit.inPitLane.offset);
  graphics.writeUInt8(0, ACEVO.pit.inPit.offset);

  const pit = readPit(ACEVO, pages({ graphics: view(graphics) }));

  assert.equal(pit.fuelPerLap, 2.6);
  assert.equal(pit.lapsWithFuel, 9.5);
  assert.equal(pit.inPitLane, true);
  assert.equal(pit.inPit, false);
  assert.equal(pit.pitWindowStart, null);
  assert.equal(pit.compound, null);
});

test('пит: нули и чужие байты — прочерк, а не факт', () => {
  const empty = readPit(ACC, pages({ graphics: view(Buffer.alloc(1600)), statics: view(Buffer.alloc(800)) }));

  assert.equal(empty.fuelPerLap, null);
  assert.equal(empty.pitWindowStart, null);
  // Ноль обязательных питов — это «не требуется», а не пустое поле.
  assert.equal(empty.mandatoryLeft, 0);
  assert.equal(empty.compound, null);

  // В старом AC на месте полей ACC лежат координаты машин: 42 — не флаг.
  const garbage = Buffer.alloc(1600);
  garbage.writeInt32LE(42, ACC.pit.inPitLane.offset);
  assert.equal(readPit(ACC, pages({ graphics: view(garbage) })).inPitLane, null);

  // Окно пита из 3000 кругов — тоже чужие байты.
  const statics = Buffer.alloc(800);
  statics.writeInt32LE(3000, ACC.pit.pitWindowStart.offset);
  statics.writeInt32LE(3100, ACC.pit.pitWindowEnd.offset);
  const window = readPit(ACC, pages({ graphics: view(Buffer.alloc(1600)), statics: view(statics) }));
  assert.equal(window.pitWindowStart, null);
  assert.equal(window.pitWindowEnd, null);
});

test('баланс на приборке: смещение модели, как в Appendix 4', () => {
  // Живая проверка: BMW M4 GT3, в памяти 0.655, на приборке 51.5.
  assert.equal(displayBrakeBias(0.655, 'bmw_m4_gt3'), 0.515);
  // Porsche 991 GT3 R 2018: смещение −21.
  assert.equal(displayBrakeBias(0.75, 'porsche_991_gt3_r'), 0.54);
  assert.equal(displayBrakeBias(0.5, 'audi_r8_lms_evo'), 0.36);
});

test('баланс на приборке: неизвестная модель и пустое поле — прочерк', () => {
  assert.equal(displayBrakeBias(0.655, 'mod_car_unknown'), null);
  assert.equal(displayBrakeBias(null, 'bmw_m4_gt3'), null);
  assert.equal(displayBrakeBias(0, 'bmw_m4_gt3'), null);
});

test('gap впереди/позади читается по 1580/1584, ноль и мусор — прочерк', () => {
  const graphics = Buffer.alloc(1600);
  graphics.writeInt32LE(1250, ACC.graphics.gapAhead.offset);
  graphics.writeInt32LE(800, ACC.graphics.gapBehind.offset);
  assert.deepEqual(readGap(ACC, view(graphics)), { ahead: 1250, behind: 800 });

  // Ноль — машины с этой стороны нет; больше часа — мусор смещения.
  assert.deepEqual(readGap(ACC, view(Buffer.alloc(1600))), { ahead: null, behind: null });
  const junk = Buffer.alloc(1600);
  junk.writeInt32LE(9_999_999, ACC.graphics.gapAhead.offset);
  assert.equal(readGap(ACC, view(junk)).ahead, null);

  // У старого AC поля gap нет.
  assert.equal(readGap(AC, view(graphics)), null);
});
