/**
 * ACC Broadcasting SDK — чтение чужих машин по UDP.
 *
 * Shared memory отдаёт только свою машину; позиции и имена соперников ACC
 * шлёт отдельным протоколом. Схема: клиент регистрируется в игре по UDP,
 * получает `connectionId`, запрашивает список участников и данные трассы,
 * а дальше игра шлёт обновления всех машин с нужной частотой.
 *
 * Раскладка пакетов взята из открытого SDK `toonknapen/accbroadcastingsdk`
 * (протокол v4), который сверен с реальной игрой. Порядок полей здесь — не
 * догадка, а 1:1 порт Go-структур; живой сверки на нашей версии ACC ещё не
 * было, поэтому до первого заезда декодер считается «написан, но не проверен».
 *
 * Кодировка: числа little-endian, float32; строка — int16 длины и байты UTF-8.
 */
const dgram = require('node:dgram');
const { EventEmitter } = require('node:events');

/** Версия протокола, которую клиент объявляет при регистрации. */
const BROADCAST_PROTOCOL_VERSION = 4;

/** Сообщения от игры (первый байт пакета). */
const REGISTRATION_RESULT = 1;
const REALTIME_UPDATE = 2;
const REALTIME_CAR_UPDATE = 3;
const ENTRY_LIST = 4;
const TRACK_DATA = 5;
const ENTRY_LIST_CAR = 6;
const BROADCASTING_EVENT = 7;

/** Запросы к игре (первый байт). */
const REGISTER_APPLICATION = 1;
const REQUEST_ENTRY_LIST = 10;
const REQUEST_TRACK_DATA = 11;

/** Где машина: трек, пит-лейн, въезд/выезд из пита. */
const LOCATION = { 1: 'track', 2: 'pitlane', 3: 'pitentry', 4: 'pitexit' };

/**
 * Читалка бинарного буфера: двигается вперёд и отдаёт значения, при выходе за
 * край возвращает `null`. Ни одно поле не читается «на глазок» — всё по смещению.
 */
class Reader {
  constructor(buffer) {
    this.buffer = buffer;
    this.offset = 0;
  }

  get remaining() {
    return this.buffer.length - this.offset;
  }

  u8() {
    if (this.remaining < 1) return null;
    const value = this.buffer.readUInt8(this.offset);
    this.offset += 1;
    return value;
  }

  i8() {
    if (this.remaining < 1) return null;
    const value = this.buffer.readInt8(this.offset);
    this.offset += 1;
    return value;
  }

  u16() {
    if (this.remaining < 2) return null;
    const value = this.buffer.readUInt16LE(this.offset);
    this.offset += 2;
    return value;
  }

  i16() {
    if (this.remaining < 2) return null;
    const value = this.buffer.readInt16LE(this.offset);
    this.offset += 2;
    return value;
  }

  i32() {
    if (this.remaining < 4) return null;
    const value = this.buffer.readInt32LE(this.offset);
    this.offset += 4;
    return value;
  }

  f32() {
    if (this.remaining < 4) return null;
    const value = this.buffer.readFloatLE(this.offset);
    this.offset += 4;
    return value;
  }

  string() {
    const size = this.i16();
    if (size === null) return null;
    if (size < 0 || this.remaining < size) return null;

    const value = this.buffer.toString('utf8', this.offset, this.offset + size);
    this.offset += size;
    return value;
  }
}

/** Читает тип пакета и отдаёт расшифрованное сообщение; на мусоре — `null`. */
function decodeLap(reader) {
  const lapTimeMs = reader.i32();
  const carId = reader.u16();
  const driverId = reader.u16();
  const splitCount = reader.u8();

  if (lapTimeMs === null || carId === null || driverId === null || splitCount === null) {
    return null;
  }

  const splits = [];
  for (let index = 0; index < splitCount; index += 1) {
    const split = reader.i32();
    if (split === null) return null;
    splits.push(split < 0 ? null : split);
  }

  const isInvalid = reader.u8();
  const isValidForBest = reader.u8();
  const isOutLap = reader.u8();
  const isInLap = reader.u8();
  if (isInvalid === null || isValidForBest === null || isOutLap === null || isInLap === null) {
    return null;
  }

  return {
    lapTimeMs,
    carId,
    driverId,
    splits,
    invalid: isInvalid !== 0,
    validForBest: isValidForBest !== 0,
    outLap: isOutLap !== 0,
    inLap: isInLap !== 0,
  };
}

