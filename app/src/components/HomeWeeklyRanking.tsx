import { Link } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { itemHref, ratingLine } from '../features/home/format';
import type { WeeklyRanking } from '../services/home-api';
import { fonts, useColors } from '../theme';
import { CoverLink, Thumb } from './SearchResultList';

/**
 * HU-15 · Ranking semanal (RN-19): los 10 álbumes y las 10 canciones mejor valorados de los
 * últimos 7 días. Sale siempre en la página principal, bajo las recomendaciones (y en su lugar
 * mientras no hay datos para calcularlas, HU-12 · PA-12-02 y PA-12-03).
 */
export function HomeWeeklyRanking({ ranking }: { ranking: WeeklyRanking }) {
  const colors = useColors();
  const [tab, setTab] = useState<'albums' | 'songs'>('albums');
  const ink = { color: colors.ink };
  const items = ranking[tab];
  return (
    <View style={styles.box}>
      <View style={styles.headerRow}>
        <Text accessibilityRole="header" style={[styles.heading, { color: colors.accentText }]}>
          RANKING SEMANAL
        </Text>
        <View accessibilityRole="tablist" style={[styles.tabs, { borderColor: colors.ink }]}>
          {(
            [
              ['albums', 'ÁLBUMES'],
              ['songs', 'CANCIONES'],
            ] as const
          ).map(([key, label]) => {
            const active = tab === key;
            return (
              <Pressable
                key={key}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                onPress={() => setTab(key)}
                style={[styles.tab, active ? { backgroundColor: colors.ink } : null]}
              >
                <Text style={[styles.mono, { color: active ? colors.background : colors.ink }]}>
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={[styles.mono, ink, styles.right]}>ÚLTIMOS 7 DÍAS</Text>
      </View>
      {items.length === 0 ? (
        <Text style={[styles.empty, ink]}>
          Esta semana todavía no hay suficientes valoraciones para el ranking.
        </Text>
      ) : (
        <View style={[styles.list, { borderBottomColor: colors.ink }]}>
          {items.map((item, index) => (
            <View key={item.id} style={[styles.row, { borderTopColor: colors.ink }]}>
              <Text style={[styles.mono, ink, styles.position]}>
                {String(index + 1).padStart(2, '0')}
              </Text>
              <CoverLink href={itemHref(item)} label={item.title}>
                <Thumb url={item.coverUrl} label={item.title} />
              </CoverLink>
              <View style={styles.text}>
                <Link href={itemHref(item)} style={[styles.title, ink]}>
                  {item.title}
                </Link>
                <Text style={[styles.mono, ink]}>
                  {item.artists
                    .map((artist) => artist.name)
                    .join(', ')
                    .toUpperCase()}
                </Text>
              </View>
              <Text style={[styles.mono, ink]}>{ratingLine(item)}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 12 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 14, flexWrap: 'wrap' },
  heading: { fontFamily: fonts.mono, fontSize: 13 },
  tabs: { flexDirection: 'row', borderWidth: 1 },
  tab: { paddingHorizontal: 9, paddingVertical: 4 },
  right: { marginLeft: 'auto' },
  mono: { fontFamily: fonts.mono, fontSize: 11 },
  empty: { fontFamily: fonts.body, fontSize: 16 },
  list: { borderBottomWidth: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 8,
    borderTopWidth: 1,
  },
  position: { width: 22 },
  text: { flex: 1, gap: 2 },
  title: { fontFamily: fonts.bodyExtraBold, fontSize: 16 },
});
