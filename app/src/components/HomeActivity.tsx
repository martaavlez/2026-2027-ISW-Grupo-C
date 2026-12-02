import { Link } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { activityHref, activityText } from '../features/home/format';
import type { ActivityEntry } from '../services/home-api';
import { fonts, useColors } from '../theme';

/**
 * HU-28 · «Siguiendo y amigos» (diseño HertzInicio): lo último que han hecho quienes sigues y tus
 * amigos, de lo más reciente a lo más antiguo. Solo lo que puedes ver (RN-08).
 */
export function HomeActivity({ entries }: { entries: ActivityEntry[] }) {
  const colors = useColors();
  const ink = { color: colors.ink };
  return (
    <View style={[styles.band, { borderTopColor: colors.ink }]}>
      <Text accessibilityRole="header" style={[styles.heading, { color: colors.accentText }]}>
        SIGUIENDO Y AMIGOS
      </Text>
      {entries.length === 0 ? (
        <Text style={[styles.text, ink]}>
          Cuando sigas a alguien o tengas amigos, aquí verás lo que valoran y guardan.
        </Text>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.row}>
            {entries.map((entry) => {
              const href = activityHref(entry);
              return (
                <Text key={entry.id} style={[styles.text, ink]}>
                  <Link
                    href={`/usuario/${encodeURIComponent(entry.user.username)}`}
                    style={styles.name}
                  >
                    {entry.user.username.toUpperCase()}
                  </Link>{' '}
                  {href ? <Link href={href}>{activityText(entry)}</Link> : activityText(entry)}
                </Text>
              );
            })}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  band: {
    borderTopWidth: 2,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 28,
    flexWrap: 'wrap',
  },
  heading: { fontFamily: fonts.mono, fontSize: 13 },
  row: { flexDirection: 'row', gap: 36 },
  text: { fontFamily: fonts.mono, fontSize: 13 },
  name: { fontFamily: fonts.mono, fontWeight: '700' },
});
