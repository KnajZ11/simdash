import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  brakeState,
  formatBrakeBias,
  formatDelta,
  formatFuel,
  formatGap,
  formatGapToLeader,
  formatGear,
  formatLapTime,
  formatPercent,
  formatRpm,
  formatSpeed,
  formatSteer,
  resolveTelemetryUrl,
  shiftLit,
  tyreFill,
  tyreState,
} from './telemetry.ts';

test('адрес сервера берётся из адреса бандла: телефон в той же сети, порт телеметрии', () => {
  assert.equal(
    resolveTelemetryUrl(
      undefined,
      'http://192.168.42.56:8084/node_modules/expo/AppEntry.bundle?platform=android&dev=true',
    ),
    'ws://192.168.42.56:8088',
  );
});

test('адрес бандла с localhost годится для проверки в браузере', () => {
  assert.equal(
    resolveTelemetryUrl(undefined, 'http://localhost:8086/'),
    'ws://localhost:8088',
  );
});

test('явная настройка важнее адреса бандла', () => {
  assert.equal(
    resolveTelemetryUrl('ws://10.0.0.5:9000', 'http://192.168.42.56:8084/'),
    'ws://10.0.0.5:9000',
  );
});

test('пустая настройка не считается настройкой', () => {
  assert.equal(
    resolveTelemetryUrl('   ', 'http://192.168.42.56:8084/'),
    'ws://192.168.42.56:8088',
  );
});

test('без адреса бандла остаётся localhost', () => {
  assert.equal(resolveTelemetryUrl(undefined, undefined), 'ws://localhost:8088');
});

test('адрес из манифеста Expo годится, когда бандл его не отдал', () => {
  assert.equal(
    resolveTelemetryUrl(undefined, undefined, '192.168.100.137:8084'),
    'ws://192.168.100.137:8088',
  );
});

test('адрес бандла важнее адреса из манифеста', () => {
  assert.equal(
    resolveTelemetryUrl(
      undefined,
      'http://192.168.42.56:8084/index.bundle',
      '192.168.100.137:8084',
    ),
    'ws://192.168.42.56:8088',
  );
});

test('пустой адрес в манифесте не ломает подключение', () => {
  assert.equal(
    resolveTelemetryUrl(undefined, undefined, '   '),
    'ws://localhost:8088',
  );
});

test('передача: в памяти ACC нумерация сдвинута на единицу', () => {
  assert.equal(formatGear(0), 'R');
  assert.equal(formatGear(-1), 'R');
  assert.equal(formatGear(1), 'N');
  assert.equal(formatGear(2), '1');
  assert.equal(formatGear(5), '4');
});

test('скорость округляется, а задний ход не показывается минусом', () => {
  assert.equal(formatSpeed(137.4), '137');
  assert.equal(formatSpeed(-12), '12');
});

test('обороты получают пробел между тысячами', () => {
  assert.equal(formatRpm(6914), '6 914');
  assert.equal(formatRpm(980), '980');
});

test('угол руля переводится из радиан в градусы со знаком', () => {
  assert.equal(formatSteer(0), '0');
  assert.equal(formatSteer(Math.PI / 2), '+90');
  assert.equal(formatSteer(-Math.PI / 4), '-45');
  // AMS2 отдаёт только нормированный руль — градусов нет, экран рисует прочерк.
  assert.equal(formatSteer(null), undefined);
});

test('топливо показывается с одним знаком', () => {
  assert.equal(formatFuel(33.958), '34.0');
});

test('нажатие педали переводится в проценты', () => {
  assert.equal(formatPercent(0.983), '98');
  assert.equal(formatPercent(0), '0');
});

test('время круга печатается как в HUD: минуты, секунды, тысячные', () => {
  assert.equal(formatLapTime(105321), '1:45.321');
  assert.equal(formatLapTime(27982), '0:27.982');
  assert.equal(formatLapTime(60000), '1:00.000');
});

test('круга не было — времени нет, а не ноль', () => {
  assert.equal(formatLapTime(null), undefined);
  assert.equal(formatLapTime(0), undefined);
  assert.equal(formatLapTime(-5), undefined);
  assert.equal(formatLapTime(Number.NaN), undefined);
  // Сентинел ACC/Broadcasting 2147483647 = «круга нет», а не «35791:23.647».
  assert.equal(formatLapTime(2147483647), undefined);
});

