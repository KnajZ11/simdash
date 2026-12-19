import { StyleSheet, Text, View } from 'react-native';

import { Screen } from '../components/Screen';
import { colors } from '../theme';
import { formatFuel, type Pit, type Sample } from '../telemetry';
import type { TelemetryState } from '../useTelemetry';

/** Прочерк для всего, что игра не отдала. */
const NO_VALUE = '—';

function formatLiters(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) {
    return NO_VALUE;
  }

  return `${formatFuel(value).replace('.', ',')} л`;
}

/**
 * Круги: только целое вниз — «1,6 круга» топливо не льёт. Ноль остаётся нулём:
 * «хватит на 0 кр.» и «обязательных питов 0» — это факт, а не пустое поле.
 */
function formatLaps(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value) || value < 0) {
    return NO_VALUE;
  }

  return `${Math.floor(value)} кр.`;
}

/** Флаг игры: да / нет / прочерк. */
function formatFlag(value: boolean | null | undefined): string {
  if (value === null || value === undefined) return NO_VALUE;
  return value ? 'да' : 'нет';
}

/** Счётчик без единицы: обязательные питы считаются штуками, а не кругами. */
function formatCount(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value) || value < 0) {
    return NO_VALUE;
  }

  return String(Math.floor(value));
}

/**
 * Давление как в штатном меню ACC: «25,3 psi». Ноль и отрицательное — это
 * незаполненная физика (гараж), а не спущенное колесо, поэтому прочерк.
 */
function formatPressure(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) {
    return NO_VALUE;
  }

  return `${value.toFixed(1).replace('.', ',')} psi`;
}

/** Игра отдаёт шину по-английски; незнакомую строку показываем как есть. */
function formatCompound(value: string | null | undefined): string {
  if (!value) return NO_VALUE;

  const known: Record<string, string> = {
    dry: 'сухо',
    wet: 'дождь',
    intermediate: 'промежуточная',
  };

  return known[value.toLowerCase()] ?? value;
}

/**
 * Сколько кругов проедет на том, что в баке. Считается из двух полей игры:
 * остаток топлива и расход на круг. Если любого нет — прочерк, а не догадка.
 */
function lapsOnBoard(pit: Pit | null, sample: Sample | null): number | null {
  if (pit?.lapsWithFuel && pit.lapsWithFuel > 0) return pit.lapsWithFuel;
  if (!pit?.fuelPerLap || !sample || pit.fuelPerLap <= 0) return null;

  return sample.fuel / pit.fuelPerLap;
}

/**
 * Пит-стоп: состояние, а не план. Окно пита, обязательные питы, флаги и шину
 * игра пишет в общую память, а план из меню MFD (сколько долить, давления,
 * колодки) — нет: записать его оттуда тоже нельзя. Поэтому экран только
 * показывает, ничего не меняет и не выдумывает.
 *
 * Раскладка повторяет меню ACC: строки «подпись — поле значения», шапка,
 * полоса внизу. Стрелок нет: они означали бы, что значение можно менять.
 */
