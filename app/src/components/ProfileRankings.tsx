import { Link } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import type { ProfileRanking } from '../services/rankings-api';
import { fonts, useColors } from '../theme';
import { BOARD_PRIVACY_LABELS } from './PrivacyPicker';
import { CoverLink, Thumb } from './SearchResultList';

/**
 * HU-44 · Sus rankings personales de álbumes, arriba de la pestaña Reseñas del perfil. Solo los
 * que puede ver quien mira (RN-08); la privacidad se enseña en el perfil propio.
 */
export function ProfileRankings({ rankings, own }: { rankings: ProfileRanking[]; own: boolean }) {
  const colors = useColors();
  const ink = { color: colors.ink };
  if (rankings.length === 0) return null;
  return (
    <View style={[styles.box, { borderBottomColor: colors.ink }]}>
      <Text accessibilityRole="header" style={[styles.heading, { color: colors.accentText }]}>
        RANKINGS PERSONALES · {rankings.length}
      </Text>
      <View style={styles.grid}>
        {rankings.map((ranking) => (
          <View
            key={ranking.id}
            style={[styles.card, { borderColor: colors.ink, backgroundColor: colors.surface }]}
          >
            <View style={styles.head}>
              <CoverLink href={`/album/${ranking.albumId}`} label={ranking.albumTitle}>
                <Thumb url={ranking.coverUrl} label={ranking.albumTitle} />
              </CoverLink>
              <View style={styles.headText}>
                <Link href={`/album/${ranking.albumId}`} style={[styles.title, ink]}>
                  {ranking.albumTitle}
                </Link>
                <Text style={[styles.mono, ink]}>
                  TOP {ranking.songs.length}
                  {own ? ` · ${BOARD_PRIVACY_LABELS[ranking.privacy]}` : ''}
                </Text>
              </View>
            </View>
            {ranking.songs.map((song, index) => (
              <View key={song.id} style={styles.row}>
                <Text style={[styles.mono, { color: colors.accentText }]}>
                  {String(index + 1).padStart(2, '0')}
                </Text>
                <Text style={[styles.song, ink]} numberOfLines={1}>
                  {song.title}
                </Text>
              </View>
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 12, paddingBottom: 18, marginBottom: 6, borderBottomWidth: 1 },
  heading: { fontFamily: fonts.mono, fontSize: 13 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  card: { borderWidth: 2, padding: 12, gap: 6, flexGrow: 1, flexBasis: 260, maxWidth: 420 },
  head: { flexDirection: 'row', gap: 10, alignItems: 'center', marginBottom: 4 },
  headText: { flex: 1, gap: 2 },
  title: { fontFamily: fonts.bodyExtraBold, fontSize: 15 },
  mono: { fontFamily: fonts.mono, fontSize: 11 },
  row: { flexDirection: 'row', gap: 10, alignItems: 'baseline' },
  song: { fontFamily: fonts.body, fontSize: 14, flex: 1 },
});
