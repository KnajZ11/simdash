/**
 * Автопоиск сервера телефоном: на порту телеметрии 8088 отдаётся короткий
 * JSON `GET /simdash`. Приложение сканирует свою подсеть, находит этот ответ
 * и само подключается к `ws://<IP ПК>:8088` — без QR и ручного ввода IP.
 * Секретов здесь нет: только имя приложения, порт и текущая игра.
 */
const http = require('http');

const DISCOVERY_PATH = '/simdash';
const DISCOVERY_ALIASES = new Set([DISCOVERY_PATH, '/simdash.json']);

/** Ответ автопоиска. `game` — `acc`, `ac`, `acevo` или null, если игра закрыта. */
function buildDiscoveryPayload(host, port, game = null) {
  return {
    app: 'simdash',
    ws: `ws://${host}:${port}`,
    port,
    game: game ?? null,
  };
}

/** HTTP-сервер на порту телеметрии: WebSocket цепляется к нему же. */
function createDiscoveryServer({ port, getGame = () => null } = {}) {
  return http.createServer((request, response) => {
    const path = String(request.url || '').split('?')[0];

    if (request.method !== 'GET' || !DISCOVERY_ALIASES.has(path)) {
      response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('SIMDASH: здесь только /simdash');
      return;
    }

    // Host приходит от самого сканирующего телефона: по нему видно, какой
    // сетевой адрес ПК ему нужен (Wi-Fi, USB-модем, хот-спот).
    const host = String(request.headers.host || '').split(':')[0] || '127.0.0.1';
    const body = JSON.stringify(buildDiscoveryPayload(host, port, getGame()));

    response.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    response.end(body);
  });
}

module.exports = {
  DISCOVERY_PATH,
  buildDiscoveryPayload,
  createDiscoveryServer,
};
