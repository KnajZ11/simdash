import { StyleSheet, Text, View } from 'react-native';

import {
  brakeState,
  tyreFill,
  tyreState,
  type Sample,
} from '../telemetry';
import { colors } from '../theme';

const EMPTY = '—';

/**
 * Шкала полосы тормоза: 100 °C — пусто, 700 °C — полно. Это только геометрия
 * полосы, цвет и цифра берутся из настоящей температуры диска.
 */
const BRAKE_SCALE_MIN = 100;
const BRAKE_SCALE_MAX = 700;

/**
 * Два размера одного виджета: компактный на приборке и крупный на экране
 * «Шины». Геометрия вынесена в числа, чтобы оба размера не разъезжались
 * по пропорциям.
 */
type Metrics = {
  shoeWidth: number;
  shoeHeight: number;
  radius: number;
  tempFont: number;
  pressureFont: number;
  barWidth: number;
  barHeight: number;
  brakeFont: number;
  brakeColumn: number;
  padding: number;
  gap: number;
  headFont: number;
};

const COMPACT: Metrics = {
  shoeWidth: 52,
  shoeHeight: 56,
  radius: 13,
  tempFont: 16,
  pressureFont: 12,
  barWidth: 6,
  barHeight: 56,
  brakeFont: 9,
  brakeColumn: 20,
  padding: 11,
  gap: 6,
  headFont: 10,
};

const LARGE: Metrics = {
  shoeWidth: 100,
  shoeHeight: 100,
  radius: 24,
  tempFont: 30,
  pressureFont: 18,
  barWidth: 10,
  barHeight: 100,
  brakeFont: 13,
  brakeColumn: 42,
  padding: 16,
  gap: 10,
  headFont: 11,
};

/** Цвет по прогреву: холодное синим, в окне зелёным, перегретое красным. */
function tempColor(state: ReturnType<typeof tyreState>): string {
  if (state === 'cold') return '#5AA9FF';
  if (state === 'hot') return colors.danger;
  if (state === 'ok') return colors.ok;
  return colors.textDim;
}

function brakeFill(brake?: number): number {
  if (brake === undefined) return 0;

  const share = (brake - BRAKE_SCALE_MIN) / (BRAKE_SCALE_MAX - BRAKE_SCALE_MIN);

  return Math.max(0, Math.min(1, share));
}

/**
 * Тормозной диск колеса — тонкая полоса между шинами, мельче самих шин:
 * шина главная, диск подсказка. Цвет и цифра — по температуре диска.
 */
function BrakeBar({ brake, metrics }: { brake?: number; metrics: Metrics }) {
  const state = brakeState(brake);
  const empty = brake === undefined || state === null;
  const color = tempColor(state);
  const height = Math.round(brakeFill(brake) * 100);

  return (
    <View style={{ width: metrics.brakeColumn, alignItems: 'center', gap: 2 }}>
      <View
        style={{
          width: metrics.barWidth,
          height: metrics.barHeight,
          borderRadius: metrics.barWidth / 2,
          backgroundColor: '#1E1E24',
          justifyContent: 'flex-end',
          overflow: 'hidden',
        }}
      >
        <View
          style={{ height: `${height}%`, width: '100%', backgroundColor: color }}
        />
      </View>
      <Text
        style={[
          styles.brakeTemp,
          {
            color,
            fontSize: metrics.brakeFont,
          },
          empty && styles.valueEmpty,
        ]}
      >
        {empty ? EMPTY : String(Math.round(brake))}
      </Text>
    </View>
  );
}

/**
 * Шина одного колеса: корпус с заливкой по прогреву и цифрой внутри.
 * Давление стоит снаружи — у передних над шиной, у задних под ней, как
 * в штатном виджете ACC.
 */
