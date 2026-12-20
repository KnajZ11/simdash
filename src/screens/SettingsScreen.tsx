import { Ionicons } from '@expo/vector-icons';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Credit } from '../components/Credit';
import { appVersion, appVersionLabel } from '../appInfo';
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

export function SettingsScreen({
  onClose,
  onOpenDiagnostics,
  onOpenConnection,
}: {
  onClose: () => void;
  onOpenDiagnostics: () => void;
  onOpenConnection: () => void;
}) {
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.root}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 28 },
        ]}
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
          <Text style={styles.title}>Настройки</Text>
          <View style={styles.headerSpacer} />
        </View>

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
            Corsa и Assetto Corsa Evo. Работает по локальной сети, без
            Google-сервисов.
          </Text>
          <Text style={styles.version}>Версия {appVersion}</Text>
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
