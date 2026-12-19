import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';

import { colors } from '../theme';
import { Credit } from './Credit';

type Props = {
  title: string;
  subtitle?: string;
  children: ReactNode;
};

/** Общая обёртка экрана: заголовок, подпись и прокрутка. */
export function Screen({ title, subtitle, children }: Props) {
  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.title}>{title}</Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      {children}
      <Credit />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    padding: 20,
    paddingBottom: 32,
    gap: 14,
  },
  title: {
    color: colors.text,
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  subtitle: {
    color: colors.textDim,
    fontSize: 13,
    lineHeight: 19,
    marginTop: -6,
  },
});
