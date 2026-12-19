import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  discoveryCandidates,
  discoverServer,
  localSubnet,
  parseDiscoveryPayload,
  probeHost,
  subnetHosts,
} from './discovery.ts';

test('подсеть телефона: только частные IPv4, без 0.0.0.0, loopback и публичных', () => {
  assert.equal(localSubnet('192.168.100.137'), '192.168.100');
  assert.equal(localSubnet(' 192.168.42.129 '), '192.168.42');
  assert.equal(localSubnet('10.0.0.5'), '10.0.0');
  assert.equal(localSubnet('172.20.1.5'), '172.20.1');
  assert.equal(localSubnet('172.32.1.5'), null);
  assert.equal(localSubnet('8.8.8.8'), null);
  assert.equal(localSubnet('0.0.0.0'), null);
  assert.equal(localSubnet('127.0.0.1'), null);
  assert.equal(localSubnet('192.168.1'), null);
  assert.equal(localSubnet('192.168.1.300'), null);
  assert.equal(localSubnet('не адрес'), null);
});

test('хосты /24: от .1 до .254, мусорный префикс — пусто', () => {
  const hosts = subnetHosts('192.168.100');

  assert.equal(hosts.length, 254);
  assert.equal(hosts[0], '192.168.100.1');
  assert.equal(hosts[253], '192.168.100.254');
  assert.deepEqual(subnetHosts('192.168.100.1'), []);
  assert.deepEqual(subnetHosts('300.1.1'), []);
});

test('кандидаты: своя подсеть первой, сети USB-модема после, без дублей', () => {
  const own = discoveryCandidates('192.168.100.137', ['192.168.100', '192.168.42']);

  assert.equal(own.length, 508);
  assert.equal(own[0], '192.168.100.1');
  assert.ok(own.includes('192.168.42.5'));
  assert.equal(new Set(own).size, own.length);

  const defaults = discoveryCandidates('192.168.100.137');
  assert.ok(defaults.includes('192.168.137.1'));
  assert.ok(defaults.includes('192.168.43.1'));
  assert.ok(!defaults.includes('192.168.43.255'));
  assert.deepEqual(discoveryCandidates('0.0.0.0', []), []);
  assert.deepEqual(discoveryCandidates('8.8.8.8', ['192.168.42']), []);
});

test('ответ автопоиска: только app=simdash и валидный ws-адрес', () => {
  const valid = parseDiscoveryPayload(
    { app: 'simdash', ws: 'ws://192.168.100.137:8088', port: 8088, game: 'acc' },
    '192.168.100.137',
  );
  assert.deepEqual(valid, { url: 'ws://192.168.100.137:8088', host: '192.168.100.137' });

  assert.equal(parseDiscoveryPayload({ app: 'other', ws: 'ws://192.168.1.5:8088' }, '192.168.1.5'), null);
  assert.equal(parseDiscoveryPayload(null, '192.168.1.5'), null);
  assert.equal(parseDiscoveryPayload({ app: 'simdash' }, 'не-хост'), null);
  assert.deepEqual(parseDiscoveryPayload({ app: 'simdash' }, '192.168.1.5'), {
    url: 'ws://192.168.1.5:8088',
    host: '192.168.1.5',
  });
});

type FakeFetch = typeof fetch;

function respond(payload: unknown): ReturnType<FakeFetch> {
  return Promise.resolve({
    ok: true,
    json: async () => payload,
  } as unknown as Response);
}

test('автопоиск находит ПК на нужном адресе и возвращает ws-адрес', async () => {
  const target = '192.168.1.5';
  const calls: string[] = [];
  const progress: number[] = [];

  const fakeFetch = ((input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    if (url.includes(`//${target}:8088/simdash`)) {
      return respond({ app: 'simdash', ws: `ws://${target}:8088`, port: 8088, game: null });
    }
    return Promise.reject(new Error('нет хоста'));
  }) as unknown as FakeFetch;

  const found = await discoverServer({
    localIp: '192.168.1.10',
    fetchImpl: fakeFetch,
    extraPrefixes: [],
    concurrency: 16,
    onProgress: (checked) => progress.push(checked),
  });

  assert.deepEqual(found, { url: `ws://${target}:8088`, host: target });
  assert.ok(calls.includes(`http://${target}:8088/simdash`));
  assert.ok(progress.length > 0);
});

test('автопоиск без ПК: все адреса молчат — null', async () => {
  const fakeFetch = (() => Promise.reject(new Error('нет хоста'))) as unknown as FakeFetch;
  const found = await discoverServer({
    localIp: '192.168.7.20',
    fetchImpl: fakeFetch,
    extraPrefixes: ['192.168.42'],
    concurrency: 32,
  });

  assert.equal(found, null);
});

test('автопоиск не виснет, когда адреса не отвечают: срабатывает таймаут', async () => {
  const hangingFetch = ((_input: RequestInfo | URL, init?: RequestInit) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('таймаут')));
    })) as unknown as FakeFetch;

  const started = Date.now();
  const found = await discoverServer({
    localIp: '192.168.7.20',
    fetchImpl: hangingFetch,
    extraPrefixes: [],
    timeoutMs: 10,
    concurrency: 64,
  });

  assert.equal(found, null);
  assert.ok(Date.now() - started < 2000);
});

test('одиночный зонд: чужой ответ и ошибка сети — null', async () => {
  const wrongApp = (() =>
    respond({ app: 'not-simdash' })) as unknown as FakeFetch;
  assert.equal(await probeHost('192.168.1.5', { fetchImpl: wrongApp }), null);

  const failing = (() => Promise.reject(new Error('сеть')) ) as unknown as FakeFetch;
  assert.equal(await probeHost('192.168.1.5', { fetchImpl: failing }), null);
});
