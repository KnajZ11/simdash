/**
 * AC Rally и AMS2 на поддельных страницах памяти: смещения проверяются до
 * заезда, потому что ошибка в памяти выглядит как правдоподобные нули.
 */

const assert = require('node:assert/strict');
const { test } = require('node:test');

const {
  AC,
  ACC,
  ACRALLY,
  AMS2,
  detectProfile,
  readCar,
  readElectronics,
  readMaxRpm,
  readName,
} = require('./games.cjs');
const {
  isAms2Live,
  parseRallyClock,
  readAms2Car,
  readAms2Gap,
  readAms2Lap,
  readRallyLap,
} = require('./games-extra.cjs');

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

function writeUtf16(buffer, offset, text) {
  for (let index = 0; index < text.length; index += 1) {
    buffer.writeUInt16LE(text.charCodeAt(index), offset + index * 2);
  }
}

function rallyStatics({ car = 'peugeot_208_rally4', track = 'Monte Carlo - La Bollene', length = 10773.6, version = '' } = {}) {
  const buffer = Buffer.alloc(820);
  if (version) writeUtf16(buffer, 0, version);
  writeUtf16(buffer, 68, car);
  writeUtf16(buffer, 134, track);
  buffer.writeFloatLE(length, 520);
  return buffer;
}

test('AC Rally: профиль узнаётся по пустой версии и длине этапа', () => {
  assert.equal(detectProfile({ statics: view(rallyStatics(), 'utf16') }), ACRALLY);
  assert.equal(detectProfile({ statics: view(rallyStatics({ version: '1.7' }), 'utf16') }), AC);
  assert.equal(detectProfile({ statics: view(rallyStatics({ version: '1.8.12' }), 'utf16') }), null);
  assert.equal(detectProfile({ statics: view(rallyStatics({ length: 0 }), 'utf16') }), null);
  assert.equal(detectProfile({ statics: view(rallyStatics({ length: 999_999 }), 'utf16') }), null);
});

test('AC Rally: физика, электроника и отсечка читаются UTF-16 и float', () => {
  const page = Buffer.alloc(800);
  page.writeFloatLE(0.75, 4);
  page.writeFloatLE(0.2, 8);
  page.writeFloatLE(24.5, 12);
  page.writeInt32LE(3, 16);
  page.writeInt32LE(5200, 20);
  page.writeFloatLE(0.12, 24);
  page.writeFloatLE(86.3, 28);
  [26.1, 26.4, 25.2, 25.5].forEach((value, index) => page.writeFloatLE(value, 88 + index * 4));
  [78.2, 79.1, 71.5, 72.4].forEach((value, index) => page.writeFloatLE(value, 152 + index * 4));
  [410, 420, 300, 310].forEach((value, index) => page.writeFloatLE(value, 348 + index * 4));
  page.writeFloatLE(3, 204);
  page.writeFloatLE(2, 252);
  page.writeFloatLE(0.56, 564);
  page.writeFloatLE(7200, 588);

  const car = readCar(ACRALLY, view(page));
  assert.equal(car.gas, 0.75);
  assert.equal(car.fuel, 24.5);
  assert.equal(car.gear, 3);
  assert.equal(car.rpm, 5200);
  assert.equal(car.speed, 86.3);
  assert.deepEqual(car.tyres, [78.2, 79.1, 71.5, 72.4]);
  assert.deepEqual(car.brakeTemp, [410, 420, 300, 310]);
  // Полей, которых игра не пишет, нет: null, а не нули и не «новая шина».
  assert.equal(car.wear, null);
  assert.equal(car.camber, null);
  assert.equal(car.suspension, null);
  assert.deepEqual(car.damage, [null, null, null, null, null]);

  const electronics = readElectronics(ACRALLY, { physics: view(page) });
  assert.deepEqual(electronics, { map: null, tc: 3, tcCut: null, abs: 2, brakeBias: 0.56 });
  assert.equal(readMaxRpm(ACRALLY, { physics: view(page) }), 7200);

  const names = {
    physics: view(page),
    statics: view(rallyStatics(), 'utf16'),
  };
  assert.equal(readName(ACRALLY, names, 'car'), 'peugeot_208_rally4');
  assert.equal(readName(ACRALLY, names, 'track'), 'Monte Carlo - La Bollene');
});

test('AC Rally: этап — один круг, часы из текста, прогресс по дистанции', () => {
  const graphics = Buffer.alloc(1552);
  writeUtf16(graphics, 12, '01:23.456');
  graphics.writeFloatLE(500, 156);
  const statics = view(rallyStatics(), 'utf16');

  const lap = readRallyLap(view(graphics, 'utf16'), statics);
  assert.equal(lap.current, 83_456);
  assert.equal(lap.count, null);
  assert.equal(lap.position, 0);
  assert.equal(lap.valid, null);
  assert.equal(lap.delta, null);
  assert.equal(lap.last, null);
  assert.equal(lap.best, null);
  assert.ok(Math.abs(lap.progress - 500 / 10773.6) < 0.0002);

  assert.equal(parseRallyClock('00:00.000'), 0);
  assert.equal(parseRallyClock('12:34.567'), 754_567);
  assert.equal(parseRallyClock('1:2'), null);
  assert.equal(parseRallyClock('01:75.000'), null);
  assert.equal(parseRallyClock(''), null);
  assert.equal(readRallyLap(null, statics), null);
});

