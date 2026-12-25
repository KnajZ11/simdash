import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { appVersion, appVersionLabel } from '../appInfo';
import { Credit } from '../components/Credit';
import { Screen } from '../components/Screen';
import { colors } from '../theme';

type RowProps = {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle: string;
  onPress: () => void;
};

function SettingsRow({ icon, title, subtitle, onPress }: RowProps) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={styles.rowIcon}>
        <Ionicons name={icon} size={20} color={colors.accent} />
      </View>
      <View style={styles.rowBody}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowSubtitle}>{subtitle}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

/**
 * Вкладка «Настройки» в нижней панели: подключение к ПК, вход в диагностику
 * и сведения о приложении. Диагностика открывается только отсюда.
 */
export function SettingsScreen({
  onOpenDiagnostics,
  onOpenConnection,
}: {
  onOpenDiagnostics: () => void;
  onOpenConnection: () => void;
}) {
  return (
    <Screen title="Настройки" subtitle="Подключение к ПК, диагностика и о приложении.">
      <Text style={styles.sectionLabel}>ПОДКЛЮЧЕНИЕ</Text>
      <View style={styles.card}>
        <SettingsRow
          icon="link-outline"
          title="Подключение к ПК"
          subtitle="Адрес сервера, QR или автопоиск"
          onPress={onOpenConnection}
        />
      </View>

      <Text style={styles.sectionLabel}>ДИАГНОСТИКА</Text>
      <View style={styles.card}>
        <SettingsRow
          icon="pulse-outline"
          title="Диагностика"
          subtitle="Состояние связи, последняя ошибка и журнал"
          onPress={onOpenDiagnostics}
        />
      </View>

      <Text style={styles.sectionLabel}>О ПРИЛОЖЕНИИ</Text>
      <View style={styles.aboutCard}>
        <Text style={styles.aboutTitle}>{appVersionLabel}</Text>
        <Text style={styles.aboutText}>
          Приборка и калькулятор топлива для Assetto Corsa Competizione, Assetto
          Corsa, AC Evo, AC Rally и Automobilista 2. Работает по локальной сети,
          без Google-сервисов.
        </Text>
        <Text style={styles.version}>Версия {appVersion}</Text>
      </View>

      <Credit />
    </Screen>
  );
}

const styles = StyleSheet.create({
  pressed: {
    opacity: 0.65,
  },
  sectionLabel: {
    color: colors.textDim,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.2,
    marginTop: 4,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: 12,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: 9,
    backgroundColor: '#1E1E24',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBody: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '700',
  },
  rowSubtitle: {
    color: colors.textDim,
    fontSize: 12,
    lineHeight: 17,
  },
  aboutCard: {
    backgroundColor: colors.card,
    borderRadius: 12,
    padding: 16,
    gap: 8,
  },
  aboutTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '800',
  },
  aboutText: {
    color: colors.textDim,
    fontSize: 13,
    lineHeight: 19,
  },
  version: {
    color: colors.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
});
