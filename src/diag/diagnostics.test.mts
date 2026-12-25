import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Sample } from '../telemetry.ts';
import {
  APP_VERSION,
  REPORT_FILE_NAME,
  buildDiagnosis,
  buildReport,
  formatDiagDateTime,
  formatDiagTime,
  gameLabel,
  type DiagInput,
  type DiagTelemetry,
} from './diagnostics.ts';

const SAMPLE: Sample = {
  gas: 0.8,
  brake: 0.1,
  steer: 0.05,
  speed: 182,
  gear: 5,
  rpm: 6000,
  fuel: 42.5,
  maxRpm: 7000,
  slip: [0, 0, 0, 0],
  pressure: [25.5, 25.7, 24.8, 25.0],
  tyres: [93.5, 87.4, 81.6, 81.3],
  camber: [-3.2, -3.2, -3.8, -3.8],
  wear: [0.12, 0.08, 0.05, 0.05],
  brakeTemp: [465, 432, 409, 399],
  pitLimiter: false,
  damage: [0, 0, 0, 0, 0],
  suspension: [0, 0, 0, 0],
  lap: {
    current: 48231,
    last: 91234,
    best: 90678,
    count: 4,
    position: 3,
    sector: 2,
    progress: 0.53,
    valid: true,
    delta: -412,
  },
  electronics: { map: 4, tc: 4, tcCut: 1, abs: 3, brakeBias: 52.4 },
  gap: { ahead: 1200, behind: 800 },
};

function input(overrides: Partial<DiagInput> = {}, telemetry: Partial<DiagTelemetry> = {}): DiagInput {
  return {
    telemetry: {
      link: 'live',
      url: 'ws://192.168.1.5:8088',
      gameId: 'acc',
      sample: SAMPLE,
      electronics: SAMPLE.electronics,
      pit: {
        fuelPerLap: 2.8,
        pitWindowStart: 10,
        pitWindowEnd: 20,
        mandatoryLeft: 1,
        inPitLane: false,
        inPit: false,
        compound: 'dry',
      },
      rivals: [
        {
          id: 1,
          position: 1,
          number: 23,
          name: 'RAD',
          laps: 4,
          lastLap: 90000,
          gapToLeader: null,
          delta: null,
          inPit: false,
        },
      ],
      ...telemetry,
    },
    lastError: null,
    discovery: { status: 'found', detail: 'ws://192.168.1.5:8088', at: 1000 },
    entries: [],
    network: { ip: '192.168.1.10', connected: true },
    platform: 'android',
    appVersion: APP_VERSION,
    ...overrides,
  };
}

test('диагностика: без связи с ПК — ошибка и понятное пояснение', () => {
  const diag = buildDiagnosis(
    input(
      {},
      {
        link: 'offline',
        gameId: null,
        sample: null,
        electronics: null,
        pit: null,
        rivals: null,
      },
    ),
  );

  assert.equal(diag.severity, 'error');
  assert.equal(diag.title, 'Нет связи с ПК');
  assert.match(diag.explanation, /SIMDASH-Server\.exe/);
  assert.equal(diag.checks.find((check) => check.id === 'link')?.status, 'error');
  assert.equal(diag.checks.find((check) => check.id === 'sample')?.status, 'no-data');
  assert.equal(diag.counts.error >= 1, true);
});

test('диагностика: подключение и связь без игры — предупреждения', () => {
  const connecting = buildDiagnosis(
    input({}, { link: 'connecting', gameId: null, sample: null, electronics: null, pit: null, rivals: null }),
  );
  assert.equal(connecting.severity, 'warn');
  assert.equal(connecting.title, 'Идёт подключение к ПК');

  const noGame = buildDiagnosis(
    input({}, { link: 'live', gameId: null, sample: null, electronics: null, pit: null, rivals: null }),
  );
  assert.equal(noGame.severity, 'warn');
  assert.equal(noGame.title, 'ПК на связи, игра не найдена');
  assert.match(noGame.explanation, /ACC, AC, AC Evo, AC Rally или AMS2/);
  assert.equal(noGame.checks.find((check) => check.id === 'game')?.status, 'warn');
});

test('диагностика: игра найдена, но замеров нет — «данных нет», а не «работает»', () => {
  const diag = buildDiagnosis(input({}, { sample: null }));
  assert.equal(diag.severity, 'warn');
  assert.equal(diag.title, 'ПК на связи, данных из игры нет');
  assert.match(diag.explanation, /гараже/);
  assert.equal(diag.checks.find((check) => check.id === 'sample')?.status, 'no-data');
  assert.equal(diag.checks.find((check) => check.id === 'base')?.status, 'no-data');
});

test('диагностика: полный живой замер — связь в норме, все основные поля работают', () => {
  const diag = buildDiagnosis(input({ entries: [{ id: 1, at: 1000, level: 'info', message: 'ok' }] }));
  assert.equal(diag.severity, 'ok');
  assert.equal(diag.title, 'Связь с ПК в норме');
  assert.match(diag.explanation, /телеметрия ACC идёт/);
  assert.doesNotMatch(diag.explanation, /Не все данные/);
  for (const id of ['base', 'tyres', 'pressure', 'brakes', 'wear', 'camber', 'electronics', 'pit', 'lap', 'rivals', 'errors']) {
    assert.equal(diag.checks.find((check) => check.id === id)?.status, 'ok', id);
  }
  assert.equal(diag.counts.error, 0);
});

