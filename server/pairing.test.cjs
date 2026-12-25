/**
 * Проверка QR-подключения без сети: адреса интерфейсов подделываются,
 * печать ловится в массив строк, страница подключения — локальный HTTP.
 */
const assert = require('node:assert/strict');
const http = require('node:http');
const { test } = require('node:test');

const {
  PAIRING_PORT,
  buildPairingUrl,
  listLanAddresses,
  printPairing,
  buildQrSvg,
  buildPairingPage,
  startPairingPage,
} = require('./pairing.cjs');

test('ссылка для QR: схема simdash с хостом и портом', () => {
  assert.equal(PAIRING_PORT, 8088);
  assert.equal(
    buildPairingUrl('192.168.100.137', 8088),
    'simdash://connect?host=192.168.100.137&port=8088',
  );
  assert.equal(
    buildPairingUrl('192.168.137.1'),
    'simdash://connect?host=192.168.137.1&port=8088',
  );
});

test('адреса ПК: только LAN IPv4, без loopback, link-local и дублей', () => {
  const interfaces = {
    loopback: [{ address: '127.0.0.1', family: 'IPv4', internal: true }],
    wifi: [{ address: '10.0.0.7', family: 'IPv4', internal: false }],
    ethernet: [{ address: '192.168.100.137', family: 'IPv4', internal: false }],
    apipa: [{ address: '169.254.10.20', family: 'IPv4', internal: false }],
    ipv6: [{ address: 'fe80::1', family: 'IPv6', internal: false }],
    duplicate: [{ address: '192.168.100.137', family: 4, internal: false }],
  };

  assert.deepEqual(listLanAddresses(interfaces), ['192.168.100.137', '10.0.0.7']);
});

test('QR печатается для каждого адреса вместе с текстовой ссылкой', () => {
  const lines = [];
  const interfaces = {
    ethernet: [{ address: '192.168.100.137', family: 'IPv4', internal: false }],
  };

  const addresses = printPairing({ port: 8088, interfaces, log: (line) => lines.push(line) });
  const output = lines.join('\n');

  assert.deepEqual(addresses, ['192.168.100.137']);
  assert.ok(output.includes('192.168.100.137:8088'));
  assert.ok(output.includes('simdash://connect?host=192.168.100.137&port=8088'));
  // У малого QR видны блоки полупрозрачных символов, а не только пустой текст.
  assert.ok(output.includes('▄') || output.includes('█'));
});

test('без LAN-адресов печатается понятное сообщение, а не пустой QR', () => {
  const lines = [];
  const addresses = printPairing({
    interfaces: { loopback: [{ address: '127.0.0.1', family: 'IPv4', internal: true }] },
    log: (line) => lines.push(line),
  });

  assert.deepEqual(addresses, []);
  assert.ok(lines.join('\n').includes('LAN-адрес ПК не найден'));
});

test('SVG-QR: видны модули кода и он отличается для разных адресов', () => {
  const first = buildQrSvg(buildPairingUrl('192.168.100.137', 8088));
  const second = buildQrSvg(buildPairingUrl('192.168.137.1', 8088));

  assert.ok(first.startsWith('<svg '));
  assert.ok(first.includes('viewBox="0 0 37 37"'));
  assert.ok((first.match(/<rect /g) || []).length > 100);
  assert.ok(first.includes('fill="#000000"'));
  assert.notEqual(first, second);
});

test('страница подключения: QR, адрес, шаги и отдельный экран без сети', () => {
  const page = buildPairingPage(['192.168.100.137'], 8088);

  assert.ok(page.includes('Подключение телефона к ПК'));
  assert.ok(page.includes('<svg'));
  assert.ok(page.includes('192.168.100.137:8088'));
  assert.ok(page.includes('data-address="192.168.100.137:8088"'));
  assert.ok(page.includes('Сканировать QR'));
  assert.ok(page.includes('Разрешить'));
  assert.ok(page.includes('Веб-пульт'));

  const empty = buildPairingPage([], 8088);
  assert.ok(empty.includes('ПК не видит сеть'));
  assert.ok(!empty.includes('<svg'));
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

test('локальная страница подключения отдаёт QR по / и 404 на остальное', async () => {
  const interfaces = {
    wifi: [{ address: '192.168.100.137', family: 'IPv4', internal: false }],
  };
  const server = startPairingPage({
    port: 0,
    pairingPort: 8088,
    interfaces: () => interfaces,
    log: () => {},
  });

  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  try {
    const { address, port } = server.address();
    assert.equal(address, '127.0.0.1');
    assert.notEqual(port, 0);

    const page = await httpGet(`http://127.0.0.1:${port}/`);
    assert.equal(page.status, 200);
    assert.ok(page.body.includes('Подключение телефона к ПК'));
    assert.ok(page.body.includes('<svg'));
    assert.ok(page.body.includes('192.168.100.137:8088'));

    const index = await httpGet(`http://127.0.0.1:${port}/index.html`);
    assert.equal(index.status, 200);

    const missing = await httpGet(`http://127.0.0.1:${port}/other`);
    assert.equal(missing.status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
