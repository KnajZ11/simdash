/**
 * Тесты декодера ACC Broadcasting. Пакеты собираются зеркальным писателем
 * из тех же смещений, что и читалка, поэтому тест ловит расхождение внутри
 * пары «пишу/читаю» и гонки на мусоре. Живой сверки с игрой это не заменяет.
 */
const assert = require('node:assert/strict');
const { test } = require('node:test');

const {
  parsePacket,
  playerDelta,
  registrationPacket,
  requestPacket,
} = require('./broadcast.cjs');

/** Зеркальный писатель: тот же порядок байт, что в SDK. */
class Writer {
  constructor(type) {
    this.parts = [Buffer.from([type])];
  }

  u8(value) {
    this.parts.push(Buffer.from([value & 0xff]));
    return this;
  }

  i8(value) {
    const buffer = Buffer.alloc(1);
    buffer.writeInt8(value, 0);
    this.parts.push(buffer);
    return this;
  }

  u16(value) {
    const buffer = Buffer.alloc(2);
    buffer.writeUInt16LE(value, 0);
    this.parts.push(buffer);
    return this;
  }

  i32(value) {
    const buffer = Buffer.alloc(4);
    buffer.writeInt32LE(value, 0);
    this.parts.push(buffer);
    return this;
  }

  f32(value) {
    const buffer = Buffer.alloc(4);
    buffer.writeFloatLE(value, 0);
    this.parts.push(buffer);
    return this;
  }

  string(value) {
    const text = Buffer.from(value, 'utf8');
    const length = Buffer.alloc(2);
    length.writeInt16LE(text.length, 0);
    this.parts.push(length, text);
    return this;
  }

  lap({ time = 0, carId = 0, driverId = 0, splits = [], flags = [0, 0, 0, 0] } = {}) {
    this.i32(time).u16(carId).u16(driverId).u8(splits.length);
    for (const split of splits) this.i32(split);
    for (const flag of flags) this.u8(flag);
    return this;
  }

  buffer() {
    return Buffer.concat(this.parts);
  }
}

function emptyLap(overrides) {
  return new Writer(0).lap(overrides);
}

test('регистрация: тип, версия, имя, пароли и интервал в одном пакете', () => {
  const packet = registrationPacket('SimDash', 'asd', 250, 'cmd');

  assert.equal(packet[0], 1); // RegisterCommandApplication
  assert.equal(packet[1], 4); // BroadcastingProtocolVersion

  // За типом и версией — строка имени: int16 длины + 7 байт «SimDash».
  const nameLength = packet.readInt16LE(2);
  assert.equal(nameLength, 7);
  assert.equal(packet.toString('utf8', 4, 11), 'SimDash');
});

test('запрос списка участников: тип 10 и connectionId', () => {
  const packet = requestPacket(10, 42);

  assert.equal(packet[0], 10);
  assert.equal(packet.readInt32LE(1), 42);
});

test('результат регистрации: id, успех, только чтение и сообщение', () => {
  const packet = new Writer(1).i32(7).i8(1).i8(0).string('ok').buffer();
  const message = parsePacket(packet);

  assert.equal(message.type, 'registration');
  assert.equal(message.connectionId, 7);
  assert.equal(message.success, true);
  assert.equal(message.readOnly, false);
  assert.equal(message.message, 'ok');
});

test('обновление машины: позиция, круги, последний круг и дельта', () => {
  const packet = new Writer(3)
    .u16(5) // carId
    .u16(0) // driverId
    .u8(1) // driverCount
    .i8(3) // gear
    .f32(0).f32(0).f32(0) // позиции мира и yaw
    .u8(1) // carLocation: трек
    .u16(214) // kmh
    .u16(3) // position
    .u16(2) // cupPosition
    .u16(0) // trackPosition
    .f32(0.42) // splinePosition
    .u16(12) // laps
    .i32(-350) // delta, мс
    .lap({ time: 96321, carId: 5, driverId: 0, splits: [28333, 40211, 27777], flags: [0, 1, 0, 0] })
    .lap({ time: 97400, carId: 5, driverId: 0, splits: [28390, 40255, 27755], flags: [0, 1, 0, 0] })
    .lap({ time: 15000, carId: 5, driverId: 0, splits: [], flags: [0, 0, 0, 0] })
    .buffer();

  const message = parsePacket(packet);

  assert.equal(message.type, 'car');
  assert.equal(message.carId, 5);
  assert.equal(message.position, 3);
  assert.equal(message.cupPosition, 2);
  assert.equal(message.laps, 12);
  assert.equal(message.delta, -350);
  assert.equal(message.location, 'track');
  assert.equal(message.gear, 3);
  assert.equal(message.bestSessionLap.lapTimeMs, 96321);
  assert.deepEqual(message.bestSessionLap.splits, [28333, 40211, 27777]);
  assert.equal(message.lastLap.invalid, false);
  assert.equal(message.lastLap.validForBest, true);
  assert.equal(message.currentLap.lapTimeMs, 15000);
});

