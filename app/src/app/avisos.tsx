// HU-11 · Tus avisos, en la web: quién te sigue o te pide amistad, música nueva en los tableros que
// sigues, invitaciones, solicitudes y respuestas de tus comunidades… Al abrirlos quedan vistos.
// Todavía no llegan por correo, pero se ven aquí (la campana de la barra de arriba).
import { Link, Redirect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useIsDesktop } from '../components/ItemPage';
import { MoreButton } from '../components/MoreButton';
import { Thumb } from '../components/SearchResultList';
import { TopBar } from '../components/TopBar';
import { relativeTime } from '../features/catalog/format';
import { notificationHref, notificationText } from '../features/notifications/format';
import { setUnread } from '../features/notifications/unread';
import { useMore } from '../features/profile/useMore';
import type { Page } from '../services/api';
import {
  getNotifications,
  markNotificationsRead,
  type AppNotification,
} from '../services/notifications-api';
import { clearSession, getSession } from '../services/session';
import { fonts, spacing, useColors } from '../theme';

type State =
  | { status: 'loading' }
  | { status: 'error'; error: string }
  | { status: 'ready'; first: Page<AppNotification> };

export default function NotificationsScreen() {
  const colors = useColors();
  const router = useRouter();
  const desktop = useIsDesktop();
  const session = getSession();
  const token = session?.token;
  const ink = { color: colors.ink };
  const [state, setState] = useState<State>({ status: 'loading' });

  const onExpired = useCallback(() => {
    clearSession();
    router.replace({ pathname: '/acceso', params: { aviso: 'caducada' } });
  }, [router]);

  useEffect(() => {
    if (!token) return;
    let active = true;
    getNotifications(token, 0).then((result) => {
      if (!active) return;
      if (result.ok) {
        setState({ status: 'ready', first: result.data });
        // Se ven como nuevos esta vez; la próxima, ya como vistos.
        if (result.data.unread > 0) {
          setUnread(0);
          markNotificationsRead(token);
        }
      } else if (result.needsLogin) onExpired();
      else setState({ status: 'error', error: result.error });
    });
    return () => {
      active = false;
    };
  }, [token, onExpired]);

  if (!session || !token) return <Redirect href="/acceso" />;

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <TopBar userName={session.user.name} />
      <ScrollView contentContainerStyle={[styles.content, desktop ? styles.desktop : null]}>
        <Text accessibilityRole="header" style={[styles.title, ink]}>
          AVISOS
        </Text>
        <Text style={[styles.help, ink]}>
          Lo que tiene que ver contigo: seguidores, amistades, tableros que sigues y tus
          comunidades.
        </Text>
        {state.status === 'loading' ? (
          <ActivityIndicator color={colors.accent} accessibilityLabel="Cargando" />
        ) : null}
        {state.status === 'error' ? (
          <Text accessibilityRole="alert" style={[styles.help, { color: colors.accentText }]}>
            {state.error}
          </Text>
        ) : null}
        {state.status === 'ready' && state.first.total === 0 ? (
          <Text style={[styles.help, ink]}>Todavía no tienes avisos.</Text>
        ) : null}
        {state.status === 'ready' && state.first.total > 0 ? (
          <NotificationList first={state.first} token={token} onExpired={onExpired} />
        ) : null}
      </ScrollView>
    </View>
  );
}

function NotificationList({
  first,
  token,
  onExpired,
}: {
  first: Page<AppNotification>;
  token: string;
  onExpired: () => void;
}) {
  const colors = useColors();
  const ink = { color: colors.ink };
  const loadFrom = useCallback((offset: number) => getNotifications(token, offset), [token]);
  const more = useMore(first, loadFrom, onExpired);
  return (
    <View style={[styles.list, { borderBottomColor: colors.ink }]}>
      {more.items.map((notification) => {
        const href = notificationHref(notification);
        const text = notificationText(notification);
        return (
          <View
            key={notification.id}
            style={[
              styles.row,
              { borderTopColor: colors.ink },
              notification.read ? null : { backgroundColor: colors.folderOpen },
            ]}
          >
            <Thumb
              url={notification.user?.photoUrl ?? null}
              label={notification.user?.username ?? notification.community?.name ?? 'H'}
              round={Boolean(notification.user)}
            />
            <View style={styles.text}>
              {href ? (
                <Link href={href} style={[styles.body, ink]}>
                  {text}
                </Link>
              ) : (
                <Text style={[styles.body, ink]}>{text}</Text>
              )}
              <Text style={[styles.mono, ink]}>
                {notification.read ? '' : 'NUEVO · '}
                {relativeTime(notification.createdAt).toUpperCase()}
              </Text>
            </View>
          </View>
        );
      })}
      <MoreButton
        label="VER MÁS"
        remaining={more.remaining}
        loading={more.loading}
        error={more.error}
        onPress={more.loadMore}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: spacing.lg, gap: 16, paddingBottom: 64 },
  desktop: { paddingHorizontal: 48, paddingTop: 32 },
  title: { fontFamily: fonts.display, fontSize: 56, lineHeight: 54 },
  help: { fontFamily: fonts.body, fontSize: 16, maxWidth: 640 },
  list: { borderBottomWidth: 1, maxWidth: 760 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 10, borderTopWidth: 1 },
  text: { flex: 1, gap: 4 },
  body: { fontFamily: fonts.body, fontSize: 16, lineHeight: 22 },
  mono: { fontFamily: fonts.mono, fontSize: 11 },
});
