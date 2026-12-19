import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '../theme';

/** Ссылка на автора: одна на всё приложение, чтобы не разъезжалась по экранам. */
export const AUTHOR_INSTAGRAM = 'https://instagram.com/andreiradivilko';

/** Имя и версия продукта. Версия дублирует `version` в `app.json`. */
export const APP_NAME = 'SIMDASH MV';
export const APP_VERSION = '1.0';

/**
 * Подпись внизу экрана: имя с версией и строка автора.
 *
 * Строка автора — одна ссылка целиком: и имя, и аккаунт ведут в Instagram,
 * поэтому делить их на два нажатия незачем. Нажатие проявляется прозрачностью,
 * иначе на телефоне не видно, что это ссылка, а не просто подпись.
 */
export function Credit() {
  return (
    <View style={styles.block}>
      <Text style={styles.name}>
        {APP_NAME} {APP_VERSION}
      </Text>

      <Pressable
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        onPress={() => {
          void Linking.openURL(AUTHOR_INSTAGRAM);
        }}
        hitSlop={8}
        accessibilityRole="link"
        accessibilityLabel="Автор приложения A. Radivilko, открыть Instagram"
      >
        <Text style={styles.author}>A. Radivilko</Text>
        <Text style={styles.dot}> · </Text>
        <Text style={styles.handle}>@andreiradivilko</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    alignItems: 'center',
    paddingTop: 10,
  },
  name: {
    color: colors.textDim,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 999,
  },
  pressed: {
    opacity: 0.55,
  },
  author: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.4,
  },
  dot: {
    color: colors.textMuted,
    fontSize: 13,
  },
  handle: {
    color: colors.accent,
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
});