test('список участников и карточка машины с русским именем', () => {
  const list = new Writer(4).i32(3).u16(2).u16(0).u16(1).buffer();
  const parsed = parsePacket(list);

  assert.equal(parsed.type, 'entryList');
  assert.equal(parsed.connectionId, 3);
  assert.deepEqual(parsed.ids, [0, 1]);

  const car = new Writer(6)
    .u16(0) // id
    .u8(23) // Porsche
    .string('SimDash Racing')
    .i32(42) // raceNumber
    .u8(1) // cupCategory
    .i8(0) // currentDriverId
    .u16(10) // nationality
    .u8(1) // driverCount
    .string('Андрей')
    .string('Радивилко')
    .string('RAD')
    .u8(3) // category
    .u16(10) // nationality
    .buffer();

  const card = parsePacket(car);

  assert.equal(card.type, 'entryCar');
  assert.equal(card.raceNumber, 42);
  assert.equal(card.teamName, 'SimDash Racing');
  assert.equal(card.drivers[0].firstName, 'Андрей');
  assert.equal(card.drivers[0].shortName, 'RAD');
});

test('данные трассы: имя, id и длина', () => {
  const packet = new Writer(5).i32(9).string('Monza Circuit').i32(3).i32(5793).buffer();
  const message = parsePacket(packet);

  assert.equal(message.type, 'track');
  assert.equal(message.name, 'Monza Circuit');
  assert.equal(message.id, 3);
  assert.equal(message.meters, 5793);
});

test('событие трансляции: тип, сообщение и время', () => {
  const packet = new Writer(7).u8(5).string('1:45.310').i32(120000).i32(4).buffer();
  const message = parsePacket(packet);

  assert.equal(message.type, 'event');
  assert.equal(message.eventType, 5);
  assert.equal(message.message, '1:45.310');
  assert.equal(message.carId, 4);
});

test('мусор не роняет парсер: пусто, коротко, незнакомый тип', () => {
  assert.equal(parsePacket(Buffer.alloc(0)), null);
  assert.equal(parsePacket(Buffer.from([2])), null); // realtime без тела
  assert.equal(parsePacket(Buffer.from([99, 0, 0])), null); // тип не из протокола

  // Строка с заявленной длиной больше, чем осталось байт.
  const card = new Writer(6).u16(0).u8(1).buffer();
  const length = Buffer.alloc(2);
  length.writeInt16LE(1000, 0);
  assert.equal(parsePacket(Buffer.concat([card, length])), null);
});

test('сплит с отрицательным значением становится null, а не мусором', () => {
  const packet = new Writer(3)
    .u16(0).u16(0).u8(1).i8(0)
    .f32(0).f32(0).f32(0).u8(1).u16(0)
    .u16(1).u16(1).u16(0).f32(0).u16(0).i32(0)
    .lap({ time: 0, splits: [-1, 20000], flags: [0, 0, 0, 0] })
    .lap({ time: 0, splits: [], flags: [0, 0, 0, 0] })
    .lap({ time: 0, splits: [], flags: [0, 0, 0, 0] })
    .buffer();

  const message = parsePacket(packet);
  assert.deepEqual(message.bestSessionLap.splits, [null, 20000]);
});

/** Обновление машины в том виде, в каком его кладёт сервер в carUpdates. */
function carUpdate(carId, { position, laps, lastLap, delta }) {
  return [
    carId,
    { carId, position, laps, lastLap: { lapTimeMs: lastLap }, delta },
  ];
}

test('дельта игрока находится по позиции, кругу и последнему кругу', () => {
  const updates = new Map([
    carUpdate(1, { position: 1, laps: 5, lastLap: 90100, delta: -120 }),
    carUpdate(2, { position: 7, laps: 5, lastLap: 92300, delta: 340 }),
    carUpdate(3, { position: 8, laps: 4, lastLap: 93000, delta: 800 }),
  ]);

  const delta = playerDelta(updates, { count: 5, position: 7, last: 92300 });

  assert.equal(delta, 340);
});

test('дельта игрока: обновление от прошлого круга не берётся', () => {
  const updates = new Map([
    carUpdate(2, { position: 7, laps: 5, lastLap: 91000, delta: 340 }),
  ]);

  // Игра уже зачла новый круг, а Broadcasting ещё шлёт старый последний круг.
  assert.equal(playerDelta(updates, { count: 5, position: 7, last: 92300 }), null);
});

test('дельта игрока: две подходящие машины — прочерк, а не чужая цифра', () => {
  const updates = new Map([
    carUpdate(2, { position: 7, laps: 5, lastLap: 92300, delta: 340 }),
    carUpdate(3, { position: 7, laps: 5, lastLap: 92300, delta: -90 }),
  ]);

  assert.equal(playerDelta(updates, { count: 5, position: 7, last: 92300 }), null);
});

test('дельта игрока: нулевая дельта и пустой поток — прочерк', () => {
  const updates = new Map([
    carUpdate(2, { position: 7, laps: 5, lastLap: 92300, delta: 0 }),
  ]);

  assert.equal(playerDelta(updates, { count: 5, position: 7, last: 92300 }), null);
  assert.equal(playerDelta(new Map(), { count: 5, position: 7, last: 92300 }), null);
});