test('диагностика: частичные данные — видно, сколько колёс не пришло и чего не хватает', () => {
  const partial: Sample = {
    ...SAMPLE,
    tyres: [0, 80, 80, 80],
    pressure: [25.5, 25.6] as number[],
    brakeTemp: [0, 0, 0, 0],
    electronics: null,
    lap: null,
  };
  const diag = buildDiagnosis(
    input({}, { sample: partial, electronics: null, rivals: [] }),
  );

  assert.equal(diag.severity, 'ok');
  assert.match(diag.explanation, /Не все данные получены/);
  assert.equal(diag.checks.find((check) => check.id === 'tyres')?.detail, 'получено 3/4 колёс');
  assert.equal(diag.checks.find((check) => check.id === 'pressure')?.detail, 'получено 2/4 колёс');
  assert.equal(diag.checks.find((check) => check.id === 'brakes')?.status, 'no-data');
  assert.equal(diag.checks.find((check) => check.id === 'electronics')?.status, 'no-data');
  assert.equal(diag.checks.find((check) => check.id === 'lap')?.status, 'no-data');
  assert.equal(diag.checks.find((check) => check.id === 'rivals')?.status, 'no-data');
  assert.equal(buildDiagnosis(input({}, { sample: partial, electronics: null })).checks.find((c) => c.id === 'base')?.status, 'ok');
});

test('диагностика: последняя ошибка и журнал попадают в чек-лист', () => {
  const diag = buildDiagnosis(
    input({
      lastError: { at: 5000, message: 'Связь с ПК потеряна (код 1006)' },
      entries: [
        { id: 1, at: 4000, level: 'warn', message: 'Предупреждение' },
        { id: 2, at: 5000, level: 'error', message: 'Связь с ПК потеряна (код 1006)' },
      ],
    }),
  );

  const errors = diag.checks.find((check) => check.id === 'errors');
  assert.equal(errors?.status, 'error');
  assert.match(errors?.detail ?? '', /зафиксировано: 1, последняя/);
  assert.equal(diag.counts.error, 1);
});

test('диагностика: автопоиск и сеть телефона отражаются в чек-листе', () => {
  const failed = buildDiagnosis(
    input(
      {
        discovery: { status: 'not-found', detail: 'ПК не найден в сети', at: 1000 },
        network: { ip: null, connected: false },
      },
      {},
    ),
  );
  assert.equal(failed.checks.find((check) => check.id === 'discovery')?.status, 'warn');
  assert.equal(failed.checks.find((check) => check.id === 'network')?.status, 'error');

  const off = buildDiagnosis(
    input({ discovery: { status: 'off', detail: 'только Android', at: null } }),
  );
  assert.equal(off.checks.find((check) => check.id === 'discovery')?.status, 'no-data');
});

test('отчёт: содержит связь, ошибку, чек-лист и хвост журнала', () => {
  const at = new Date(2026, 11, 19, 17, 5, 9).getTime();
  const report = buildReport(
    input({
      lastError: { at, message: 'Связь с ПК потеряна (код 1006)' },
      entries: [
        { id: 1, at: at - 2000, level: 'info', message: 'Попытка подключения' },
        { id: 2, at, level: 'error', message: 'Связь с ПК потеряна (код 1006)' },
      ],
    }),
    at,
  );

  assert.equal(REPORT_FILE_NAME, 'report-latest.txt');
  assert.match(report, /^SIMDASH MV \d+\.\d+\.\d+ — диагностический отчёт/m);
  assert.match(report, /Сформирован: 19\.12\.2026 17:05:09/);
  assert.match(report, /Итог: Связь с ПК в норме/);
  assert.match(report, /Адрес сервера: ws:\/\/192\.168\.1\.5:8088/);
  assert.match(report, /Последняя ошибка: Связь с ПК потеряна \(код 1006\)/);
  assert.match(report, /\[РАБОТАЕТ\] Температура шин: 4\/4 колеса/);
  assert.match(report, /\[ОШИБКА\] Критические ошибки/);
  assert.match(report, /\[17:05:07\] ИНФО: Попытка подключения/);
  assert.match(report, /\[17:05:09\] ОШИБКА: Связь с ПК потеряна \(код 1006\)/);
  assert.match(report, /ХВОСТ ЖУРНАЛА \(последние 2 из 2\)/);
  assert.doesNotMatch(report, /undefined/);
});

test('формат времени и имена игр', () => {
  const at = new Date(2026, 0, 2, 3, 4, 5).getTime();
  assert.equal(formatDiagTime(at), '03:04:05');
  assert.equal(formatDiagDateTime(at), '02.01.2026 03:04:05');
  assert.equal(gameLabel('acc'), 'ACC');
  assert.equal(gameLabel('ac'), 'AC');
  assert.equal(gameLabel('acevo'), 'AC Evo');
  assert.equal(gameLabel('acrally'), 'AC Rally');
  assert.equal(gameLabel('ams2'), 'AMS2');
  assert.equal(gameLabel('fake'), 'тестовый круг (fake)');
  assert.equal(gameLabel(null), 'не найдена');
});