function ams2Page() {
  const page = Buffer.alloc(20700);
  page.writeUInt32LE(14, 0);
  page.writeUInt32LE(2, 8);
  page.writeInt32LE(0, 20);
  page.writeInt32LE(1, 24);
  const player = 28;
  page.writeUInt8(1, player);
  page.writeFloatLE(1234.5, player + 80);
  page.writeInt32LE(3, player + 84);
  page.writeInt32LE(5, player + 88);
  page.writeInt32LE(1, player + 96);
  page.writeFloatLE(0.8, 6428);
  page.writeFloatLE(0.3, 6432);
  page.write('Formula V10', 6444, 'utf8');
  page.write('Interlagos', 6576, 'utf8');
  page.write('GP', 6640, 'utf8');
  page.writeFloatLE(4309, 6704);
  page.writeUInt8(0, 6712);
  page.writeFloatLE(89.456, 6716);
  page.writeFloatLE(91.2, 6720);
  page.writeFloatLE(45.5, 6724);
  page.writeFloatLE(1.25, 6728);
  page.writeFloatLE(0.8, 6732);
  page.writeFloatLE(0.5, 6840);
  page.writeFloatLE(60, 6844);
  page.writeFloatLE(50, 6848);
  page.writeFloatLE(6500.4, 6852);
  page.writeFloatLE(8500, 6856);
  page.writeInt32LE(4, 6876);
  [80.1, 80.2, 80.3, 80.4].forEach((v, i) => page.writeFloatLE(v, 7072 + i * 4));
  [0.1, 0.2, 0.3, 0.4].forEach((v, i) => page.writeFloatLE(v, 7136 + i * 4));
  [400, 401, 402, 403].forEach((v, i) => page.writeFloatLE(v, 7184 + i * 4));
  page.writeUInt32LE(42, 7320);
  [200, 201, 202, 203].forEach((v, i) => page.writeFloatLE(v, 7372 + i * 4));
  return page;
}

test('AMS2: единицы и поля замера (km/h, литры, psi, передачи +1)', () => {
  const page = view(ams2Page());
  const car = readAms2Car(AMS2, page);
  assert.equal(car.gas, 0.8);
  assert.equal(car.brake, 0.3);
  assert.equal(car.speed, 180);
  assert.equal(car.gear, 5);
  assert.equal(car.rpm, 6500);
  assert.equal(car.fuel, 30);
  assert.equal(car.steer, null);
  assert.equal(car.camber, null);
  assert.deepEqual(car.wear, [0.1, 0.2, 0.3, 0.4]);
  assert.deepEqual(car.brakeTemp, [400, 401, 402, 403]);
  assert.equal(car.pressure[0], Number((200 / 6.894757).toFixed(1)));
  assert.deepEqual(car.damage, [null, null, null, null, null]);
  assert.equal(readName(AMS2, { physics: page }, 'car'), 'Formula V10');
  assert.equal(readName(AMS2, { physics: page }, 'track'), 'Interlagos - GP');
  assert.equal(readMaxRpm(AMS2, { physics: page }), 8500);
});

test('AMS2: круг, отставания, состояние гонки и невалидный круг', () => {
  const page = view(ams2Page());
  const lap = readAms2Lap(AMS2, page);
  assert.equal(lap.current, 45_500);
  assert.equal(lap.last, 91_200);
  assert.equal(lap.best, 89_456);
  assert.equal(lap.count, 5);
  assert.equal(lap.position, 3);
  assert.equal(lap.sector, 1);
  assert.equal(lap.valid, true);
  assert.equal(lap.delta, null);
  assert.ok(Math.abs(lap.progress - 1234.5 / 4309) < 0.0002);
  assert.deepEqual(readAms2Gap(AMS2, page), { ahead: 1250, behind: 800 });

  const invalid = Buffer.from(ams2Page());
  invalid.writeUInt8(1, 6712);
  assert.equal(readAms2Lap(AMS2, view(invalid)).valid, false);

  const broken = Buffer.from(ams2Page());
  broken.writeInt32LE(-1, 20);
  assert.equal(readAms2Lap(AMS2, view(broken)), null);
});

test('AMS2: живой замер только в игре с активным участником', () => {
  const car = readAms2Car(AMS2, view(ams2Page()));
  assert.equal(isAms2Live(AMS2, view(ams2Page()), car), true);

  const menu = Buffer.from(ams2Page());
  menu.writeUInt32LE(1, 8);
  assert.equal(isAms2Live(AMS2, view(menu), car), false);

  const inactive = Buffer.from(ams2Page());
  inactive.writeUInt8(0, 28);
  assert.equal(isAms2Live(AMS2, view(inactive), car), false);

  const noCar = Buffer.from(ams2Page());
  noCar.writeFloatLE(0, 6856);
  assert.equal(isAms2Live(AMS2, view(noCar), car), false);
});

test('ACC и AC не сломаны: износ и развал по-прежнему массивы', () => {
  const page = Buffer.alloc(800);
  page.writeFloatLE(1, ACC.physics.tyreWear);
  page.writeFloatLE(1, ACC.physics.tyreWear + 4);
  page.writeFloatLE(0.5, ACC.physics.tyreWear + 8);
  page.writeFloatLE(0, ACC.physics.tyreWear + 12);
  const car = readCar(ACC, view(page));
  assert.deepEqual(car.wear, [0, 0, 0.5, 1]);
  assert.deepEqual(readCar(AC, view(page)).wear, [0.99, 0.99, 0.995, 1]);
});
