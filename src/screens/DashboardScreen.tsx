import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import {
  formatBrakeBias,
  formatDelta,
  formatFuel,
  formatGap,
  formatGear,
  formatLapTime,
  formatPercent,
  formatRpm,
  formatSpeed,
  formatSteer,
  shiftLit,
  type Electronics,
  type Gap,
  type LapSample,
  type Sample,
} from '../telemetry';
import { TyresPanel } from '../components/TyresPanel';
import { Credit } from '../components/Credit';
import { colors } from '../theme';
import type { TelemetryState } from '../useTelemetry';

/**
 * Приборка по мотивам игрового HUD ACC: те же ячейки в том же порядке.
 * Данных из игры пока нет, поэтому каждое значение — прочерк.
 * Когда появится ПК-сервер, прочерки заменяются на цифры, раскладка не меняется.
 */

const EMPTY = '—';

/**
 * Линейка shift light: зелёная зона, янтарная, красная и синяя вспышка
 * на точке переключения. Лампы зажигаются по оборотам от 75 % отсечки,
 * а гаснут все, когда отсечка неизвестна — подсказка не на месте вредна.
 */
const LED_COLORS = [
  '#4ADE80', '#4ADE80', '#4ADE80', '#4ADE80', '#4ADE80',
  '#4ADE80', '#4ADE80', '#4ADE80', '#4ADE80',
  '#FFB020', '#FFB020', '#FFB020',
  '#FF6B5A', '#FF6B5A',
  '#5AA9FF',
];

const LED_OFF = '#1E1E24';

/** Ячейка «подпись сверху, значение снизу». Без данных — прочерк. */
function Cell({
  label,
  value,
  size = 'normal',
  align = 'left',
  color,
}: {
  label: string;
  value?: string;
  size?: 'small' | 'normal' | 'big';
  align?: 'left' | 'right';
  color?: string;
}) {
  return (
    <View style={[styles.cell, align === 'right' && styles.cellRight]}>
      <Text style={styles.label}>{label}</Text>
      <Text
        style={[
          styles.value,
          size === 'small' && styles.valueSmall,
          size === 'big' && styles.valueBig,
          value === undefined && styles.valueEmpty,
          color ? { color } : null,
        ]}
      >
        {value ?? EMPTY}
      </Text>
    </View>
  );
}

/**
 * Строка настроек электроники: карта двигателя, две ступени тяга-контроля,
 * ABS и тормозной баланс. Значения — то, что водитель выставил на руле;
 * пока их нет, в ячейке прочерк.
 */
function StatusStrip({ electronics }: { electronics: Electronics | null }) {
  /** Число в строку; `null` и `undefined` — прочерк, а ноль показывается. */
  const show = (value: number | null | undefined, format: (input: number) => string = String) =>
    value === null || value === undefined ? null : format(value);

  const cells: Array<{ label: string; value: string | null }> = [
    { label: 'MAP', value: show(electronics?.map) },
    { label: 'TC1', value: show(electronics?.tc) },
    { label: 'TC2', value: show(electronics?.tcCut) },
    { label: 'ABS', value: show(electronics?.abs) },
    { label: 'BB', value: show(electronics?.brakeBias, formatBrakeBias) },
  ];
  return (
    <View style={styles.strip}>
      {cells.map((cell) => (
        <View key={cell.label} style={styles.stripCell}>
          <Text style={styles.label}>{cell.label}</Text>
          <Text style={[styles.stripValue, cell.value === null && styles.valueEmpty]}>
            {cell.value ?? EMPTY}
          </Text>
        </View>
      ))}
    </View>
  );
}

/**
 * Подсказка переключения. `lit` — сколько сегментов зажжено; остальные
 * погашены. Когда зажглись все — вся полоса мигает красным: это команда
 * переключаться, и её видно боковым зрением.
 */
function ShiftLight({ lit = 0 }: { lit?: number }) {
  const full = lit >= LED_COLORS.length;
  const [flash, setFlash] = useState(false);

  useEffect(() => {
    if (!full) {
      setFlash(false);
      return;
    }

    const timer = setInterval(() => setFlash((value) => !value), 90);

    return () => clearInterval(timer);
  }, [full]);

  return (
    <View style={styles.shiftRow}>
      <Text style={styles.shiftLabel}>SHIFT</Text>
      <View style={styles.leds}>
        {LED_COLORS.map((color, index) => {
          const on = full ? flash : index < lit;
          return (
            <View
              key={index}
              style={[
                styles.led,
                { backgroundColor: on ? (full ? colors.danger : color) : LED_OFF },
              ]}
            />
          );
        })}
      </View>
    </View>
  );
}

