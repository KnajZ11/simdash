import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseMinutes } from './time.ts';

test('1:45.3 — минуты и десятые', () => {
  const value = parseMinutes('1:45.3');
  assert.ok(value !== null);
  assert.ok(Math.abs(value - 1.755) < 1e-9);
});

test('1:45 без десятых', () => {
  assert.equal(parseMinutes('1:45'), 1.75);
});

test('2:00 — ровно две минуты', () => {
  assert.equal(parseMinutes('2:00'), 2);
});

test('дробные минуты через запятую', () => {
  assert.equal(parseMinutes('1,75'), 1.75);
});

test(':30 — полминуты', () => {
  assert.equal(parseMinutes(':30'), 0.5);
});

test('пустая строка — это «не введено»', () => {
  assert.equal(parseMinutes('   '), null);
});

test('секунды 60 и больше — ошибка, а не 2:15', () => {
  assert.equal(parseMinutes('1:75'), null);
});

test('три части — ошибка', () => {
  assert.equal(parseMinutes('1:45:30'), null);
});

test('буквы — ошибка', () => {
  assert.equal(parseMinutes('минута'), null);
});
