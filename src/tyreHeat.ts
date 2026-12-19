/**
 * Тепловая карта шины для виджета: цвет шести зон зависит только от
 * настоящей температуры корпуса (`tyres`). Отдельных датчиков по зонам
 * в памяти игры нет, поэтому зоны — оттенки одного значения, а не
 * выдуманные градусы. Ниже 70 °C — синий, 70…90 — зелёный, выше 90 —
 * оранжевый и красный; пороги те же, что у `tyreState`.
 */
import { TYRE_COLD_BELOW, TYRE_HOT_ABOVE } from './telemetry.ts';

export type TyreHeatCells = readonly [
  string,
  string,
  string,
  string,
  string,
  string,
];

type Rgb = readonly [number, number, number];
type Stop = { at: number; rgb: Rgb };

const COLD_STOPS: readonly Stop[] = [
  { at: 20, rgb: [16, 78, 196] },
  { at: 55, rgb: [26, 126, 248] },
  { at: TYRE_COLD_BELOW, rgb: [62, 172, 255] },
];

const WARM_STOPS: readonly Stop[] = [
  { at: TYRE_COLD_BELOW, rgb: [44, 198, 88] },
  { at: 82, rgb: [70, 224, 52] },
  { at: TYRE_HOT_ABOVE, rgb: [170, 234, 42] },
];

const HOT_STOPS: readonly Stop[] = [
  { at: TYRE_HOT_ABOVE, rgb: [255, 156, 16] },
  { at: 93, rgb: [255, 92, 10] },
  { at: 97, rgb: [246, 26, 12] },
  { at: 110, rgb: [214, 10, 10] },
];

/** Сдвиги зон вокруг температуры: верхний ряд 3 зоны, нижний ряд 3 зоны. */
const CELL_SHIFTS = [-1.2, 0.4, 1.6, -0.4, 2.0, 0.8] as const;

function mixColor(from: Rgb, to: Rgb, share: number): Rgb {
  return [
    from[0] + (to[0] - from[0]) * share,
    from[1] + (to[1] - from[1]) * share,
    from[2] + (to[2] - from[2]) * share,
  ];
}

function colorAt(temperature: number): Rgb {
  const stops =
    temperature < TYRE_COLD_BELOW
      ? COLD_STOPS
      : temperature <= TYRE_HOT_ABOVE
        ? WARM_STOPS
        : HOT_STOPS;

  if (temperature <= stops[0].at) return stops[0].rgb;
  const last = stops[stops.length - 1];
  if (temperature >= last.at) return last.rgb;

  for (let index = 1; index < stops.length; index += 1) {
    const previous = stops[index - 1];
    const current = stops[index];
    if (temperature <= current.at) {
      const share = (temperature - previous.at) / (current.at - previous.at);
      return mixColor(previous.rgb, current.rgb, share);
    }
  }
  return last.rgb;
}

function toHex([red, green, blue]: Rgb): string {
  return `#${[red, green, blue]
    .map((channel) => Math.round(Math.max(0, Math.min(255, channel))).toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()}`;
}

/** Цвета шести зон тепловой карты; `null` — температуры нет. */
export function tyreHeatCells(temperature: number | null | undefined): TyreHeatCells | null {
  if (temperature === null || temperature === undefined) return null;
  if (!Number.isFinite(temperature) || temperature <= 0) return null;

  return CELL_SHIFTS.map((shift) => toHex(colorAt(temperature + shift))) as unknown as TyreHeatCells;
}

/**
 * Доля износа 0…1 для синей полосы под температурой. `null` — значения
 * нет или оно вне шкалы; ноль — настоящий (новая шина), его показываем.
 */
export function wearShare(wear: number | null | undefined): number | null {
  if (wear === null || wear === undefined || !Number.isFinite(wear)) return null;
  if (wear < 0 || wear > 1) return null;
  return wear;
}