function Cluster({ data, history }: { data: Sample | null; history: Sample[] }) {
  const lit = data ? shiftLit(data.rpm, data.maxRpm, LED_COLORS.length) : 0;

  return (
    <View style={styles.cluster}>
      <View style={styles.clusterAccent} />
      <ShiftLight lit={lit} />
      <View style={styles.clusterRow}>
        <View style={styles.clusterSide}>
          <Text style={styles.label}>RPM</Text>
          <Text style={[styles.rpm, !data && styles.valueEmpty]}>
            {data ? formatRpm(data.rpm) : EMPTY}
          </Text>
        </View>
        <Text style={[styles.gear, !data && styles.valueEmpty]}>
          {data ? formatGear(data.gear) : EMPTY}
        </Text>
        <View style={[styles.clusterSide, styles.clusterSideRight]}>
          <Text style={styles.label}>SPEED</Text>
          <Text style={[styles.speed, !data && styles.valueEmpty]}>
            {data ? formatSpeed(data.speed) : EMPTY}
          </Text>
        </View>
      </View>
      <View style={styles.clusterDivider} />
      <DriveRow data={data} history={history} />
    </View>
  );
}

/**
 * Круг, дельта и позиция. Время текущего круга ещё не зачтено игрой или
 * эталона нет — ячейка держит прочерк, а не ноль.
 */
function LapPanel({
  lap,
  delta,
  gap,
}: {
  lap: LapSample | null;
  delta: number | null;
  gap: Gap | null;
}) {
  const deltaText = formatDelta(delta);
  const deltaColor =
    delta === null ? undefined : delta <= 0 ? colors.ok : colors.danger;

  /** Время круга зелёное, когда круг зачтён, и красное, когда срезан. */
  const lapColor =
    lap?.valid === true
      ? colors.ok
      : lap?.valid === false
        ? colors.danger
        : undefined;

  return (
    <View style={styles.panel}>
      <Cell
        label="CURRENT LAP"
        size="big"
        value={formatLapTime(lap?.current ?? null)}
        color={lapColor}
      />
      <Cell label="DELTA" value={deltaText} color={deltaColor} />
      <View style={styles.panelRow}>
        <Cell label="LAST LAP" value={formatLapTime(lap?.last ?? null)} />
        <Cell
          label="BEST LAP"
          align="right"
          value={formatLapTime(lap?.best ?? null)}
        />
      </View>
      <View style={styles.panelRow}>
        <Cell label="LAPS" size="small" value={lap ? String(lap.count) : undefined} />
        <Cell
          label="POS"
          size="small"
          align="right"
          value={lap && lap.position > 0 ? String(lap.position) : undefined}
        />
      </View>
      <View style={styles.panelRow}>
        <Cell label="AHEAD" size="small" value={formatGap(gap?.ahead ?? null)} />
        <Cell
          label="BEHIND"
          size="small"
          align="right"
          value={formatGap(gap?.behind ?? null)}
        />
      </View>
    </View>
  );
}

function FuelStrip({ fuel }: { fuel?: number }) {
  return (
    <View style={styles.fuel}>
      <View style={styles.fuelItem}>
        <Cell label="FUEL USED" />
      </View>
      <View style={styles.divider} />
      <View style={[styles.fuelItem, styles.fuelCenter]}>
        <Cell
          label="FUEL LEVEL"
          value={fuel === undefined ? undefined : formatFuel(fuel)}
        />
      </View>
      <View style={styles.divider} />
      <View style={styles.fuelItem}>
        <Cell label="FUEL LAST LAP" align="right" />
      </View>
    </View>
  );
}

