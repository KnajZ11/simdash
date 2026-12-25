import { StyleSheet, Text, View } from 'react-native';

import { CarDamage } from '../components/CarDamage';
import { Screen } from '../components/Screen';
import { colors } from '../theme';
import {
  DAMAGE_ZONES,
  WHEEL_ZONES,
  damageState,
  formatDamage,
  formatWear,
  tyreState,
  type Sample,
} from '../telemetry';
import type { TelemetryState } from '../useTelemetry';

const STATE_COLOR = {
  clean: colors.text,
  light: colors.accent,
  heavy: colors.danger,
} as const;

const LEGEND = [
  { state: 'clean' as const, label: 'целая' },
  { state: 'light' as const, label: 'помята' },
  { state: 'heavy' as const, label: 'разбита' },
];

/**
 * Повреждения машины: силуэт сверху с зонами, как в штатном виджете ACC,
 * и рядом точные проценты. Силуэт нужен, чтобы место удара находилось
 * боковым зрением, цифры — чтобы сравнивать до и после.
 */
export function DamageScreen({ telemetry }: { telemetry: TelemetryState }) {
  const data: Sample | null = telemetry.sample;
  const damage = data?.damage ?? [];
  const suspension = data?.suspension ?? null;
  const tyres = data?.tyres ?? [];
  const wear = data?.wear ?? [];
  const known =
    damage.some((value) => damageState(value) !== null) ||
    (suspension?.some((value) => damageState(value) !== null) ?? false);

  return (
    <Screen
      title="Повреждения"
      subtitle="Кузов и подвеска. Значения — из машины, не оценка: 0 % — целая деталь."
    >
      <View style={styles.card}>
        <CarDamage damage={damage} suspension={suspension} />

        <View style={styles.legend}>
          {LEGEND.map((item) => (
            <View key={item.state} style={styles.legendItem}>
              <View
                style={[styles.legendDot, { backgroundColor: STATE_COLOR[item.state] }]}
              />
              <Text style={styles.legendText}>{item.label}</Text>
            </View>
          ))}
        </View>

        <View style={styles.divider} />

        <View style={styles.rows}>
          {DAMAGE_ZONES.map((zone, index) => {
            const state = damageState(damage[index]);
            const color = state ? STATE_COLOR[state] : colors.textMuted;

            return (
              <View key={zone} style={styles.row}>
                <Text style={styles.zone}>{zone}</Text>
                <Text style={[styles.value, { color }]}>
                  {formatDamage(damage[index]) ?? '—'}
                </Text>
              </View>
            );
          })}
        </View>

        <View style={styles.divider} />

        <Text style={styles.section}>Подвеска</Text>

        <View style={styles.rows}>
          {WHEEL_ZONES.map((zone, index) => {
            const state = damageState(suspension?.[index]);
            const color = state ? STATE_COLOR[state] : colors.textMuted;

            return (
              <View key={zone} style={styles.row}>
                <Text style={styles.zone}>{zone}</Text>
                <Text style={[styles.value, { color }]}>
                  {formatDamage(suspension?.[index]) ?? '—'}
                </Text>
              </View>
            );
          })}
        </View>

        {suspension === null ? (
          <Text style={styles.hint}>
            Подвеску в память пишет только ACC. У AC, AC Evo, AC Rally и AMS2
            этого поля нет или оно не проверено — поэтому здесь прочерк, а не нули.
          </Text>
        ) : null}

        <View style={styles.divider} />

        <Text style={styles.section}>Шины: износ и температура</Text>

        <View style={styles.rows}>
          {WHEEL_ZONES.map((zone, index) => {
            const temperature = tyres[index];
            const state = tyreState(temperature);
            const color =
              state === 'cold'
                ? '#5AA9FF'
                : state === 'hot'
                  ? colors.danger
                  : state === 'ok'
                    ? colors.ok
                    : colors.textMuted;
            const temperatureText =
              state === null ? '—' : `${Math.round(temperature)} °C`;

            return (
              <View key={zone} style={styles.tyreRow}>
                <Text style={styles.zone}>{zone}</Text>
                <Text style={[styles.tyreValue, { color }]}>
                  {formatWear(wear[index]) ?? '—'} · {temperatureText}
                </Text>
              </View>
            );
          })}
        </View>
      </View>

      {known ? null : (
        <View style={styles.note}>
          <Text style={styles.noteTitle}>Пока нечего показать</Text>
          <Text style={styles.noteText}>
            {telemetry.gameId === null
              ? 'Игра не запущена: сервер не нашёл её страниц памяти. Запусти игру и зайди в сессию.'
              : telemetry.link === 'live'
                ? 'Машина в гараже: игра пишет нули в физику, поэтому зоны держат прочерк. Выедь на трассу — появятся значения.'
                : 'Нет связи с ПК: повреждения приходят из телеметрии, без неё показывать нечего.'}
          </Text>
        </View>
      )}

      <View style={styles.note}>
        <Text style={styles.noteTitle}>Что означают зоны</Text>
        <Text style={styles.noteText}>
          Схема как в штатном виджете AC: бамперы, пороги, колёса, рычаги и мотор.
          Пока деталь целая, она белая; помятая желтеет, разбитая краснеет.
          Кузов — четыре зоны: перед (нос), зад (корма), лево и право (пороги).
          Пятого числа в памяти нет: игра пишет туда максимум из первых четырёх,
          поэтому «Центра» в списке нет. Колёса и мотор белые всегда — отдельных
          полей их повреждения игра не пишет. Подвеска — четыре числа
          по колёсам (перед лев., перед прав., зад лев., зад прав.), по ним
          красятся рычаги. Подвеску в память пишет только ACC: у AC, AC Evo,
          AC Rally и AMS2 этого поля нет или оно не проверено — там прочерк.
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: 12,
    padding: 14,
    gap: 12,
  },
  legend: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 18,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    color: colors.textDim,
    fontSize: 12,
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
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
    paddingRight: 6,
  },
  tyreRow: {
    width: '50%',
    gap: 2,
    paddingRight: 6,
  },
  tyreValue: {
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  hint: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 17,
  },
  zone: {
    color: colors.textDim,
    fontSize: 13,
  },
  section: {
    color: colors.textDim,
    fontSize: 10,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
  },
  value: {
    fontSize: 15,
    fontWeight: '700',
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