function decodeRegistrationResult(reader) {
  const connectionId = reader.i32();
  const success = reader.i8();
  const readOnly = reader.i8();
  const message = reader.string();
  if (connectionId === null || success === null || readOnly === null || message === null) {
    return null;
  }
  return { type: 'registration', connectionId, success: success !== 0, readOnly: readOnly !== 0, message };
}

function decodeRealtimeUpdate(reader) {
  const eventIndex = reader.u16();
  const sessionIndex = reader.u16();
  const sessionType = reader.u8();
  const phase = reader.u8();
  const sessionTime = reader.f32();
  const sessionEndTime = reader.f32();
  const focusedCarIndex = reader.i32();
  const activeCameraSet = reader.string();
  const activeCamera = reader.string();
  const currentHUDPage = reader.string();
  const isReplayPlaying = reader.u8();

  if (eventIndex === null || sessionIndex === null || sessionType === null || phase === null) {
    return null;
  }

  // При реплее следом идут два лишних int32; обычный заезд их не шлёт.
  if (isReplayPlaying && isReplayPlaying !== 0) {
    if (reader.i32() === null || reader.i32() === null) return null;
  }

  const timeOfDay = reader.f32();
  const ambientTemp = reader.i8();
  const trackTemp = reader.i8();
  const clouds = reader.u8();
  const rainLevel = reader.u8();
  const wetness = reader.u8();
  const bestSessionLap = decodeLap(reader);

  return {
    type: 'realtime',
    eventIndex,
    sessionIndex,
    sessionType,
    phase,
    sessionTime,
    sessionEndTime,
    focusedCarIndex,
    activeCameraSet,
    activeCamera,
    currentHUDPage,
    replay: isReplayPlaying !== 0,
    timeOfDay,
    ambientTemp,
    trackTemp,
    clouds,
    rainLevel,
    wetness,
    bestSessionLap,
  };
}

function decodeRealtimeCarUpdate(reader) {
  const carId = reader.u16();
  const driverId = reader.u16();
  const driverCount = reader.u8();
  const gear = reader.i8();
  const worldPosX = reader.f32();
  const worldPosY = reader.f32();
  const yaw = reader.f32();
  const location = reader.u8();
  const kmh = reader.u16();
  const position = reader.u16();
  const cupPosition = reader.u16();
  const trackPosition = reader.u16();
  const splinePosition = reader.f32();
  const laps = reader.u16();
  const delta = reader.i32();
  const bestSessionLap = decodeLap(reader);
  const lastLap = decodeLap(reader);
  const currentLap = decodeLap(reader);

  if (carId === null || driverId === null || driverCount === null || gear === null) {
    return null;
  }

  return {
    type: 'car',
    carId,
    driverId,
    driverCount,
    gear,
    worldPosX,
    worldPosY,
    yaw,
    location: LOCATION[location] ?? null,
    kmh,
    position,
    cupPosition,
    trackPosition,
    splinePosition,
    laps,
    delta,
    bestSessionLap,
    lastLap,
    currentLap,
  };
}

function decodeEntryList(reader) {
  const connectionId = reader.i32();
  const count = reader.u16();
  if (connectionId === null || count === null) return null;

  const ids = [];
  for (let index = 0; index < count; index += 1) {
    const id = reader.u16();
    if (id === null) return null;
    ids.push(id);
  }

  return { type: 'entryList', connectionId, ids };
}