test('shift light молчит, пока отсечка неизвестна', () => {
  assert.equal(shiftLit(6900, null, 14), 0);
  assert.equal(shiftLit(6900, 0, 14), 0);
  assert.equal(shiftLit(6900, 7000, 0), 0);
});

test('shift light зажигается только у отсечки', () => {
  assert.equal(shiftLit(5000, 7000, 14), 0);
  assert.equal(shiftLit(5250, 7000, 14), 0);
  assert.equal(shiftLit(6000, 7000, 14), 7);
  assert.equal(shiftLit(6790, 7000, 14), 14);
  assert.equal(shiftLit(7000, 7000, 14), 14);
});

test('shift light не зажигает больше сегментов, чем есть', () => {
  const lit = shiftLit(99999, 7000, 14);
  assert.equal(lit, 14);
});

test('шина холодная, в окне и перегретая — по температуре', () => {
  assert.equal(tyreState(40), 'cold');
  assert.equal(tyreState(69.9), 'cold');
  assert.equal(tyreState(70), 'ok');
  assert.equal(tyreState(85), 'ok');
  assert.equal(tyreState(90), 'ok');
  assert.equal(tyreState(90.1), 'hot');
});

test('шина без температуры не получает цвета', () => {
  assert.equal(tyreState(undefined), null);
  assert.equal(tyreState(0), null);
  assert.equal(tyreState(Number.NaN), null);
});

test('тормозной диск: холодный до 200, рабочий до 550, дальше перегрев', () => {
  assert.equal(brakeState(30), 'cold');
  assert.equal(brakeState(199.9), 'cold');
  assert.equal(brakeState(200), 'ok');
  assert.equal(brakeState(420), 'ok');
  assert.equal(brakeState(550), 'ok');
  assert.equal(brakeState(550.1), 'hot');
});

test('мусор вместо температуры диска не красит и не показывает число', () => {
  assert.equal(brakeState(undefined), null);
  assert.equal(brakeState(0), null);
  assert.equal(brakeState(Number.NaN), null);
  assert.equal(brakeState(1e9), null);
});

test('полоса прогрева: 20 °C пусто, 120 °C полно, ниже и выше не вылезает', () => {
  assert.equal(tyreFill(20), 0);
  assert.equal(tyreFill(70), 0.5);
  assert.equal(tyreFill(120), 1);
  assert.equal(tyreFill(5), 0);
  assert.equal(tyreFill(200), 1);
  assert.equal(tyreFill(undefined), 0);
});

test('дельта печатается со знаком: минус — выигрыш, плюс — отставание', () => {
  assert.equal(formatDelta(-412), '-0.41');
  assert.equal(formatDelta(412), '+0.41');
  assert.equal(formatDelta(0), '+0.00');
  assert.equal(formatDelta(-1500), '-1.50');
});

test('без эталона дельты нет', () => {
  assert.equal(formatDelta(null), undefined);
  assert.equal(formatDelta(Number.NaN), undefined);
});

test('отставание печатается в секундах с одним знаком', () => {
  assert.equal(formatGap(1200), '1.2');
  assert.equal(formatGap(800), '0.8');
  assert.equal(formatGap(0), undefined);
  assert.equal(formatGap(null), undefined);
  assert.equal(formatGap(-5), undefined);
});

test('отставание от лидера — с плюсом и тремя знаками, у лидера прочерк', () => {
  assert.equal(formatGapToLeader(4235), '+4.235');
  assert.equal(formatGapToLeader(0), undefined);
  assert.equal(formatGapToLeader(null), undefined);
  assert.equal(formatGapToLeader(-100), undefined);
});

test('тормозной баланс: доля и проценты показываются одинаково', () => {
  assert.equal(formatBrakeBias(0.524), '52.4%');
  assert.equal(formatBrakeBias(52.4), '52.4%');
  assert.equal(formatBrakeBias(1), '100.0%');
  assert.equal(formatBrakeBias(0), '0.0%');
});
