// Página principal de quien tiene sesión (diseño HertzInicio).
// HU-12 · «Para ti»: recomendaciones según tus gustos o, si aún no hay datos, el ranking semanal.
// HU-28 · «Siguiendo y amigos»: lo último de quienes sigues y de tus amigos.
// HU-15 · El ranking semanal, siempre a la vista (lo calcula la API una vez al día).
import { Link, Redirect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';

import { HomeActivity } from '../components/HomeActivity';
import { HomeRecommendations } from '../components/HomeRecommendations';
import { HomeWeeklyRanking } from '../components/HomeWeeklyRanking';
import { useIsDesktop } from '../components/ItemPage';
import { TopBar } from '../components/TopBar';
import { Worm } from '../components/Worm';
import {
  getActivity,
  getRecommendations,
  type ActivityEntry,
  type Recommendations,
  type WeeklyRanking,
} from '../services/home-api';
import { getWeeklyRanking } from '../services/rankings-api';
import { clearSession, getSession } from '../services/session';
import { fonts, spacing, useColors } from '../theme';

type Part<T> =
  { status: 'loading' } | { status: 'ready'; data: T } | { status: 'error'; error: string };

export default function HomeScreen() {
  const colors = useColors();
  const router = useRouter();
  const desktop = useIsDesktop();
  const session = getSession();
  const token = session?.token;
  const [recommendations, setRecommendations] = useState<Part<Recommendations>>({
    status: 'loading',
  });
  const [activity, setActivity] = useState<Part<ActivityEntry[]>>({ status: 'loading' });
  const [weekly, setWeekly] = useState<Part<WeeklyRanking>>({ status: 'loading' });
  const ink = { color: colors.ink };

  const onExpired = useCallback(() => {
    clearSession();
    router.replace({ pathname: '/acceso', params: { aviso: 'caducada' } });
  }, [router]);

  useEffect(() => {
    if (!token) return;
    let active = true;
    getRecommendations(token).then((result) => {
      if (!active) return;
      if (result.ok) setRecommendations({ status: 'ready', data: result.data });
      else if (result.needsLogin) onExpired();
      else setRecommendations({ status: 'error', error: result.error });
    });
    getWeeklyRanking().then((result) => {
      if (!active) return;
      if (result.ok) setWeekly({ status: 'ready', data: result.data });
      else setWeekly({ status: 'error', error: result.errors.form ?? 'No se ha podido cargar.' });
    });
    getActivity(token).then((result) => {
      if (!active) return;
      if (result.ok) setActivity({ status: 'ready', data: result.data.items });
      else if (result.needsLogin) onExpired();
      else setActivity({ status: 'error', error: result.error });
    });
    return () => {
      active = false;
    };
  }, [token, onExpired]);

  if (!session) return <Redirect href="/" />;

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <TopBar userName={session.user.name} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={[styles.content, desktop ? styles.contentDesktop : null]}>
          <View style={styles.hello}>
            <Worm pose="hola" width={desktop ? 180 : 120} />
            <View style={styles.helloText}>
              <Text
                accessibilityRole="header"
                style={[
                  styles.title,
                  ink,
                  { fontSize: desktop ? 72 : 48, lineHeight: desktop ? 66 : 46 },
                ]}
              >
                ¡HOLA, {session.user.name.toUpperCase()}!
              </Text>
              <Link
                href="/perfil"
                style={[styles.link, { color: colors.ink, borderBottomColor: colors.accent }]}
              >
                MI PERFIL →
              </Link>
            </View>
          </View>
          <Section part={recommendations}>
            {(data) =>
              data.mode === 'recommendations' ? (
                <HomeRecommendations taste={data.taste} items={data.items} />
              ) : (
                <View style={styles.rankingBox}>
                  <Text style={[styles.text, ink]}>
                    {data.reason === 'nothingNew'
                      ? 'Ya has valorado o guardado todo lo que encaja con tus gustos. Mientras llega música nueva, aquí abajo tienes lo más valorado de la semana.'
                      : 'Valora con 4 o 5 estrellas o marca favoritos y aquí te recomendaremos música según tus gustos. Mientras tanto, aquí abajo tienes lo más valorado de la semana.'}
                  </Text>
                </View>
              )
            }
          </Section>
          <View style={styles.rankingBox}>
            <Section part={weekly}>{(ranking) => <HomeWeeklyRanking ranking={ranking} />}</Section>
          </View>
        </View>
        <View style={[styles.bandBox, desktop ? styles.contentDesktop : null]}>
          <Section part={activity}>{(entries) => <HomeActivity entries={entries} />}</Section>
        </View>
      </ScrollView>
    </View>
  );
}

function Section<T>({ part, children }: { part: Part<T>; children: (data: T) => React.ReactNode }) {
  const colors = useColors();
  if (part.status === 'loading') {
    return <ActivityIndicator color={colors.accent} accessibilityLabel="Cargando" />;
  }
  if (part.status === 'error') {
    return (
      <Text accessibilityRole="alert" style={[styles.text, { color: colors.accentText }]}>
        {part.error}
      </Text>
    );
  }
  return <>{children(part.data)}</>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { flexGrow: 1 },
  content: { padding: spacing.lg, gap: 32, flexGrow: 1 },
  contentDesktop: { paddingHorizontal: 48 },
  hello: { flexDirection: 'row', alignItems: 'center', gap: 24, flexWrap: 'wrap' },
  helloText: { gap: 10, flexShrink: 1 },
  title: { fontFamily: fonts.display },
  link: {
    fontFamily: fonts.mono,
    fontSize: 14,
    borderBottomWidth: 2,
    paddingBottom: 3,
    alignSelf: 'flex-start',
  },
  rankingBox: { gap: 16, maxWidth: 760 },
  text: { fontFamily: fonts.body, fontSize: 16, lineHeight: 24 },
  bandBox: { paddingHorizontal: spacing.lg },
});
