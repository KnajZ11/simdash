import { StyleSheet, Text, View } from 'react-native';

import { Screen } from '../components/Screen';
import { colors } from '../theme';
import { formatGapToLeader, formatLapTime, type Rival } from '../telemetry';
import type { TelemetryState } from '../useTelemetry';

/**
 * Экран соперников. Имена и позиции приходят из Broadcasting API ACC —
 * второго протокола, не shared memory. Отставание от лидера считается по
 * лучшим кругам, как в сетке квалификации.
 */
export function RivalsScreen({ telemetry }: { telemetry: TelemetryState }) {
  const rivals = telemetry.rivals ?? [];

  return (
    <Screen
      title="Соперники"
      subtitle={
        rivals.length
          ? 'Позиции и лучшие круги из Broadcasting API ACC.'
          : 'Позиций нет: у AC и AC Evo этого протокола нет, а у ACC он включается в конфиге игры.'
      }
    >
      <View style={styles.table}>
        <View style={styles.header}>
          <Text style={[styles.headerCell, styles.pos]}>ПОЗ</Text>
          <Text style={[styles.headerCell, styles.name]}>ПИЛОТ</Text>
          <Text style={[styles.headerCell, styles.laps]}>КРУГИ</Text>
          <Text style={[styles.headerCell, styles.lap]}>ВРЕМЯ</Text>
          <Text style={[styles.headerCell, styles.gap]}>ОТСТАВАНИЕ</Text>
        </View>

        {rivals.length === 0 ? (
          <PlaceholderRow />
        ) : (
          rivals.map((rival) => <RivalRow key={rival.id} rival={rival} />)
        )}
      </View>

      <View style={styles.note}>
        <Text style={styles.noteTitle}>Что в столбцах</Text>
        <Text style={styles.noteText}>
          КРУГИ — сколько кругов проехал пилот. ВРЕМЯ — его последний круг.
          ОТСТАВАНИЕ — насколько его последний круг медленнее лидера. Лучший
          круг сессии и живой отрыв до лидера Broadcasting не отдаёт, поэтому
          показываем то, что есть. Своя машина в списке есть: ищи себя по номеру.
        </Text>
      </View>
    </Screen>
  );
}

function PlaceholderRow() {
  return (
    <View style={styles.row}>
      <Text style={[styles.cell, styles.pos, styles.empty]}>—</Text>
      <Text style={[styles.cell, styles.name, styles.empty]}>—</Text>
      <Text style={[styles.cell, styles.laps, styles.empty]}>—</Text>
      <Text style={[styles.cell, styles.lap, styles.empty]}>—</Text>
      <Text style={[styles.cell, styles.gap, styles.empty]}>—</Text>
    </View>
  );
}

function RivalRow({ rival }: { rival: Rival }) {
  const time = formatLapTime(rival.lastLap);
  const gap = formatGapToLeader(rival.gapToLeader);

  return (
    <View style={styles.row}>
      <Text style={[styles.cell, styles.pos, styles.posValue]}>
        {rival.position || '—'}
      </Text>

      <View style={styles.name}>
        <Text style={styles.cell} numberOfLines={1} ellipsizeMode="tail">
          <Text style={styles.number}>#{rival.number}</Text> {rival.name}
          {rival.inPit ? <Text style={styles.pit}> PIT</Text> : null}
        </Text>
      </View>

      <Text style={[styles.cell, styles.laps]}>{rival.laps}</Text>
      <Text style={[styles.cell, styles.lap]}>{time ?? '—'}</Text>
      <Text style={[styles.cell, styles.gap]}>{gap ?? '—'}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  table: {
    backgroundColor: colors.card,
    borderRadius: 12,
    padding: 14,
    gap: 10,
  },
  header: {
    flexDirection: 'row',
    columnGap: 6,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerCell: {
    color: colors.textMuted,
    fontSize: 10,
    letterSpacing: 0.4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    columnGap: 6,
    paddingVertical: 3,
  },
  cell: {
    fontSize: 15,
    color: colors.textDim,
    fontVariant: ['tabular-nums'],
  },
  pos: {
    width: 30,
  },
  /* Имя — единственная гибкая колонка: остальные фиксированные и узкие. */
  name: {
    flex: 1,
  },
  laps: {
    width: 38,
    textAlign: 'right',
  },
  lap: {
    width: 74,
    textAlign: 'right',
  },
  gap: {
    width: 64,
    textAlign: 'right',
  },
  posValue: {
    color: colors.textMuted,
    fontWeight: '700',
  },
  number: {
    color: colors.textMuted,
    fontWeight: '700',
  },
  pit: {
    color: colors.accent,
    fontWeight: '700',
    fontSize: 12,
  },
  empty: {
    color: colors.textMuted,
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
