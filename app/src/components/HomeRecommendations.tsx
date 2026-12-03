import { Link } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { itemDetail, itemHref, tasteLine } from '../features/home/format';
import type { HomeItem } from '../services/home-api';
import { fonts, useColors } from '../theme';
import { CoverLink, Thumb } from './SearchResultList';

/**
 * HU-12 · «Para ti» (diseño HertzInicio): canciones y álbumes elegidos según tu perfil de gustos,
 * en la misma proporción de géneros que lo que te gusta (PA-12-01).
 */
export function HomeRecommendations({
  taste,
  items,
}: {
  taste: { genre: string; percent: number }[];
  items: HomeItem[];
}) {
  const colors = useColors();
  const ink = { color: colors.ink };
  return (
    <View style={styles.box}>
      <Text accessibilityRole="header" style={[styles.heading, ink]}>
        PARA TI · SEGÚN TUS GUSTOS: {tasteLine(taste)}
      </Text>
      <View style={styles.grid}>
        {items.map((item) => (
          <View key={`${item.kind}-${item.id}`} style={styles.card}>
            <CoverLink href={itemHref(item)} label={item.title}>
              <Thumb url={item.coverUrl} label={item.title} />
            </CoverLink>
            <View style={styles.text}>
              <Link href={itemHref(item)} style={[styles.title, ink]}>
                {item.title}
              </Link>
              <Text style={[styles.mono, ink]}>{itemDetail(item)}</Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 14 },
  heading: { fontFamily: fonts.mono, fontSize: 13 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 18 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 10, width: 260 },
  text: { flexShrink: 1, gap: 2 },
  title: { fontFamily: fonts.bodyExtraBold, fontSize: 16 },
  mono: { fontFamily: fonts.mono, fontSize: 11 },
});