/** Вертикальный индикатор нажатия: газ или тормоз. */
function Meter({
  label,
  color,
  value,
}: {
  label: string;
  color: string;
  value: number | null;
}) {
  const fill = value === null ? 0 : Math.max(0, Math.min(1, value));

  return (
    <View style={styles.meter}>
      <Text style={styles.meterLabel}>{label}</Text>
      <View style={styles.meterTrack}>
        <View
          style={[
            styles.meterFill,
            { backgroundColor: color, height: `${Math.round(fill * 100)}%` },
          ]}
        />
      </View>
      <Text style={[styles.meterValue, value === null && styles.valueEmpty]}>
        {value === null ? EMPTY : formatPercent(value)}
      </Text>
    </View>
  );
}

/**
 * След педалей: каждая колонка — один замер, тормоз растёт вниз от середины,
 * газ — вверх от неё. Пока замеров нет, рисуются две нулевые линии.
 */
function Trace({ history }: { history: Sample[] }) {
  return (
    <View style={styles.traceBox}>
      <View style={styles.traceGrid}>
        <View style={styles.traceGridLine} />
        <View style={styles.traceGridLine} />
        <View style={styles.traceGridLine} />
      </View>

      {history.length === 0 ? (
        <>
          <View style={[styles.traceCurve, styles.traceThrottle]} />
          <View style={[styles.traceCurve, styles.traceBrake]} />
        </>
      ) : (
        <View style={styles.traceColumns}>
          {history.map((point, index) => (
            <View key={index} style={styles.traceColumn}>
              <View style={styles.traceTop}>
                <View
                  style={[
                    styles.traceBrakeBar,
                    { height: `${Math.round(point.brake * 100)}%` },
                  ]}
                />
              </View>
              <View style={styles.traceBottom}>
                <View
                  style={[
                    styles.traceGasBar,
                    { height: `${Math.round(point.gas * 100)}%` },
                  ]}
                />
              </View>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

/**
 * Полоса DRIVE: след педалей за последние секунды, степень нажатия газа
 * и тормоза, угол поворота руля. Данных нет — линии на нуле, значения прочерком.
 */
function DriveRow({ data, history }: { data: Sample | null; history: Sample[] }) {
  const degrees = data ? Math.round((data.steer * 180) / Math.PI) : 0;

  return (
    <View style={styles.driveRow}>
      <Trace history={history} />

      <View style={styles.meters}>
        <Meter label="GAS" color="#4ADE80" value={data ? data.gas : null} />
        <Meter label="BRK" color="#FF6B5A" value={data ? data.brake : null} />
      </View>

      <View style={styles.steerBox}>
        <View style={styles.steerWheel}>
          <View
            style={[styles.steerSpoke, { transform: [{ rotate: `${degrees}deg` }] }]}
          >
            <View style={styles.steerMark} />
          </View>
        </View>
        <View style={styles.steerText}>
          <Text style={[styles.steerValue, !data && styles.valueEmpty]}>
            {data ? formatSteer(data.steer) : EMPTY}
          </Text>
          <Text style={styles.steerLabel}>STEER</Text>
        </View>
      </View>
    </View>
  );
}

/** Подпись состояния связи: на приборке это важнее, чем номер сессии. */
function linkLabel(link: TelemetryState['link']): { text: string; color: string } {
  if (link === 'live') return { text: '● ПК на связи', color: colors.ok };
  if (link === 'connecting') return { text: '○ подключение', color: colors.textMuted };
  return { text: '○ ПК молчит', color: colors.danger };
}

export function DashboardScreen({
  telemetry,
  onOpenConnection,
  onOpenDiagnostics,
  onOpenSettings,
}: {
  telemetry: TelemetryState;
  onOpenConnection: () => void;
  onOpenDiagnostics: () => void;
  onOpenSettings: () => void;
}) {
  const data = telemetry.sample;
  const link = linkLabel(telemetry.link);

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <StatusStrip electronics={telemetry.electronics} />
      <Cluster data={data} history={telemetry.history} />

      <View style={styles.middle}>
        <View style={styles.panelSlot}>
          <LapPanel lap={data?.lap ?? null} delta={data?.lap?.delta ?? null} gap={data?.gap ?? null} />
        </View>
        <View style={styles.panelSlot}>
          <TyresPanel data={data} />
        </View>
      </View>

      <FuelStrip fuel={data?.fuel} />

      <View style={styles.quickTiles}>
        <Pressable
          onPress={onOpenDiagnostics}
          accessibilityRole="button"
          accessibilityLabel="Диагностика"
          style={({ pressed }) => [styles.quickTile, pressed && styles.quickPressed]}
        >
          <View style={styles.quickTileTop}>
            <Ionicons name="pulse-outline" size={17} color={colors.accent} />
            <Text style={styles.quickTileTitle}>Диагностика</Text>
          </View>
          <View style={styles.quickTileNoteRow}>
            <View style={[styles.quickDot, { backgroundColor: link.color }]} />
            <Text style={styles.quickTileNote} numberOfLines={1}>
              {telemetry.link === 'live'
                ? telemetry.sample
                  ? 'Связь в норме'
                  : 'ПК на связи'
                : 'Проверить связь и журнал'}
            </Text>
          </View>
        </Pressable>

        <Pressable
          onPress={onOpenSettings}
          accessibilityRole="button"
          accessibilityLabel="Настройки"
          style={({ pressed }) => [styles.quickTile, pressed && styles.quickPressed]}
        >
          <View style={styles.quickTileTop}>
            <Ionicons name="settings-outline" size={17} color={colors.textDim} />
            <Text style={styles.quickTileTitle}>Настройки</Text>
          </View>
          <Text style={styles.quickTileNote} numberOfLines={1}>
            Подключение и отчёты
          </Text>
        </Pressable>
      </View>

      <View style={styles.footer}>
        <View style={styles.footerLeft}>
          <Text style={styles.footerText}>RACE 1</Text>
          <Text style={[styles.pitBadge, data?.pitLimiter ? styles.pitOn : styles.pitOff]}>
            PIT
          </Text>
        </View>
        {telemetry.link === 'live' ? null : (
          <Text style={styles.footerNote} numberOfLines={1}>
            {telemetry.url}
          </Text>
        )}
        <Pressable
          onPress={onOpenConnection}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Подключение к ПК"
          style={({ pressed }) => [styles.connectButton, pressed && styles.connectPressed]}
        >
          <Text style={[styles.footerLink, { color: link.color }]}>{link.text}</Text>
        </Pressable>
      </View>

      <Credit />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    paddingVertical: 12,
    paddingHorizontal: 12,
    gap: 4,
    flexGrow: 1,
  },
  cell: {
    gap: 1,
  },
  cellRight: {
    alignItems: 'flex-end',
  },
  label: {
    color: colors.textDim,
    fontSize: 10,
    letterSpacing: 1,
  },
  value: {
    color: colors.text,
    fontSize: 19,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  valueEmpty: {
    color: colors.textMuted,
  },
  valueSmall: {
    fontSize: 15,
  },
  valueBig: {
    fontSize: 22,
  },
  strip: {
    flexDirection: 'row',
    backgroundColor: colors.card,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 8,
  },
  stripCell: {
    flex: 1,
    alignItems: 'center',
    gap: 1,
  },
  stripValue: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  cluster: {
    backgroundColor: colors.card,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    alignItems: 'center',
    gap: 0,
  },
  /**
   * Тонкая янтарная линия по верхней кромке карточки. Абсолютная, поэтому
   * не двигает ни одну строку: раскладка уже подогнана под экран.
   */
  clusterAccent: {
    position: 'absolute',
    top: 0,
    left: 16,
    right: 16,
    height: 3,
    backgroundColor: colors.accent,
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
  },
  clusterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
    justifyContent: 'space-between',
  },
  clusterSide: {
    flex: 1,
    gap: 1,
  },
  clusterSideRight: {
    alignItems: 'flex-end',
  },
  clusterDivider: {
    height: 1,
    alignSelf: 'stretch',
    backgroundColor: colors.border,
    marginVertical: 8,
  },
  shiftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'stretch',
    marginBottom: 8,
  },
  shiftLabel: {
    color: colors.textDim,
    fontSize: 9,
    letterSpacing: 1,
  },
  leds: {
    flex: 1,
    flexDirection: 'row',
    gap: 3,
  },
  led: {
    flex: 1,
    height: 8,
    borderRadius: 2,
  },
  rpm: {
    color: colors.text,
    fontSize: 32,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  gear: {
    color: colors.accent,
    fontSize: 96,
    fontWeight: '800',
    lineHeight: 104,
    fontStyle: 'italic',
    textShadowColor: 'rgba(255, 176, 32, 0.35)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 14,
  },
  speed: {
    color: colors.text,
    fontSize: 36,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  middle: {
    flexDirection: 'row',
    gap: 8,
  },
  panel: {
    flex: 1,
    backgroundColor: colors.card,
    borderRadius: 12,
    padding: 11,
    gap: 6,
  },
  panelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  panelSlot: {
    flexBasis: '50%',
    flexGrow: 0,
    flexShrink: 1,
    minWidth: 0,
  },
  quickTiles: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  quickTile: {
    flex: 1,
    backgroundColor: colors.card,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 9,
    paddingHorizontal: 11,
    gap: 4,
  },
  quickPressed: {
    opacity: 0.65,
  },
  quickTileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  quickTileTitle: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
  },
  quickTileNoteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  quickDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  quickTileNote: {
    color: colors.textDim,
    fontSize: 11,
    lineHeight: 15,
    flexShrink: 1,
  },
  fuel: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    gap: 10,
  },
  fuelItem: {
    flex: 1,
  },
  fuelCenter: {
    alignItems: 'center',
  },
  driveRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'stretch',
    alignSelf: 'stretch',
  },
  traceBox: {
    flex: 1,
    height: 72,
    backgroundColor: '#0F0F12',
    borderRadius: 6,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  traceGrid: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'space-evenly',
  },
  traceGridLine: {
    height: 1,
    backgroundColor: '#1B1B20',
  },
  traceCurve: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 2,
    backgroundColor: '#33333B',
  },
  traceColumns: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  traceColumn: {
    flex: 1,
    justifyContent: 'space-between',
  },
  traceTop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  traceBottom: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  traceBrakeBar: {
    width: '100%',
    backgroundColor: colors.danger,
    opacity: 0.85,
  },
  traceGasBar: {
    width: '100%',
    backgroundColor: colors.ok,
    opacity: 0.85,
  },
  traceThrottle: {
    bottom: 34,
  },
  traceBrake: {
    bottom: 12,
  },
  meters: {
    flexDirection: 'row',
    gap: 6,
  },
  meter: {
    width: 26,
    alignItems: 'center',
    gap: 2,
  },
  meterLabel: {
    color: colors.textDim,
    fontSize: 7,
    letterSpacing: 0.3,
  },
  meterTrack: {
    width: 8,
    flex: 1,
    backgroundColor: '#1E1E24',
    borderRadius: 3,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  meterFill: {
    width: '100%',
    borderRadius: 3,
  },
  meterValue: {
    color: colors.text,
    fontSize: 9,
    fontVariant: ['tabular-nums'],
  },
  steerBox: {
    width: 64,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  steerText: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  steerWheel: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 3,
    borderColor: '#4A4A54',
    alignItems: 'center',
  },
  steerSpoke: {
    flex: 1,
    alignSelf: 'stretch',
    alignItems: 'center',
    paddingTop: 1,
  },
  steerMark: {
    width: 3,
    height: 12,
    backgroundColor: colors.accent,
    marginTop: 1,
  },
  steerValue: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  steerLabel: {
    color: colors.textDim,
    fontSize: 8,
    letterSpacing: 0.3,
  },
  divider: {
    width: 1,
    height: 30,
    backgroundColor: colors.border,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  footerText: {
    color: colors.accent,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 2,
    borderWidth: 1,
    borderColor: 'rgba(255, 176, 32, 0.45)',
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  footerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  /** Ограничитель пит-лейна: тусклый, пока выключен, и залитый, когда включён. */
  pitBadge: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 2,
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  pitOn: {
    color: colors.bg,
    backgroundColor: colors.accent,
  },
  pitOff: {
    color: colors.textDim,
    borderWidth: 1,
    borderColor: colors.border,
  },
  footerLink: {
    fontSize: 11,
    letterSpacing: 0.5,
  },
  connectButton: {
    paddingVertical: 4,
    paddingLeft: 8,
    borderRadius: 6,
  },
  connectPressed: {
    opacity: 0.55,
  },
  footerNote: {
    flex: 1,
    color: colors.textMuted,
    fontSize: 11,
    textAlign: 'right',
  },
});
