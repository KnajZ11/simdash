import { brakeState, type Sample, type TempState } from '../telemetry';
import { colors } from '../theme';

export const EMPTY = '—';

/** Шкала полосы тормоза: 100 °C — пусто, 1500 °C — полно (предел правдоподобия диска). */
const BRAKE_SCALE_MIN = 100;
const BRAKE_SCALE_MAX = 1500;

/** Палитра виджета шин по референсу: тёмно-синие плашки, синий износ. */
export const TYRE_SURFACE = {
  tempBg: '#0D2233',
  pressureBg: '#163B55',
  gaugeBg: '#174362',
  gaugeFill: '#005FFF',
  centerLine: '#16876B',
  brakeBox: '#1B1B1E',
  brakeText: '#FF5A1F',
  brakeTrack: '#0A0C10',
  greenFill: '#7FA51A',
  orangeFill: '#FF5A1F',
  hot: '#FF4B38',
} as const;

export type WheelData = {
  pressure?: number;
  temp?: number;
  brake?: number;
  wear?: number | null;
};

export type BoxMetrics = {
  scale: number;
  colW: number;
  tyreH: number;
  stripH: number;
  gaugeH: number;
  pressureW: number;
  pressureH: number;
  outerGap: number;
  centerGap: number;
  vGap: number;
  gaugeGap: number;
  totalW: number;
  totalH: number;
  leftColX: number;
  rightColX: number;
  rightPressureX: number;
  frontTempY: number;
  gauge1Y: number;
  gauge2Y: number;
  rearTempY: number;
  rearTyreY: number;
  tempFont: number;
  pressureFont: number;
  brakeFont: number;
  brakeBoxW: number;
};

/** Колёса в памяти идут в порядке ЛП / ПП / ЛЗ / ПЗ. */
export function wheelAt(data: Sample | null, index: number): WheelData {
  return {
    pressure: data?.pressure[index],
    temp: data?.tyres[index],
    brake: data?.brakeTemp[index],
    wear: data?.wear?.[index],
  };
}

export function brakeFillShare(brake?: number): number | null {
  if (brake === undefined || brakeState(brake) === null) return null;
  const share = (brake - BRAKE_SCALE_MIN) / (BRAKE_SCALE_MAX - BRAKE_SCALE_MIN);
  return Math.max(0, Math.min(1, share));
}

export function brakeTempText(brake?: number): string | undefined {
  if (brake === undefined || brakeState(brake) === null) return undefined;
  return String(Math.round(brake));
}

export function brakeBarColor(state: TempState | null): string {
  if (state === 'cold') return '#5AA9FF';
  if (state === 'hot') return colors.danger;
  if (state === 'ok') return TYRE_SURFACE.greenFill;
  return colors.textMuted;
}

export function box(left: number, top: number, width: number, height: number) {
  return { position: 'absolute' as const, left, top, width, height };
}

/** Геометрия крупного виджета: пропорции референса 360×211 в масштабе экрана. */
export function largeMetrics(scale: number): BoxMetrics {
  const colW = 77 * scale;
  const tyreH = 56 * scale;
  const stripH = 23 * scale;
  const gaugeH = 16 * scale;
  const pressureW = 74 * scale;
  const pressureH = 17 * scale;
  const outerGap = 9 * scale;
  const centerGap = 40 * scale;
  const vGap = 4 * scale;
  const gaugeGap = 5 * scale;

  const leftColX = pressureW + outerGap;
  const rightColX = leftColX + colW + centerGap;
  const rightPressureX = rightColX + colW + outerGap;
  const frontTempY = tyreH + vGap;
  const gauge1Y = frontTempY + stripH + vGap;
  const gauge2Y = gauge1Y + gaugeH + gaugeGap;
  const rearTempY = gauge2Y + gaugeH + vGap;
  const rearTyreY = rearTempY + stripH + vGap;

  return {
    scale,
    colW,
    tyreH,
    stripH,
    gaugeH,
    pressureW,
    pressureH,
    outerGap,
    centerGap,
    vGap,
    gaugeGap,
    totalW: pressureW * 2 + outerGap * 2 + colW * 2 + centerGap,
    totalH: rearTyreY + tyreH,
    leftColX,
    rightColX,
    rightPressureX,
    frontTempY,
    gauge1Y,
    gauge2Y,
    rearTempY,
    rearTyreY,
    tempFont: 23 * scale,
    pressureFont: 15.5 * scale,
    brakeFont: 14.5 * scale,
    brakeBoxW: 44 * scale,
  };
}
