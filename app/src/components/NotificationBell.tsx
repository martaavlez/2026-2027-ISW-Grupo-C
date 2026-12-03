import { Link } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { onUnreadChange } from '../features/notifications/unread';
import { getUnreadNotifications } from '../services/notifications-api';
import { getSession } from '../services/session';
import { fonts, useColors } from '../theme';

const BELL = (ink: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${ink}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>`;

/**
 * HU-11 · La campana de la barra de arriba: lleva a tus avisos y dice cuántos no has visto. Los
 * avisos se ven aquí aunque todavía no lleguen por correo.
 */
export function NotificationBell() {
  const colors = useColors();
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    const token = getSession()?.token;
    if (!token) return;
    let active = true;
    let changed = false;
    const stop = onUnreadChange((value) => {
      changed = true;
      setUnread(value);
    });
    getUnreadNotifications(token).then((result) => {
      // Si mientras tanto se han visto (página de avisos), manda ese número.
      if (active && !changed && result.ok && result.data.unread > 0) setUnread(result.data.unread);
    });
    return () => {
      active = false;
      stop();
    };
  }, []);

  const label = unread > 0 ? `Avisos, ${unread} sin ver` : 'Avisos';
  return (
    <Link href="/avisos" asChild>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={label}
        hitSlop={8}
        style={styles.bell}
      >
        <SvgXml xml={BELL(colors.ink)} width={24} height={24} />
        {unread > 0 ? (
          <View
            style={[
              styles.badge,
              { backgroundColor: colors.accent, borderColor: colors.background },
            ]}
          >
            <Text style={[styles.count, { color: colors.onAccent }]}>
              {unread > 9 ? '9+' : unread}
            </Text>
          </View>
        ) : null}
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  bell: { width: 24, height: 24 },
  badge: {
    position: 'absolute',
    top: -7,
    right: -9,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  count: { fontFamily: fonts.mono, fontSize: 10, lineHeight: 12 },
});
