import { Ionicons } from '@expo/vector-icons';
import * as Network from 'expo-network';
import { useEffect, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Credit } from '../components/Credit';
import { appVersion } from '../appInfo';
import { useDiag } from '../diag/DiagProvider';
import { colors } from '../theme';
import {
  DIAG_SCREEN_TAIL,
  STATUS_LABEL,
  buildDiagnosis,
  buildReport,
  formatDiagTime,
  gameLabel,
  type DiagCheckStatus,
  type DiagInput,
  type DiagNetwork,
  type DiagSeverity,
} from '../diag/diagnostics';
import { shareReport } from '../diag/ReportShare';
import type { TelemetryState } from '../useTelemetry';

/** Палитра — из темы приложения: тёмный фон, карточки, янтарный акцент. */
const PALETTE = {
  bg: colors.bg,
  surface: colors.card,
  surfaceBorder: colors.border,
  divider: colors.border,
  accent: colors.accent,
  text: colors.text,
  muted: colors.textDim,
  dim: colors.textMuted,
  ok: colors.ok,
  warn: colors.accent,
  noData: colors.textDim,
  danger: colors.danger,
  dangerBg: 'rgba(255, 107, 90, 0.16)',
  warnBg: 'rgba(255, 176, 32, 0.16)',
  okBg: 'rgba(74, 222, 128, 0.14)',
} as const;

const SEVERITY_COLOR: Record<DiagSeverity, string> = {
  ok: PALETTE.ok,
  warn: PALETTE.warn,
  error: PALETTE.danger,
};

const CHECK_COLOR: Record<DiagCheckStatus, string> = {
  ok: PALETTE.ok,
  warn: PALETTE.warn,
  'no-data': PALETTE.noData,
  error: PALETTE.danger,
};

const LEVEL_COLOR = {
  info: PALETTE.muted,
  warn: PALETTE.warn,
  error: PALETTE.danger,
} as const;

const LEVEL_SHORT = {
  info: 'ИНФО',
  warn: 'ВНИМ',
  error: 'ОШИБ',
} as const;

const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

type ShareNote = { tone: 'ok' | 'error'; text: string } | null;

function statusPill(telemetry: TelemetryState): { label: string; color: string; bg: string } {
  if (telemetry.link === 'offline') {
    return { label: 'Нет связи', color: PALETTE.danger, bg: PALETTE.dangerBg };
  }
  if (telemetry.link === 'connecting') {
    return { label: 'Подключение', color: PALETTE.warn, bg: PALETTE.warnBg };
  }
  if (!telemetry.gameId) {
    return { label: 'Нет игры', color: PALETTE.warn, bg: PALETTE.warnBg };
  }
  if (!telemetry.sample) {
    return { label: 'Нет данных', color: PALETTE.warn, bg: PALETTE.warnBg };
  }
  return { label: 'В норме', color: PALETTE.ok, bg: PALETTE.okBg };
}

function connectionLine(telemetry: TelemetryState): string {
  if (telemetry.link === 'offline') return 'соединение закрыто';
  if (telemetry.link === 'connecting') return 'идёт подключение';
  if (!telemetry.sample) return 'связь есть, данных нет';
  return 'телеметрия идёт';
}

function connectionHeading(telemetry: TelemetryState): string {
  if (telemetry.link === 'offline') return 'Нет связи';
  if (telemetry.link === 'connecting') return 'Подключение…';
  if (!telemetry.gameId) return 'Нет игры';
  if (!telemetry.sample) return 'Нет данных из игры';
  return 'В норме';
}

