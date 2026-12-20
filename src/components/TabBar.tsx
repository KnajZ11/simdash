import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TABS, type TabId } from '../navigation';
import { colors } from '../theme';

type Props = {
  value: TabId;
  onChange: (tab: TabId) => void;
};

/**
 * Нижняя панель вкладок. Видна всегда: с любого экрана понятно,
 * где ты и куда нажать, чтобы вернуться.
 */
export function TabBar({ value, onChange }: Props) {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
      {TABS.map((tab) => {
        const active = tab.id === value;
        return (
          <TouchableOpacity
            key={tab.id}
            style={styles.item}
            onPress={() => onChange(tab.id)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={tab.label}
          >
            <Ionicons
              name={active ? tab.iconActive : tab.icon}
              size={22}
              color={active ? colors.accent : colors.textMuted}
            />
            <Text
              style={[styles.label, active && styles.labelActive]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
            >
              {tab.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: '#0E0E10',
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 10,
  },
  item: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
  },
  label: {
    color: colors.textMuted,
    fontSize: 8,
    letterSpacing: 0,
  },
  labelActive: {
    color: colors.accent,
    fontWeight: '700',
  },
});
