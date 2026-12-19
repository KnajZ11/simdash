import { StyleSheet, Text, View } from 'react-native';

import { Screen } from '../components/Screen';
import { TyresPanel } from '../components/TyresPanel';
import { colors } from '../theme';
import { WHEEL_ZONES } from '../telemetry';
import type { TelemetryState } from '../useTelemetry';

/**
 * Экран шин: крупный виджет по референсу HUD ACC и развал под ним.
 * Значения берутся из игры; пока связи нет, шины пустые и цифры прочерком.
 */
export function TyresScreen({ telemetry }: { telemetry: TelemetryState }) {
  const live = telemetry.link === 'live';

  return (
    <Screen
      title="Шины"
      subtitle={
        live
          ? 'Температура шин, износ, давление psi и тормозные диски.'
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