export function PitScreen({ telemetry }: { telemetry: TelemetryState }) {
  const pit = telemetry.pit;
  const sample = telemetry.sample;
  const laps = lapsOnBoard(pit, sample);

  const window =
    pit?.pitWindowStart && pit?.pitWindowEnd
      ? `${pit.pitWindowStart}–${pit.pitWindowEnd}`
      : NO_VALUE;

  const limiter =
    sample === null
      ? null
      : {
          on: sample.pitLimiter,
          text: sample.pitLimiter
            ? 'ОГРАНИЧИТЕЛЬ СКОРОСТИ · ВКЛЮЧЁН'
            : 'ОГРАНИЧИТЕЛЬ СКОРОСТИ · ВЫКЛЮЧЕН',
        };

  return (
    <Screen
      title="Пит"
      subtitle="Что игра уже знает о пит-стопе. Настройки плана задаются в машине, не здесь."
    >
      <View style={styles.panel}>
        <View style={styles.head}>
          <Text style={styles.headText}>ПИТ-СТОП</Text>
        </View>

        <Field name="Обязательных питов" value={formatCount(pit?.mandatoryLeft)} />
        <Field name="Окно пита" value={window} last />

        <Field name="Топливо в баке" value={formatLiters(sample?.fuel)} />
        <Field name="Расход на круг" value={formatLiters(pit?.fuelPerLap)} />
        <Field name="Хватит на" value={formatLaps(laps)} last />

        <Field name="Шина" value={formatCompound(pit?.compound)} />

        <Text style={styles.caption}>Давление · сейчас</Text>
        <Field name="лев. перед." value={formatPressure(sample?.pressure[0])} />
        <Field name="прав. перед." value={formatPressure(sample?.pressure[1])} />
        <Field name="лев. зад." value={formatPressure(sample?.pressure[2])} />
        <Field name="прав. зад." value={formatPressure(sample?.pressure[3])} last />

        <Field name="В пит-лейне" value={formatFlag(pit?.inPitLane)} />
        <Field name="В боксе" value={formatFlag(pit?.inPit)} last />

        <View style={[styles.status, limiter?.on === true && styles.statusOn]}>
          <Text style={[styles.statusText, limiter?.on === true && styles.statusTextOn]}>
            {limiter?.text ?? 'ОГРАНИЧИТЕЛЬ СКОРОСТИ · —'}
          </Text>
        </View>
      </View>

      {telemetry.pit === null ? (
        <View style={styles.note}>
          <Text style={styles.noteTitle}>Данных нет</Text>
          <Text style={styles.noteText}>
            {telemetry.link !== 'live'
              ? 'Нет связи с ПК. Пит-стоп берётся из памяти игры, без неё показывать нечего.'
              : telemetry.gameId === null
                ? 'Игра не запущена: сервер не нашёл её страниц памяти. Запусти игру и зайди в сессию.'
                : 'Страницы игры ещё не заполнились: окно пита и шина появятся, когда загрузится сессия.'}
          </Text>
        </View>
      ) : null}

      <View style={styles.note}>
        <Text style={styles.noteTitle}>Чего здесь нет</Text>
        <Text style={styles.noteText}>
          План пит-стопа — сколько долить топлива, давления в шинах, колодки —
          в общую память не пишется. Эти числа есть только в меню машины, и
          записать их оттуда нельзя: память игры открыта на чтение. Экран
          показывает то, что игра и так пишет сама.
        </Text>
      </View>
    </Screen>
  );
}

function Field({ name, value, last }: { name: string; value: string; last?: boolean }) {
  const empty = value === NO_VALUE;

  return (
    <View style={[styles.row, last && styles.rowLast]}>
      <Text style={styles.name} numberOfLines={1}>
        {name}
      </Text>
      <View style={styles.plate}>
        <Text style={empty ? styles.valueEmpty : styles.value} numberOfLines={1}>
          {value}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    backgroundColor: colors.card,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  head: {
    alignItems: 'center',
    paddingVertical: 10,
    backgroundColor: colors.bg,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headText: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 2,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingLeft: 12,
    paddingRight: 8,
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.04)',
  },
  caption: {
    color: colors.textDim,
    fontSize: 10,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    paddingTop: 10,
    paddingBottom: 2,
    paddingHorizontal: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  rowLast: {
    borderBottomColor: colors.border,
  },
  name: {
    flexShrink: 1,
    color: colors.textDim,
    fontSize: 13,
  },
  plate: {
    width: 124,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 4,
  },
  value: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  valueEmpty: {
    color: colors.textMuted,
    fontSize: 14,
    fontWeight: '700',
  },
  status: {
    alignItems: 'center',
    paddingVertical: 11,
    backgroundColor: colors.bg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  statusOn: {
    backgroundColor: 'rgba(255, 176, 32, 0.16)',
    borderTopColor: colors.accent,
  },
  statusText: {
    color: colors.textDim,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
  },
  statusTextOn: {
    color: colors.accent,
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
