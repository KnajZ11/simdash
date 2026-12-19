import assert from 'node:assert/strict';
import { test } from 'node:test';

import { formatTyrePressure, formatTyreTemperature } from './telemetry.ts';
import { tyreHeatCells, wearShare } from './tyreHeat.ts';

function rgb(hex: string): [number, number, number] {
  assert.match(hex, /^#[0-9A-F]{6}$/);
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

test('тепловая карта: без температуры — null', () => {
  assert.equal(tyreHeatCells(undefined), null);
  assert.equal(tyreHeatCells(null), null);
  assert.equal(tyreHeatCells(0), null);
  assert.equal(tyreHeatCells(Number.NaN), null);
  assert.equal(tyreHeatCells(Number.POSITIVE_INFINITY), null);
});

test('тепловая карта: холодная шина синяя, рабочая зелёная', () => {
  const cold = tyreHeatCells(60);
  assert.ok(cold);
  for (const cell of cold) {
    const [red, green, blue] = rgb(cell);
    assert.ok(blue > red && blue > green, `холодная зона должна быть синей: ${cell}`);
  }

  const warm = tyreHeatCells(81.6);
  assert.ok(warm);
  assert.equal(new Set(warm).size, 6);
  for (const cell of warm) {
    const [red, green, blue] = rgb(cell);
    assert.ok(green > red && green > blue, `рабочая зона должна быть зелёной: ${cell}`);
  }
});

test('тепловая карта: перегретая шина оранжево-красная, самая горячая зона краснее', () => {
  const hot = tyreHeatCells(93.5);
  assert.ok(hot);
  assert.equal(new Set(hot).size, 6);
  for (const cell of hot) {
    const [red, green, blue] = rgb(cell);
    assert.ok(red > 220 && red > green && green > blue, `перегрев должен быть красно-оранжевым: ${cell}`);
  }

  const hottest = rgb(hot[4]);
  const coolest = rgb(hot[0]);
  assert.ok(hottest[1] < coolest[1], 'самая горячая зона должна быть краснее соседней');
});

test('тепловая карта: выше 110 °C цвет не выходит из палитры', () => {
  const veryHot = tyreHeatCells(160);
  assert.ok(veryHot);
  for (const cell of veryHot) {
    const [red, green, blue] = rgb(cell);
    assert.ok(red > 200 && green < 30 && blue < 30);
  }
});

test('износ для синей полосы: 0…1, мусор и отсутствие — null', () => {
  assert.equal(wearShare(0), 0);
  assert.equal(wearShare(0.12), 0.12);
  assert.equal(wearShare(1), 1);
  assert.equal(wearShare(undefined), null);
  assert.equal(wearShare(null), null);
  assert.equal(wearShare(-0.1), null);
  assert.equal(wearShare(1.1), null);
  assert.equal(wearShare(Number.NaN), null);
});

test('формат виджета: температура с десятыми, давление с psi', () => {
  assert.equal(formatTyreTemperature(93.5), '93.5');
  assert.equal(formatTyreTemperature(81), '81.0');
  assert.equal(formatTyreTemperature(undefined), undefined);
  assert.equal(formatTyreTemperature(Number.NaN), undefined);

  assert.equal(formatTyrePressure(25.5), '25.5psi');
  assert.equal(formatTyrePressure(24), '24.0psi');
  assert.equal(formatTyrePressure(undefined), undefined);
  assert.equal(formatTyrePressure(Number.POSITIVE_INFINITY), undefined);
});
