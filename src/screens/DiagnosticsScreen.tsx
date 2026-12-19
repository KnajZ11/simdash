import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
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
import { useDiag } from '../diag/DiagProvider';
import {
  APP_VERSION,
  DIAG_SCREEN_TAIL,
  STATUS_LABEL,
  buildDiagnosis,
  buildReport,
  formatDiagTime,
  type DiagCheckStatus,
  type DiagInput,
  type DiagNetwork,
  type DiagSeverity,
} from '../diag/diagnostics';
import { shareReport } from '../diag/ReportShare';
import { colors } from '../theme';
import type { TelemetryState } from '../useTelemetry';

const SEVERITY_COLOR: Record<DiagSeverity, string> = {
  ok: colors.ok,
  warn: colors.accent,
  error: colors.danger,
};

const CHECK_COLOR: Record<DiagCheckStatus, string> = {
  ok: colors.ok,
  warn: colors.accent,
  'no-data': '#8A97A6',
  error: colors.danger,
};

const LEVEL_COLOR = {
  info: colors.textDim,
  warn: colors.accent,
  error: colors.danger,
} as const;

const LEVEL_SHORT = {
  info: 'ИНФО',
  warn: 'ВНИМ',
  error: 'ОШИБ',
} as const;

type ShareNote = { tone: 'ok' | 'error'; text: string } | null;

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
    appVersion: Constants.expoConfig?.version ?? APP_VERSION,
  };
  const diagnosis = buildDiagnosis(input);
  const summaryColor = SEVERITY_COLOR[diagnosis.severity];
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
          { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 28 },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.header}>
          <Pressable
            onPress={onClose}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="Назад"
            style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
          >
            <Ionicons name="chevron-back" size={22} color={colors.text} />
            <Text style={styles.backText}>Назад</Text>
          </Pressable>
          <Text style={styles.title}>Диагностика</Text>
          <View style={styles.headerSpacer} />
        </View>

        <Text style={styles.subtitle}>
          Автоматическая проверка связи, данных игры и ошибок.
        </Text>

        <View style={[styles.summaryCard, { borderColor: summaryColor }]}>
          <View style={styles.summaryHead}>
            <View style={[styles.summaryDot, { backgroundColor: summaryColor }]} />
            <Text style={[styles.summaryTitle, { color: summaryColor }]}>
              {diagnosis.title}
            </Text>
          </View>
          <Text style={styles.summaryText}>{diagnosis.explanation}</Text>
          <Text style={styles.meta}>
            Обновлено {formatDiagTime(refreshedAt)} · {telemetry.url}
          </Text>
        </View>

        <Pressable
          onPress={() => void handleShare()}
          disabled={sharing}
          accessibilityRole="button"
          accessibilityLabel="Отправить отчёт"
          style={({ pressed }) => [
            styles.primaryButton,
            sharing && styles.disabled,
            pressed && styles.pressed,
          ]}
        >
          <Ionicons
            name={sharing ? 'hourglass-outline' : 'share-outline'}
            size={18}
            color={colors.bg}
          />
          <Text style={styles.primaryText}>
            {sharing ? 'ГОТОВЛЮ ОТЧЁТ…' : 'ОТПРАВИТЬ ОТЧЁТ'}
          </Text>
        </Pressable>

        <View style={styles.buttonRow}>
          <Pressable
            onPress={handleRefresh}
            accessibilityRole="button"
            style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
          >
            <Ionicons name="refresh-outline" size={16} color={colors.text} />
            <Text style={styles.secondaryText}>Обновить</Text>
          </Pressable>
          <Pressable
            onPress={handleClear}
            accessibilityRole="button"
            style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
          >
            <Ionicons name="trash-outline" size={16} color={colors.text} />
            <Text style={styles.secondaryText}>Очистить</Text>
          </Pressable>
        </View>

        {note ? (
          <Text style={[styles.note, note.tone === 'error' && styles.noteError]}>
            {note.text}
          </Text>
        ) : null}

        <View style={[styles.lastErrorCard, !lastError && styles.lastErrorNeutral]}>
          <Text style={styles.sectionLabel}>ПОСЛЕДНЯЯ ОШИБКА</Text>
          {lastError ? (
            <>
              <Text style={styles.lastErrorText}>{lastError.message}</Text>
              <Text style={styles.meta}>{formatDiagTime(lastError.at)}</Text>
            </>
          ) : (
            <Text style={styles.emptyText}>Ошибок не зафиксировано.</Text>
          )}
        </View>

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

        <View style={styles.card}>
          <View style={styles.sectionHead}>
            <Text style={styles.sectionLabel}>ХВОСТ ЖУРНАЛА</Text>
            <Text style={styles.count}>
              {entries.length > 0 ? `показаны последние ${tail.length} из ${entries.length}` : 'пуст'}
            </Text>
          </View>

          {tail.length === 0 ? (
            <Text style={styles.emptyText}>Журнал пуст.</Text>
          ) : (
            tail.map((entry) => (
              <View key={entry.id} style={styles.logRow}>
                <Text style={styles.logTime}>{formatDiagTime(entry.at)}</Text>
                <Text style={[styles.logLevel, { color: LEVEL_COLOR[entry.level] }]}>
                  {LEVEL_SHORT[entry.level]}
                </Text>
                <Text style={styles.logMessage}>{entry.message}</Text>
              </View>
            ))
          )}
        </View>

        <Credit />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    paddingHorizontal: 16,
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingVertical: 6,
    minWidth: 86,
  },
  backText: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '600',
  },
  title: {
    color: colors.text,
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  headerSpacer: {
    minWidth: 86,
  },
  subtitle: {
    color: colors.textDim,
    fontSize: 13,
    lineHeight: 19,
    marginTop: -4,
  },
  summaryCard: {
    backgroundColor: colors.card,
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
    gap: 7,
  },
  summaryHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  summaryDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  summaryTitle: {
    flex: 1,
    fontSize: 19,
    fontWeight: '800',
  },
  summaryText: {
    color: colors.text,
    fontSize: 14,
    lineHeight: 20,
  },
  meta: {
    color: colors.textMuted,
    fontSize: 11,
    lineHeight: 16,
  },
  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.accent,
    borderRadius: 10,
    paddingVertical: 14,
    paddingHorizontal: 12,
  },
  primaryText: {
    color: colors.bg,
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 8,
  },
  secondaryButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingVertical: 11,
  },
  secondaryText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  disabled: {
    opacity: 0.55,
  },
  pressed: {
    opacity: 0.65,
  },
  note: {
    color: colors.ok,
    fontSize: 12,
    lineHeight: 18,
  },
  noteError: {
    color: colors.danger,
  },
  lastErrorCard: {
    backgroundColor: colors.card,
    borderRadius: 12,
    padding: 14,
    gap: 5,
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 90, 0.28)',
  },
  lastErrorNeutral: {
    borderColor: colors.border,
  },
  sectionLabel: {
    color: colors.textDim,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.2,
  },
  lastErrorText: {
    color: colors.danger,
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 20,
  },
  emptyText: {
    color: colors.textDim,
    fontSize: 13,
    lineHeight: 19,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: 12,
    padding: 14,
    gap: 10,
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  count: {
    color: colors.textMuted,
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
    marginTop: 5,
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
    color: colors.text,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  checkStatus: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.7,
    paddingTop: 2,
  },
  checkDetail: {
    color: colors.textDim,
    fontSize: 12,
    lineHeight: 17,
  },
  logRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
  },
  logTime: {
    color: colors.textMuted,
    fontSize: 10,
    lineHeight: 16,
    fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
  },
  logLevel: {
    fontSize: 9,
    lineHeight: 16,
    fontWeight: '700',
    width: 38,
    fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
  },
  logMessage: {
    flex: 1,
    color: colors.textDim,
    fontSize: 11,
    lineHeight: 16,
    fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
  },
});