export function DiagnosticsScreen({
  telemetry,
  onClose,
}: {
  telemetry: TelemetryState;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const diag = useDiag();
  const { entries, lastError, discovery, refreshedAt, clear, refresh, recordError } = diag;
  const [network, setNetwork] = useState<DiagNetwork | null>(null);
  const [sharing, setSharing] = useState(false);
  const [note, setNote] = useState<ShareNote>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [ip, state] = await Promise.all([
          Network.getIpAddressAsync(),
          Network.getNetworkStateAsync(),
        ]);
        if (!active) return;
        setNetwork({
          ip: ip?.trim() || null,
          connected: state.isConnected ?? null,
          type: state.type ?? null,
        });
      } catch {
        if (active) setNetwork({ ip: null, connected: null });
      }
    })();
    return () => {
      active = false;
    };
  }, [refreshedAt]);

  const input: DiagInput = {
    telemetry,
    lastError,
    discovery,
    entries,
    network,
    platform: Platform.OS,
    appVersion,
  };
  const diagnosis = buildDiagnosis(input);
  const summaryColor = SEVERITY_COLOR[diagnosis.severity];
  const pill = statusPill(telemetry);
  const tail = entries.slice(-DIAG_SCREEN_TAIL);

  const handleShare = async () => {
    if (sharing) return;
    setSharing(true);
    setNote(null);
    const report = buildReport(input, Date.now());
    const result = await shareReport(report);
    setSharing(false);
    if (result.ok) {
      setNote({
        tone: 'ok',
        text: result.path
          ? 'report-latest.txt сохранён и открыт в системном меню «Поделиться».'
          : 'Отчёт сформирован и открыт в системном меню «Поделиться».',
      });
    } else {
      const message = `Не удалось отправить отчёт: ${result.error ?? 'неизвестная ошибка'}`;
      setNote({ tone: 'error', text: message });
      recordError(message);
    }
  };

  const handleRefresh = () => {
    refresh();
    setNote({ tone: 'ok', text: 'Диагностика обновлена.' });
  };

  const handleClear = () => {
    clear();
    setNote({ tone: 'ok', text: 'Журнал, последняя ошибка и report-latest.txt очищены.' });
  };

  return (
    <View style={styles.root}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 28 },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.header}>
          <Pressable
            onPress={onClose}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Назад"
            style={({ pressed }) => [styles.backCircle, pressed && styles.pressed]}
          >
            <Ionicons name="arrow-back" size={24} color={PALETTE.accent} />
          </Pressable>

          <View style={styles.titleWrap}>
            <View style={styles.titleBar} />
            <Text style={styles.title} numberOfLines={1} adjustsFontSizeToFit>
              Диагностика
            </Text>
          </View>

          <View style={[styles.pill, { backgroundColor: pill.bg }]}>
            <View style={[styles.pillDot, { backgroundColor: pill.color }]} />
            <Text style={[styles.pillText, { color: pill.color }]}>{pill.label}</Text>
          </View>
        </View>

        <View style={styles.headerDivider} />

        <Pressable
          onPress={() => void handleShare()}
          disabled={sharing}
          accessibilityRole="button"
          accessibilityLabel="Отправить отчёт"
          style={({ pressed }) => [
            styles.primaryButton,
            sharing && styles.disabled,
            pressed && styles.primaryPressed,
          ]}
        >
          <Text style={styles.primaryText}>
            {sharing ? 'Готовлю отчёт…' : 'Отправить отчёт'}
          </Text>
        </Pressable>

        <View style={styles.buttonRow}>
          <Pressable
            onPress={handleRefresh}
            accessibilityRole="button"
            style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
          >
            <Text style={styles.secondaryText}>Обновить</Text>
          </Pressable>
          <Pressable
            onPress={handleClear}
            accessibilityRole="button"
            style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
          >
            <Text style={styles.secondaryText}>Очистить</Text>
          </Pressable>
        </View>

        {note ? (
          <Text style={[styles.note, note.tone === 'error' && styles.noteError]}>
            {note.text}
          </Text>
        ) : null}

        <View style={styles.statusCard}>
          <Text style={[styles.statusTitle, { color: summaryColor }]}>
            Связь: {connectionHeading(telemetry)}
          </Text>
          <Text style={styles.statusLine}>{connectionLine(telemetry)}</Text>
          <Text style={styles.statusLine}>Адрес: {telemetry.url}</Text>
          <Text style={styles.statusLine}>Игра: {gameLabel(telemetry.gameId)}</Text>
          <Text style={styles.statusLine}>Версия: {appVersion}</Text>
          <Text style={styles.statusLine}>
            Последняя ошибка: {lastError ? lastError.message : 'нет'}
          </Text>
        </View>

        <Text style={styles.about}>
          Журнал пишется сам: запуск, подключение, ошибки и сбои. Отчёт собирается из
          последнего сбоя, проверок и хвоста журнала. Отправка — через системное
          «Поделиться» (report-latest.txt). Очистка удаляет журнал, последнюю ошибку и
          файл отчёта; данные заездов не затрагиваются.
        </Text>

        <View style={styles.card}>
          <View style={styles.sectionHead}>
            <Text style={styles.sectionLabel}>ЧТО РАБОТАЕТ / ЧТО НЕТ</Text>
            <Text style={styles.count}>
              {diagnosis.counts.ok} ок · {diagnosis.counts['no-data']} нет данных ·{' '}
              {diagnosis.counts.error} ошибок
            </Text>
          </View>

          {diagnosis.checks.map((check) => {
            const color = CHECK_COLOR[check.status];
            return (
              <View key={check.id} style={styles.checkRow}>
                <View style={[styles.checkDot, { backgroundColor: color }]} />
                <View style={styles.checkBody}>
                  <View style={styles.checkHead}>
                    <Text style={styles.checkLabel}>{check.label}</Text>
                    <Text style={[styles.checkStatus, { color }]}>
                      {STATUS_LABEL[check.status]}
                    </Text>
                  </View>
                  <Text style={styles.checkDetail}>{check.detail}</Text>
                </View>
              </View>
            );
          })}
        </View>

        {tail.length === 0 ? (
          <View style={styles.emptyLogCard}>
            <Text style={styles.emptyLog}>(журнал пуст)</Text>
          </View>
        ) : (
          <View style={styles.logCard}>
            <View style={styles.sectionHead}>
              <Text style={styles.sectionLabel}>ХВОСТ ЖУРНАЛА</Text>
              <Text style={styles.count}>
                последние {tail.length} из {entries.length}
              </Text>
            </View>
            {tail.map((entry) => (
              <View key={entry.id} style={styles.logRow}>
                <Text style={styles.logTime}>{formatDiagTime(entry.at)}</Text>
                <Text style={[styles.logLevel, { color: LEVEL_COLOR[entry.level] }]}>
                  {LEVEL_SHORT[entry.level]}
                </Text>
                <Text style={styles.logMessage}>{entry.message}</Text>
              </View>
            ))}
          </View>
        )}

        <Credit />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: PALETTE.bg,
  },
  content: {
    paddingHorizontal: 16,
    gap: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  backCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: PALETTE.surface,
    borderWidth: 1,
    borderColor: PALETTE.surfaceBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleWrap: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  titleBar: {
    width: 4,
    height: 24,
    borderRadius: 2,
    backgroundColor: PALETTE.accent,
  },
  title: {
    flexShrink: 1,
    color: PALETTE.text,
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  pillDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  pillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  headerDivider: {
    height: 1,
    backgroundColor: PALETTE.divider,
    marginHorizontal: -16,
  },
  pressed: {
    opacity: 0.65,
  },
  primaryButton: {
    backgroundColor: PALETTE.accent,
    borderRadius: 16,
    paddingVertical: 17,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryPressed: {
    opacity: 0.8,
  },
  disabled: {
    opacity: 0.6,
  },
  primaryText: {
    color: PALETTE.bg,
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 12,
  },
  secondaryButton: {
    flex: 1,
    backgroundColor: PALETTE.surface,
    borderWidth: 1,
    borderColor: PALETTE.surfaceBorder,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: {
    color: PALETTE.text,
    fontSize: 17,
    fontWeight: '700',
  },
  note: {
    color: PALETTE.ok,
    fontSize: 13,
    lineHeight: 19,
  },
  noteError: {
    color: PALETTE.danger,
  },
  statusCard: {
    backgroundColor: PALETTE.surface,
    borderWidth: 1,
    borderColor: PALETTE.surfaceBorder,
    borderRadius: 16,
    padding: 18,
    gap: 4,
  },
  statusTitle: {
    fontSize: 22,
    fontWeight: '800',
    marginBottom: 6,
  },
  statusLine: {
    color: PALETTE.muted,
    fontSize: 16,
    lineHeight: 25,
  },
  about: {
    color: PALETTE.muted,
    fontSize: 15,
    lineHeight: 23,
  },
  card: {
    backgroundColor: PALETTE.surface,
    borderWidth: 1,
    borderColor: PALETTE.surfaceBorder,
    borderRadius: 16,
    padding: 16,
    gap: 10,
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionLabel: {
    color: PALETTE.muted,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.2,
  },
  count: {
    color: PALETTE.dim,
    fontSize: 11,
    flexShrink: 1,
    textAlign: 'right',
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
  },
  checkDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    marginTop: 6,
  },
  checkBody: {
    flex: 1,
    gap: 2,
  },
  checkHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  checkLabel: {
    flex: 1,
    color: PALETTE.text,
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 19,
  },
  checkStatus: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.7,
    paddingTop: 2,
  },
  checkDetail: {
    color: PALETTE.muted,
    fontSize: 12,
    lineHeight: 17,
  },
  emptyLogCard: {
    backgroundColor: PALETTE.surface,
    borderWidth: 1,
    borderColor: PALETTE.surfaceBorder,
    borderRadius: 20,
    paddingVertical: 15,
    paddingHorizontal: 18,
  },
  emptyLog: {
    color: PALETTE.muted,
    fontSize: 15,
    fontFamily: MONO,
  },
  logCard: {
    backgroundColor: PALETTE.surface,
    borderWidth: 1,
    borderColor: PALETTE.surfaceBorder,
    borderRadius: 16,
    padding: 16,
    gap: 8,
  },
  logRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
  },
  logTime: {
    color: PALETTE.dim,
    fontSize: 10,
    lineHeight: 16,
    fontFamily: MONO,
  },
  logLevel: {
    fontSize: 9,
    lineHeight: 16,
    fontWeight: '700',
    width: 38,
    fontFamily: MONO,
  },
  logMessage: {
    flex: 1,
    color: PALETTE.muted,
    fontSize: 11,
    lineHeight: 16,
    fontFamily: MONO,
  },
});
