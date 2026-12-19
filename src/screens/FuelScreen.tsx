import { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

import { Screen } from '../components/Screen';
import { planFuel, type FuelPlan } from '../fuel';
import { colors } from '../theme';
import { parseMinutes } from '../time';

type Mode = 'time' | 'laps';

/** Пустая строка — это «не введено», а не ноль. */
function toNumber(raw: string): number | null {
  const normalized = raw.replace(',', '.').trim();
  if (normalized === '') return null;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

/**
 * Расход по кругам из одной строки. Разделитель — пробел или точка с запятой;
 * десятичный разделитель — запятая или точка.
 * «2,80 2,82 2,79» и «2.8; 2.82; 2.79» дают одно и то же.
 */
function parseSamples(raw: string): number[] {
  return raw
    .split(/[\s;]+/)
    .map((token) => token.replace(',', '.'))
    .map((token) => Number(token))
    .filter((value) => Number.isFinite(value) && value > 0);
}

function formatLiters(value: number): string {
  return value.toFixed(1).replace('.', ',');
}

/** Что показать, когда считать нечего. Текст на каждый случай свой. */
const EMPTY_REASON: Record<
  Extract<FuelPlan, { ok: false }>['reason'],
  string
> = {
  'no-samples': 'Введи расход хотя бы за один круг.',
  'no-tank': 'Введи объём бака.',
  'no-distance': 'Введи, сколько кругов осталось.',
  'no-lap-time': 'Введи, сколько минут осталось и время круга — например 1:45.3.',
  'no-time-left': 'Осталось 0 минут — считать нечего. Проверь поле.',
};

/** Цвет индикатора: зелёный — хватает, янтарный — на грани, красный — не хватает. */
const STATUS_COLOR = {
  ok: colors.ok,
  tight: colors.accent,
  short: colors.danger,
} as const;

/** Одна строка словами: запас или нехватка. */
function statusLine(plan: Extract<FuelPlan, { ok: true }>): string {
  const liters = formatLiters(Math.abs(plan.surplus));

  if (plan.status === 'ok') return `Запас ${liters} л сверх расчёта.`;
  if (plan.status === 'tight') {
    return `Не хватает ${liters} л — меньше круга. Отыгрывается экономией и темпом.`;
  }
  return `Не хватает ${liters} л — больше круга. Темпом это не вытянуть, нужен пит.`;
}

export function FuelScreen() {
  const [mode, setMode] = useState<Mode>('time');
  const [fuelNow, setFuelNow] = useState('');
  const [tank, setTank] = useState('60');
  const [lapsLeft, setLapsLeft] = useState('');
  const [minutesLeft, setMinutesLeft] = useState('');
  const [lapTime, setLapTime] = useState('');
  const [samples, setSamples] = useState('');

  const plan = useMemo(() => {
    const left = toNumber(minutesLeft);
    const lapMinutes = parseMinutes(lapTime);

    return planFuel({
      fuelPerLapSamples: parseSamples(samples),
      fuelNow: toNumber(fuelNow),
      tankCapacity: toNumber(tank),
      lapsTotal: mode === 'laps' ? toNumber(lapsLeft) : null,
      lapsDone: mode === 'laps' ? 0 : null,
      sessionSeconds:
        mode === 'time' && left !== null ? Math.max(0, left) * 60 : null,
      lapTimeSeconds:
        mode === 'time' && lapMinutes !== null ? lapMinutes * 60 : null,
    });
  }, [mode, fuelNow, tank, lapsLeft, minutesLeft, lapTime, samples]);

  const tankValue = toNumber(tank) ?? 0;

  return (
    <Screen
      title="Топливо"
      subtitle="Считает по введённым цифрам. Телеметрии из игры пока нет."
    >
      <View style={styles.card}>
        <Text style={styles.label}>Расход по кругам, л</Text>
        <TextInput
          style={styles.input}
          value={samples}
          onChangeText={setSamples}
          placeholder="2,80 2,82 2,79"
          placeholderTextColor={colors.textMuted}
          keyboardType="decimal-pad"
          inputMode="decimal"
        />
        <Text style={styles.hint}>
          Минимум три круга — берётся медиана, выбросы отбрасываются. Можно
          ввести одно число.
        </Text>
      </View>

      <View style={styles.row}>
        <View style={[styles.card, styles.rowCard]}>
          <Text style={styles.label}>В баке, л</Text>
          <TextInput
            style={styles.input}
            value={fuelNow}
            onChangeText={setFuelNow}
            placeholder="0"
            placeholderTextColor={colors.textMuted}
            keyboardType="decimal-pad"
            inputMode="decimal"
          />
        </View>
        <View style={[styles.card, styles.rowCard]}>
          <Text style={styles.label}>Бак, л</Text>
          <TextInput
            style={styles.input}
            value={tank}
            onChangeText={setTank}
            placeholder="60"
            placeholderTextColor={colors.textMuted}
            keyboardType="decimal-pad"
            inputMode="decimal"
          />
        </View>
      </View>

      <View style={styles.switch}>
        <TouchableOpacity
          style={[styles.switchItem, mode === 'time' && styles.switchItemOn]}
          onPress={() => setMode('time')}
        >
          <Text style={mode === 'time' ? styles.switchTextOn : styles.switchText}>
            По времени
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.switchItem, mode === 'laps' && styles.switchItemOn]}
          onPress={() => setMode('laps')}
        >
          <Text style={mode === 'laps' ? styles.switchTextOn : styles.switchText}>
            По кругам
          </Text>
        </TouchableOpacity>
      </View>

      {mode === 'time' ? (
        <>
          <View style={styles.row}>
            <View style={[styles.card, styles.rowCard]}>
              <Text style={styles.label}>Осталось, мин</Text>
              <TextInput
                style={styles.input}
                value={minutesLeft}
                onChangeText={setMinutesLeft}
                placeholder="20"
                placeholderTextColor={colors.textMuted}
                keyboardType="number-pad"
                inputMode="numeric"
              />
            </View>
            <View style={[styles.card, styles.rowCard]}>
              <Text style={styles.label}>Время круга</Text>
              <TextInput
                style={styles.input}
                value={lapTime}
                onChangeText={setLapTime}
                placeholder="1:45.3"
                placeholderTextColor={colors.textMuted}
                autoCorrect={false}
              />
            </View>
          </View>

          <Text style={styles.hint}>
            Остаток берётся с HUD игры. Время круга — как в игре: 1:45.3, просто
            минуты тоже работают — 1,75 это то же, что 1:45.
          </Text>
        </>
      ) : (
        <View style={styles.card}>
          <Text style={styles.label}>Осталось кругов</Text>
          <TextInput
            style={styles.input}
            value={lapsLeft}
            onChangeText={setLapsLeft}
            placeholder="20"
            placeholderTextColor={colors.textMuted}
            keyboardType="number-pad"
            inputMode="numeric"
          />
          <Text style={styles.hint}>
            Сколько кругов ещё ехать, а не сколько проехано. Один круг сверху
            расчёт добавляет сам.
          </Text>
        </View>
      )}

      {plan.ok ? (
        <View style={styles.result}>
          <View
            style={[
              styles.statusBar,
              { backgroundColor: STATUS_COLOR[plan.status] },
            ]}
          />
          <Text style={styles.resultLabel}>
            {plan.fuelToAdd > 0 ? 'ДОЛИТЬ' : 'ХВАТАЕТ'}
          </Text>
          <View style={styles.resultValueRow}>
            <Text style={styles.resultValue}>
              {formatLiters(plan.fuelToAdd)}
            </Text>
            <Text style={styles.resultUnit}>л</Text>
          </View>

          <Text
            style={[styles.statusText, { color: STATUS_COLOR[plan.status] }]}
          >
            {statusLine(plan)}
          </Text>

          {plan.warning === 'two-stops' ? (
            <Text style={styles.warning}>
              Бака не хватит до финиша: нужно {formatLiters(plan.fuelNeeded)} л,
              бак {formatLiters(tankValue)} л. Ехать в два пита.
            </Text>
          ) : null}

          <View style={styles.details}>
            <Detail
              name="За круг"
              value={`${formatLiters(plan.fuelPerLap)} л`}
              note={plan.confidence === 'rough' ? 'мало кругов' : null}
            />
            <Detail name="Кругов впереди" value={`${plan.lapsRemaining}`} />
            <Detail
              name="Нужно на финиш"
              value={`${formatLiters(plan.fuelNeeded)} л`}
            />
            <Detail
              name="Хватит на"
              value={`${plan.lapsOnBoard} кр.`}
              note="без дозаправки"
            />
          </View>
        </View>
      ) : (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>Пока нечего считать</Text>
          <Text style={styles.emptyText}>{EMPTY_REASON[plan.reason]}</Text>
        </View>
      )}
    </Screen>
  );
}