function TyreShoe({
  pressure,
  temp,
  pressureSide,
  metrics,
}: {
  pressure?: number;
  temp?: number;
  pressureSide: 'above' | 'below';
  metrics: Metrics;
}) {
  const state = tyreState(temp);
  const color = tempColor(state);
  const fill = Math.round(tyreFill(temp) * 100);

  const pressureText = (
    <Text
      style={[
        styles.pressure,
        { fontSize: metrics.pressureFont },
        pressure === undefined && styles.valueEmpty,
      ]}
    >
      {pressure === undefined ? EMPTY : pressure.toFixed(1)}
    </Text>
  );

  return (
    <View style={styles.tyreSide}>
      {pressureSide === 'above' ? pressureText : null}
      <View
        style={[
          styles.shoe,
          {
            width: metrics.shoeWidth,
            height: metrics.shoeHeight,
            borderRadius: metrics.radius,
          },
          temp === undefined ? null : { borderColor: color },
        ]}
      >
        <View
          style={[styles.fill, { height: `${fill}%`, backgroundColor: color }]}
        />
        <Text
          style={[
            styles.temp,
            { fontSize: metrics.tempFont },
            temp === undefined && styles.valueEmpty,
          ]}
        >
          {temp === undefined ? EMPTY : temp.toFixed(0)}
        </Text>
      </View>
      {pressureSide === 'below' ? pressureText : null}
    </View>
  );
}

/** Одна ось: шина — полосы тормозов — шина. */
function TyreAxle({
  left,
  right,
  pressureSide,
  metrics,
}: {
  left: { pressure?: number; temp?: number; brake?: number };
  right: { pressure?: number; temp?: number; brake?: number };
  pressureSide: 'above' | 'below';
  metrics: Metrics;
}) {
  return (
    <View style={styles.axle}>
      <TyreShoe
        pressure={left.pressure}
        temp={left.temp}
        pressureSide={pressureSide}
        metrics={metrics}
      />
      <View style={styles.brakePair}>
        <BrakeBar brake={left.brake} metrics={metrics} />
        <BrakeBar brake={right.brake} metrics={metrics} />
      </View>
      <TyreShoe
        pressure={right.pressure}
        temp={right.temp}
        pressureSide={pressureSide}
        metrics={metrics}
      />
    </View>
  );
}

/**
 * Шины и тормоза: передняя ось сверху, задняя снизу, давления снаружи,
 * диски между шинами. Данных нет — шина пустая, цифры прочерком.
 */
export function TyresPanel({
  data,
  large = false,
}: {
  data: Sample | null;
  large?: boolean;
}) {
  const metrics = large ? LARGE : COMPACT;

  /** Колёса в памяти идут в порядке ЛП / ПП / ЛЗ / ПЗ. */
  const wheel = (index: number) => ({
    pressure: data?.pressure[index],
    temp: data?.tyres[index],
    brake: data?.brakeTemp[index],
  });

  return (
    <View
      style={[
        styles.panel,
        { padding: metrics.padding, gap: metrics.gap },
        large && styles.panelLarge,
      ]}
    >
      <View style={styles.head}>
        <Text style={[styles.headText, { fontSize: metrics.headFont }]}>
          TYRE · BRK °C
        </Text>
        <Text style={[styles.unit, { fontSize: metrics.headFont - 1 }]}>PSI</Text>
      </View>
      <TyreAxle
        left={wheel(0)}
        right={wheel(1)}
        pressureSide="above"
        metrics={metrics}
      />
      <TyreAxle
        left={wheel(2)}
        right={wheel(3)}
        pressureSide="below"
        metrics={metrics}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    flexGrow: 1,
    backgroundColor: colors.card,
    borderRadius: 12,
  },
  panelLarge: {
    borderRadius: 14,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headText: {
    color: colors.textDim,
    letterSpacing: 1,
  },
  unit: {
    color: colors.textMuted,
    letterSpacing: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 3,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  axle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  tyreSide: {
    alignItems: 'center',
    gap: 2,
  },
  pressure: {
    color: colors.text,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  shoe: {
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: '#0F0F12',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fill: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    opacity: 0.5,
  },
  temp: {
    color: colors.text,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  brakePair: {
    flexDirection: 'row',
    gap: 4,
  },
  brakeTemp: {
    color: colors.textDim,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  valueEmpty: {
    color: colors.textMuted,
  },
});
