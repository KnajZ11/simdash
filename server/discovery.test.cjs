/**
 * Проверка ответа автопоиска и HTTP-сервера на 8088: телефон должен получить
 * `ws://<host>:8088` без ручного ввода адреса.
 */
const assert = require('node:assert/strict');
const http = require('node:http');
const { test } = require('node:test');

const {
  DISCOVERY_PATH,
  buildDiscoveryPayload,
  createDiscoveryServer,
} = require('./discovery.cjs');

test('ответ автопоиска: имя приложения, ws-адрес, порт и игра', () => {
  assert.equal(DISCOVERY_PATH, '/simdash');
  assert.deepEqual(buildDiscoveryPayload('192.168.100.137', 8088, 'acc'), {
    app: 'simdash',
    ws: 'ws://192.168.100.137:8088',
    port: 8088,
    game: 'acc',
  });
  assert.equal(buildDiscoveryPayload('192.168.42.5', 8088).game, null);
});

function httpGet(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => { body += chunk; });
      response.on('end', () => resolve({ status: response.statusCode, body }));
    }).on('error', reject);
  });
}

test('HTTP-сервер отдаёт /simdash и закрывает остальные пути', async () => {
  const server = createDiscoveryServer({ port: 8088, getGame: () => 'acevo' });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  try {
    const { port } = server.address();
    const response = await httpGet(`http://127.0.0.1:${port}/simdash`);
    assert.equal(response.status, 200);

    const payload = JSON.parse(response.body);
    assert.equal(payload.app, 'simdash');
    assert.equal(payload.ws, `ws://127.0.0.1:8088`);
    assert.equal(payload.port, 8088);
    assert.equal(payload.game, 'acevo');

    const alias = await httpGet(`http://127.0.0.1:${port}/simdash.json`);
    assert.equal(alias.status, 200);

    const missing = await httpGet(`http://127.0.0.1:${port}/`);
    assert.equal(missing.status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