function Detail({
  name,
  value,
  note,
}: {
  name: string;
  value: string;
  note?: string | null;
}) {
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailName}>
        {name}
        {note ? <Text style={styles.detailNote}> · {note}</Text> : null}
      </Text>
      <Text style={styles.detailValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: 12,
    padding: 14,
    gap: 8,
  },
  row: {
    flexDirection: 'row',
    gap: 14,
  },
  rowCard: {
    flex: 1,
  },
  label: {
    color: colors.textDim,
    fontSize: 13,
  },
  input: {
    color: colors.text,
    fontSize: 26,
    fontWeight: '600',
    padding: 0,
  },
  hint: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 17,
  },
  switch: {
    flexDirection: 'row',
    backgroundColor: colors.card,
    borderRadius: 10,
    padding: 4,
    gap: 4,
  },
  switchItem: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 7,
    alignItems: 'center',
  },
  switchItemOn: {
    backgroundColor: colors.cardActive,
  },
  switchText: {
    color: colors.textMuted,
    fontSize: 14,
  },
  switchTextOn: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '600',
  },
  result: {
    backgroundColor: colors.card,
    borderRadius: 12,
    padding: 18,
    gap: 4,
    borderWidth: 1,
    borderColor: colors.border,
  },
  resultLabel: {
    color: colors.textMuted,
    fontSize: 12,
    letterSpacing: 2,
  },
  statusBar: {
    height: 3,
    borderRadius: 2,
    marginBottom: 10,
  },
  statusText: {
    fontSize: 13,
    lineHeight: 19,
    marginTop: 2,
  },
  resultValueRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
  },
  resultValue: {
    color: colors.accent,
    fontSize: 72,
    fontWeight: '800',
    lineHeight: 80,
  },
  resultUnit: {
    color: colors.accent,
    fontSize: 26,
    fontWeight: '700',
    paddingBottom: 14,
  },
  warning: {
    color: colors.danger,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 6,
  },
  details: {
    marginTop: 14,
    gap: 10,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
  },
  detailName: {
    color: colors.textDim,
    fontSize: 14,
  },
  detailNote: {
    color: colors.textMuted,
    fontSize: 12,
  },
  detailValue: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '600',
  },
  empty: {
    backgroundColor: colors.card,
    borderRadius: 12,
    padding: 18,
    gap: 6,
  },
  emptyTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '700',
  },
  emptyText: {
    color: colors.textDim,
    fontSize: 14,
    lineHeight: 20,
  },
});
