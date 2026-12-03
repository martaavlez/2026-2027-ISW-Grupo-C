import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { Tone } from '../../features/admin/labels';
import { fonts, useColors } from '../../theme';

/**
 * Etiqueta de estado del panel: rosa relleno si hay que hacer algo, negro relleno si está
 * resuelto y con borde si solo informa. Siempre con la palabra, nunca solo el color.
 */
export function StatusBadge({ label, tone }: { label: string; tone: Tone }) {
  const colors = useColors();
  const fill =
    tone === 'attention'
      ? { backgroundColor: colors.accent, borderColor: colors.ink }
      : tone === 'done'
        ? { backgroundColor: colors.ink, borderColor: colors.ink }
        : { backgroundColor: 'transparent', borderColor: colors.ink };
  const text = tone === 'done' ? colors.background : colors.ink;
  return (
    <View style={[styles.badge, fill]}>
      <Text style={[styles.badgeText, { color: text }]}>{label}</Text>
    </View>
  );
}

/** Título de sección con la explicación de qué se hace en ella. */
export function AdminHeader({ title, help }: { title: string; help: string }) {
  const colors = useColors();
  return (
    <View style={styles.header}>
      <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>
        {title}
      </Text>
      <Text style={[styles.help, { color: colors.ink }]}>{help}</Text>
    </View>
  );
}

/** Tarjeta de una fila del panel (una denuncia, un usuario, una importación…). */
export function AdminCard({ children, highlight }: { children: ReactNode; highlight?: boolean }) {
  const colors = useColors();
  return (
    <View
      style={[
        styles.card,
        {
          borderColor: colors.ink,
          backgroundColor: colors.surface,
          borderLeftColor: highlight ? colors.accent : colors.ink,
          borderLeftWidth: highlight ? 8 : 2,
        },
      ]}
    >
      {children}
    </View>
  );
}

export function Message({ text, alert }: { text: string; alert?: boolean }) {
  const colors = useColors();
  return (
    <Text
      accessibilityRole={alert ? 'alert' : undefined}
      style={[styles.message, { color: alert ? colors.accentText : colors.ink }]}
    >
      {text}
    </Text>
  );
}

export const adminText = StyleSheet.create({
  mono: { fontFamily: fonts.mono, fontSize: 11, letterSpacing: 0.5 },
  strong: { fontFamily: fonts.bodyExtraBold, fontSize: 16 },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 4 },
});

const styles = StyleSheet.create({
  badge: { borderWidth: 1.5, paddingHorizontal: 8, paddingVertical: 3, alignSelf: 'flex-start' },
  badgeText: { fontFamily: fonts.monoMedium, fontSize: 11, letterSpacing: 0.6 },
  header: { gap: 6, marginBottom: 8 },
  title: { fontFamily: fonts.display, fontSize: 40, lineHeight: 40 },
  help: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, maxWidth: 720 },
  card: { borderWidth: 2, padding: 16, gap: 10, alignSelf: 'stretch' },
  message: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22 },
});