function decodeEntryListCar(reader) {
  const id = reader.u16();
  const model = reader.u8();
  const teamName = reader.string();
  const raceNumber = reader.i32();
  const cupCategory = reader.u8();
  const currentDriverId = reader.i8();
  const nationality = reader.u16();
  const driverCount = reader.u8();

  if (id === null || model === null || raceNumber === null || driverCount === null) {
    return null;
  }

  const drivers = [];
  for (let index = 0; index < driverCount; index += 1) {
    const firstName = reader.string();
    const lastName = reader.string();
    const shortName = reader.string();
    const category = reader.u8();
    const driverNationality = reader.u16();

    if (firstName === null || lastName === null || shortName === null) return null;
    drivers.push({ firstName, lastName, shortName, category, nationality: driverNationality });
  }

  return {
    type: 'entryCar',
    id,
    model,
    teamName,
    raceNumber,
    cupCategory,
    currentDriverId,
    nationality,
    drivers,
  };
}

function decodeTrackData(reader) {
  const connectionId = reader.i32();
  const name = reader.string();
  const id = reader.i32();
  const meters = reader.i32();
  if (connectionId === null || name === null || id === null || meters === null) return null;

  return { type: 'track', connectionId, name, id, meters };
}

function decodeBroadcastingEvent(reader) {
  const eventType = reader.u8();
  const message = reader.string();
  const timeMs = reader.i32();
  const carId = reader.i32();
  if (eventType === null || message === null || timeMs === null || carId === null) return null;

  return { type: 'event', eventType, message, timeMs, carId };
}

/**
 * Разбирает один UDP-пакет. Первый байт — тип сообщения, дальше по раскладке.
 * На повреждённом или незнакомом пакете — `null`, не исключение.
 */
function parsePacket(buffer) {
  if (!buffer || buffer.length < 1) return null;

  const reader = new Reader(buffer);
  const messageType = reader.u8();

  switch (messageType) {
    case REGISTRATION_RESULT:
      return decodeRegistrationResult(reader);
    case REALTIME_UPDATE:
      return decodeRealtimeUpdate(reader);
    case REALTIME_CAR_UPDATE:
      return decodeRealtimeCarUpdate(reader);
    case ENTRY_LIST:
      return decodeEntryList(reader);
    case ENTRY_LIST_CAR:
      return decodeEntryListCar(reader);
    case TRACK_DATA:
      return decodeTrackData(reader);
    case BROADCASTING_EVENT:
      return decodeBroadcastingEvent(reader);
    default:
      return null;
  }
}

/** Сериализует регистрацию: тип, версия, имя, пароли, интервал. */
function registrationPacket(displayName, connectionPassword, intervalMs, commandPassword) {
  const parts = [Buffer.from([REGISTER_APPLICATION, BROADCAST_PROTOCOL_VERSION])];
  for (const text of [displayName, connectionPassword, commandPassword]) {
    const value = Buffer.from(text, 'utf8');
    const length = Buffer.alloc(2);
    length.writeInt16LE(value.length, 0);
    parts.push(length, value);
  }
  const interval = Buffer.alloc(4);
  interval.writeInt32LE(intervalMs, 0);
  parts.push(interval);

  return Buffer.concat(parts);
}

/** Запрос списка участников или данных трассы: тип и connectionId. */
function requestPacket(messageType, connectionId) {
  const body = Buffer.alloc(4);
  body.writeInt32LE(connectionId, 0);
  return Buffer.concat([Buffer.from([messageType]), body]);
}

/**
 * Дельта машины игрока из Broadcasting: `delta` там — отставание от своего
 * лучшего круга, мс, отрицательное — быстрее. В гонке ACC не пишет
 * `iDeltaLapTime` в общую память (поле стоит нулём весь заезд), поэтому
 * берём ту же дельту из потока Broadcasting.
 *
 * Своя машина ищется по совпадениям с общей памятью: позиция и число кругов.
 * Позиция уникальна в заезде, круг отсекает случай, когда обновление ещё
 * от прошлого круга — тогда дельту не показываем, а ждём следующее.
 *
 * @param {Map<number, object>} updates последние обновления машин по carId
 * @param {{count: number, position: number, last: number | null}} lap круг из памяти игры
 * @returns {number | null} дельта, мс; `null` — свою машину не нашли или дельты нет
 */
