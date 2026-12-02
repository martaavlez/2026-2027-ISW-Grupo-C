// Textos de la página principal (HU-12 y HU-28).
import { albumTypeLabel, formatCount, formatRating, stars } from '../catalog/format';
import type { ActivityEntry, HomeItem } from '../../services/home-api';

export function itemHref(item: { kind: 'album' | 'song' | 'artist'; id: string }): string {
  if (item.kind === 'song') return `/cancion/${item.id}`;
  if (item.kind === 'artist') return `/artista/${item.id}`;
  return `/album/${item.id}`;
}

/** «ÁLBUM · NORA ECO» o «CANCIÓN · LOS FAROS». */
export function itemDetail(item: HomeItem): string {
  const kind = item.kind === 'song' ? 'Canción' : albumTypeLabel(item.albumType);
  const artists = item.artists.map((artist) => artist.name).join(', ');
  return [kind, artists].filter(Boolean).join(' · ').toUpperCase();
}

/** «★ 4,8 · 212» (media y número de valoraciones). */
export function ratingLine(item: HomeItem): string {
  return `★ ${formatRating(item.averageRating)} · ${formatCount(item.ratingCount)}`;
}

/** «60 % POP · 40 % ROCK». */
export function tasteLine(taste: { genre: string; percent: number }[]): string {
  return taste.map(({ genre, percent }) => `${percent} % ${genre}`.toUpperCase()).join(' · ');
}

/** Lo que hizo, sin el nombre: «reseñó Neon Tides ★★★★★». */
export function activityText(entry: ActivityEntry): string {
  const title = entry.item?.title ?? '';
  switch (entry.type) {
    case 'review':
      return `reseñó ${title}${entry.rating ? ` ${stars(entry.rating)}` : ''}`;
    case 'favorite':
      return `marcó como favorito ${title}`;
    case 'board_created':
      return `creó el tablero «${entry.board?.name ?? ''}»`;
    case 'board_item_added':
      return `añadió ${title} a «${entry.board?.name ?? ''}»`;
    default:
      return `creó su ranking de ${title}`;
  }
}

/** A dónde lleva cada actividad: el tablero si va de tableros; si no, la ficha. */
export function activityHref(entry: ActivityEntry): string | undefined {
  if (entry.type === 'board_created' && entry.board) return `/tablero/${entry.board.id}`;
  if (entry.item) return itemHref(entry.item);
  return entry.board ? `/tablero/${entry.board.id}` : undefined;
}
