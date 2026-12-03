// Comunidades: las tuyas y todas las que hay, con «+ Crear comunidad» (HU-14). Arriba, las
// invitaciones que has recibido, para aceptarlas o rechazarlas (HU-31).
import { Link } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';

import { CommunityInvitations } from '../components/CommunityInvitations';
import { CommunityRow } from '../components/CommunityRow';
import { useIsDesktop } from '../components/ItemPage';
import { MoreButton } from '../components/MoreButton';
import { Section } from '../components/SearchResultList';
import { TopBar } from '../components/TopBar';
import { useMore } from '../features/profile/useMore';
import {
  getCommunities,
  getMyCommunities,
  type CommunitySummary,
} from '../services/communities-api';
import { getSession } from '../services/session';
import { fonts, spacing, useColors } from '../theme';

type Page = { total: number; items: CommunitySummary[] };

export default function CommunitiesScreen() {
  const colors = useColors();
  const desktop = useIsDesktop();
  const session = getSession();
  const token = session?.token;
  const ink = { color: colors.ink };
  const [mine, setMine] = useState<CommunitySummary[]>([]);
  const [all, setAll] = useState<Page | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((value) => value + 1), []);

  useEffect(() => {
    let active = true;
    getCommunities(token, 0).then((result) => {
      if (!active) return;
      if (result.ok) setAll(result.data);
      else setError(String(result.errors.form));
    });
    if (token) {
      getMyCommunities(token).then((result) => {
        if (active && result.ok) setMine(result.data.items);
      });
    }
    return () => {
      active = false;
    };
  }, [token, version]);

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <TopBar userName={session?.user.name} />
      <ScrollView contentContainerStyle={[styles.content, desktop ? styles.desktop : null]}>
        <Text accessibilityRole="header" style={[styles.title, ink]}>
          COMUNIDADES
        </Text>
        <Text style={[styles.help, ink]}>
          Únete a las comunidades existentes o crea la tuya propia para compartir música.
        </Text>
        {token ? (
          <Link
            href="/comunidad/nueva"
            style={StyleSheet.flatten([
              styles.create,
              { backgroundColor: colors.ink, color: colors.background },
            ])}
          >
            + Crear comunidad
          </Link>
        ) : (
          <Text style={[styles.help, ink]}>
            Para crear una comunidad,{' '}
            <Link href="/acceso" style={[styles.link, { color: colors.accentText }]}>
              inicia sesión
            </Link>
            .
          </Text>
        )}
        {token ? <CommunityInvitations token={token} onAnswered={reload} /> : null}
        {mine.length > 0 ? (
          <Section title="TUS COMUNIDADES" count={mine.length}>
            {mine.map((community) => (
              <CommunityRow key={community.id} community={community} />
            ))}
          </Section>
        ) : null}
        {error ? (
          <Text accessibilityRole="alert" style={[styles.help, { color: colors.accentText }]}>
            {error}
          </Text>
        ) : null}
        {!all && !error ? (
          <ActivityIndicator color={colors.accent} accessibilityLabel="Cargando" />
        ) : null}
        {all ? <AllCommunities first={all} token={token} /> : null}
      </ScrollView>
    </View>
  );
}

function AllCommunities({ first, token }: { first: Page; token?: string }) {
  const colors = useColors();
  const loadFrom = useCallback(
    async (offset: number) => {
      const result = await getCommunities(token, offset);
      return result.ok
        ? { ok: true as const, data: result.data }
        : { ok: false as const, error: String(result.errors.form), needsLogin: result.needsLogin };
    },
    [token],
  );
  const more = useMore(first, loadFrom, () => {});
  if (first.total === 0) {
    return (
      <Text style={[styles.help, { color: colors.ink }]}>
        Todavía no hay comunidades. ¡Crea la primera!
      </Text>
    );
  }
  return (
    <Section
      title="TODAS LAS COMUNIDADES"
      count={first.total}
      footer={
        <MoreButton
          label="VER MÁS"
          remaining={more.remaining}
          loading={more.loading}
          error={more.error}
          onPress={more.loadMore}
        />
      }
    >
      {more.items.map((community) => (
        <CommunityRow key={community.id} community={community} />
      ))}
    </Section>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: spacing.lg, gap: 20, paddingBottom: 64 },
  desktop: { paddingHorizontal: 48, paddingTop: 32, maxWidth: 1100 },
  title: { fontFamily: fonts.display, fontSize: 64, lineHeight: 60 },
  help: { fontFamily: fonts.body, fontSize: 16, maxWidth: 640 },
  link: { fontFamily: fonts.bodyBold, textDecorationLine: 'underline' },
  create: {
    alignSelf: 'flex-start',
    fontFamily: fonts.bodyBold,
    fontSize: 15,
    paddingVertical: 12,
    paddingHorizontal: 18,
  },
});
