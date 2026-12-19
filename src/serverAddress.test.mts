import assert from 'node:assert/strict';
import { test } from 'node:test';

import { isValidHost, parsePairingCode } from './serverAddress.ts';

test('QR с ПК: simdash://connect с хостом и портом', () => {
  assert.equal(
    parsePairingCode('simdash://connect?host=192.168.100.137&port=8088'),
    'ws://192.168.100.137:8088',
  );
});

test('QR с ПК: без порта — порт по умолчанию', () => {
  assert.equal(
    parsePairingCode('simdash://connect?host=192.168.137.1'),
    'ws://192.168.137.1:8088',
  );
});

test('QR с ПК: порядок параметров не важен', () => {
  assert.equal(
    parsePairingCode('simdash://connect?port=9000&host=10.0.0.5'),
    'ws://10.0.0.5:9000',
  );
});

test('QR с ПК: хост в нижнем регистре и с пробелами по краям', () => {
  assert.equal(
    parsePairingCode('  SIMDASH://CONNECT?host=MyPC.LOCAL&port=8088  '),
    'ws://mypc.local:8088',
  );
});

test('ws:// с портом и без', () => {
  assert.equal(parsePairingCode('ws://192.168.1.5:8088'), 'ws://192.168.1.5:8088');
  assert.equal(parsePairingCode('ws://192.168.1.5'), 'ws://192.168.1.5:8088');
  assert.equal(parsePairingCode('ws://192.168.1.5:8088/'), 'ws://192.168.1.5:8088');
});

test('host:port и просто host', () => {
  assert.equal(parsePairingCode('192.168.1.5:8088'), 'ws://192.168.1.5:8088');
  assert.equal(parsePairingCode('192.168.1.5'), 'ws://192.168.1.5:8088');
  assert.equal(parsePairingCode('desktop-pc.local:8088'), 'ws://desktop-pc.local:8088');
});

test('пустая строка и мусор — null', () => {
  assert.equal(parsePairingCode(''), null);
  assert.equal(parsePairingCode('   '), null);
  assert.equal(parsePairingCode('просто текст'), null);
  assert.equal(parsePairingCode('192.168.1.5:8088/path'), null);
  assert.equal(parsePairingCode('192.168.1.5:8088 лишнее'), null);
});

test('чужие схемы и другие действия simdash:// — null', () => {
  assert.equal(parsePairingCode('http://192.168.1.5:8088'), null);
  assert.equal(parsePairingCode('https://example.com'), null);
  assert.equal(parsePairingCode('simdash://other?host=192.168.1.5'), null);
  assert.equal(parsePairingCode('simdash://connect'), null);
  assert.equal(parsePairingCode('simdash://connect?port=8088'), null);
  assert.equal(parsePairingCode('simdash://connect?host=192.168.1.5&port=abc'), null);
  assert.equal(parsePairingCode('simdash://connect?host=192.168.1.5&port='), null);
  assert.equal(parsePairingCode('simdash://connect?host=%E0%A4%A&port=8088'), null);
});

test('порт вне диапазона — null', () => {
  assert.equal(parsePairingCode('192.168.1.5:0'), null);
  assert.equal(parsePairingCode('192.168.1.5:65536'), null);
  assert.equal(parsePairingCode('192.168.1.5:-1'), null);
  assert.equal(parsePairingCode('192.168.1.5:'), null);
});

test('битый IPv4 и плохие метки — null', () => {
  assert.equal(parsePairingCode('999.168.1.5:8088'), null);
  assert.equal(parsePairingCode('192.168.1:8088'), null);
  assert.equal(parsePairingCode('-bad.local:8088'), null);
  assert.equal(parsePairingCode('bad-.local:8088'), null);
  assert.equal(isValidHost(''), false);
  assert.equal(isValidHost('192.168.1.5'), true);
  assert.equal(isValidHost('192.168.1.256'), false);
});