function playerDelta(updates, lap) {
  if (!lap || !(lap.position > 0)) return null;

  const matches = [];

  for (const update of updates.values()) {
    if (update.position !== lap.position) continue;
    if (update.laps !== lap.count) continue;
    matches.push(update);
  }

  // Ни одной или больше одной — гадать нельзя: чужая дельта хуже прочерка.
  if (matches.length !== 1) return null;

  const [player] = matches;
  const lastLap = player.lastLap?.lapTimeMs ?? 0;

  if (lap.last !== null && lastLap > 0 && lastLap !== lap.last) return null;

  return player.delta ? player.delta : null;
}

/**
 * UDP-клиент к игре. Регистрируется, запрашивает список участников и трассу,
 * а дальше отдаёт событиями всё, что шлёт ACC. Нужен, чтобы сервер телеметрии
 * мог держать актуальный список соперников рядом с приборкой.
 */
class BroadcastClient extends EventEmitter {
  /**
   * @param {object} options
   * @param {string} options.address   адрес игры, обычно `127.0.0.1`
   * @param {number} options.port      порт из `broadcasting.json`
   * @param {string} options.connectionPassword
   * @param {string} [options.commandPassword]
   * @param {number} [options.intervalMs]   частота обновлений, по умолчанию 250
   * @param {number} [options.timeoutMs]    пауза без данных, после которой считаем связь мёртвой
   */
  constructor(options) {
    super();
    this.address = options.address;
    this.port = options.port;
    this.connectionPassword = options.connectionPassword;
    this.commandPassword = options.commandPassword ?? '';
    this.intervalMs = options.intervalMs ?? 250;
    this.timeoutMs = options.timeoutMs ?? 3000;

    this.socket = null;
    this.connectionId = null;
    this.knownCars = new Set();
  }

  get active() {
    return this.socket !== null;
  }

  /** Регистрируется и начинает слушать. Возвращает `true`, если игра ответила. */
  async connect(displayName) {
    this.socket = dgram.createSocket('udp4');

    const packet = registrationPacket(
      displayName,
      this.connectionPassword,
      this.intervalMs,
      this.commandPassword,
    );

    await new Promise((resolve, reject) => {
      this.socket.once('error', reject);
      this.socket.send(packet, this.port, this.address, (error) => {
        if (error) reject(error);
        else resolve();
      });
    });

    this.socket.on('message', (buffer) => this.#onMessage(buffer));
    this.socket.on('error', (error) => this.emit('error', error));

    // Ждём подтверждение регистрации ограниченное время; при таймауте
    // закрываем сокет, иначе он останется висеть мёртвым.
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.close();
        resolve(false);
      }, this.timeoutMs);
      this.once('registered', () => {
        clearTimeout(timer);
        resolve(true);
      });
    });
  }

  #onMessage(buffer) {
    const message = parsePacket(buffer);
    if (!message) return;

    if (message.type === 'registration') {
      this.connectionId = message.connectionId;
      this.emit('registered', message);
      return;
    }

    // Новая машина, которой не было в списке, — перезапрашиваем список.
    if (message.type === 'car' && !this.knownCars.has(message.carId)) {
      this.knownCars.add(message.carId);
      this.requestEntryList();
    }

    this.emit(message.type, message);
  }

  /** Запрашивает список участников; машины придут событиями `entryList` и `entryCar`. */
  requestEntryList() {
    if (this.connectionId === null) return;
    this.socket.send(
      requestPacket(REQUEST_ENTRY_LIST, this.connectionId),
      this.port,
      this.address,
    );
  }

  /** Запрашивает данные трассы; ответ придёт событием `track`. */
  requestTrackData() {
    if (this.connectionId === null) return;
    this.socket.send(requestPacket(REQUEST_TRACK_DATA, this.connectionId), this.port, this.address);
  }

  close() {
    if (this.socket) {
      this.socket.close();
      this.socket = null;
    }
    this.connectionId = null;
    this.knownCars.clear();
  }
}

module.exports = {
  BROADCAST_PROTOCOL_VERSION,
  parsePacket,
  playerDelta,
  decodeLap,
  decodeRegistrationResult,
  decodeRealtimeUpdate,
  decodeRealtimeCarUpdate,
  decodeEntryList,
  decodeEntryListCar,
  decodeTrackData,
  decodeBroadcastingEvent,
  registrationPacket,
  requestPacket,
  BroadcastClient,
};
