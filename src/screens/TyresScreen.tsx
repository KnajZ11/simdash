import { StyleSheet, Text, View } from 'react-native';

import { Screen } from '../components/Screen';
import { TyresPanel } from '../components/TyresPanel';
import { colors } from '../theme';
import { WHEEL_ZONES, brakeState } from '../telemetry';
import type { TelemetryState } from '../useTelemetry';

/** Цвет диска по прогреву: холодный синий, рабочий зелёный, перегретый красный. */
function brakeColor(state: ReturnType<typeof brakeState>): string {
  if (state === 'cold') return '#5AA9FF';
  if (state === 'hot') return colors.danger;
  if (state === 'ok') return colors.ok;
  return colors.textMuted;
}

/**
 * Экран шин: тот же виджет, что на приборке, но крупный — видно с дивана.
 * Значения берутся из игры; пока связи нет, шины пустые и цифры прочерком.
 */
export function TyresScreen({ telemetry }: { telemetry: TelemetryState }) {
  const live = telemetry.link === 'live';
  const brakeTemp = telemetry.sample?.brakeTemp ?? [];

  return (
    <Screen
      title="Шины"
      subtitle={
        live
          ? 'Давление в PSI, температура корпуса и тормозные диски в °C.'
          : 'ПК молчит: цифры появятся, когда заработают сервер и игра.'
      }
    >
      <TyresPanel data={telemetry.sample} large />

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Развал, °</Text>

        <View style={styles.rows}>
          {WHEEL_ZONES.map((zone, index) => {
            const value = telemetry.sample?.camber?.[index];
            const text = value === undefined || value === null ? '—' : value.toFixed(1);

            return (
              <View key={zone} style={styles.row}>
                <Text style={styles.zone}>{zone}</Text>
                <Text style={styles.value}>{text}</Text>
              </View>
            );
          })}
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Тормоза, °C</Text>

        <View style={styles.rows}>
          {WHEEL_ZONES.map((zone, index) => {
            const value = brakeTemp[index];
            const state = brakeState(value);
            const text =
              state === null || value === undefined ? '—' : String(Math.round(value));

            return (
              <View key={zone} style={styles.row}>
                <Text style={styles.zone}>{zone}</Text>
                <Text style={[styles.value, { color: brakeColor(state) }]}>{text}</Text>
              </View>
            );
          })}
        </View>

        <Text style={styles.hint}>
          Цифра — температура диска из игры. На стоящей машине диск остывает до
          минимума, который пишет игра, поэтому низкие числа здесь нормальны.
        </Text>
      </View>

      <View style={styles.note}>
        <Text style={styles.noteTitle}>Пустая шина — это «нет данных»</Text>
        <Text style={styles.noteText}>
          Ноль здесь не показывается никогда. Если шина пустая, сервер на ПК не
          запущен, игра стоит в гараже или телефон не в той же сети.
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: 12,
    padding: 16,
    gap: 10,
  },
  cardTitle: {
    color: colors.textDim,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  rows: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 8,
  },
  row: {
    width: '50%',
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingRight: 8,
  },
  zone: {
    color: colors.textDim,
    fontSize: 14,
  },
  value: {
    fontSize: 18,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  hint: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 17,
  },
  note: {
    backgroundColor: colors.card,
    borderRadius: 12,
    padding: 16,
    gap: 6,
  },
  noteTitle: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '700',
  },
  noteText: {
    color: colors.textDim,
    fontSize: 13,
    lineHeight: 19,
  },
});
