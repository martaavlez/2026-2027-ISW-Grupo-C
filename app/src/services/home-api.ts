// HU-12 · Recomendaciones y HU-28 · Actividad de mis seguidos y amigos, para la página principal.
// Quién mira lo saca la API del token.
import { API_URL } from './api-url';
import type { Album, ArtistRef, NextPage, Page } from './api';

const CONNECTION_ERROR = 'No se ha podido conectar con Hertz. Inténtalo de nuevo en un momento.';
const LOAD_ERROR = 'No se ha podido cargar. Inténtalo de nuevo en un momento.';

export type HomeItem = {
  kind: 'album' | 'song';
  id: string;
  title: string;
  coverUrl: string | null;
  albumType: Album['type'];
  averageRating: number | null;
  ratingCount: number;
  artists: ArtistRef[];
  genre?: string | null;
};

export type WeeklyRanking = { albums: HomeItem[]; songs: HomeItem[] };

export type Recommendations =
  | { mode: 'recommendations'; taste: { genre: string; percent: number }[]; items: HomeItem[] }
  | {
      mode: 'ranking';
      /** noTaste: aún no hay favoritos ni notas de 4 o más; nothingNew: ya conoce todo lo que encaja. */
      reason: 'noTaste' | 'nothingNew';
      ranking: WeeklyRanking;
    };

export type ActivityEntry = {
  id: string;
  type: 'review' | 'favorite' | 'board_created' | 'board_item_added' | 'personal_ranking';
  createdAt: string;
  user: { username: string; name: string; photoUrl: string | null };
  item: { kind: 'song' | 'album' | 'artist'; id: string; title: string } | null;
  board: { id: string; name: string } | null;
  rating: number | null;
};

export type HomeResult<T> =
  { ok: true; data: T } | { ok: false; error: string; needsLogin: boolean };

async function get<T>(path: string, token: string, fetchFn: typeof fetch): Promise<HomeResult<T>> {
  try {
    const response = await fetchFn(`${API_URL}${path}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const body = await response.json();
    if (response.ok) return { ok: true, data: body as T };
    return { ok: false, error: body.error ?? LOAD_ERROR, needsLogin: response.status === 401 };
  } catch {
    return { ok: false, error: CONNECTION_ERROR, needsLogin: false };
  }
}

/** HU-12 · Tus recomendaciones o, si aún no hay datos para calcularlas, el ranking semanal. */
export function getRecommendations(token: string, fetchFn: typeof fetch = fetch) {
  return get<Recommendations>('/me/recommendations', token, fetchFn);
}

/** HU-28 · Lo último de quien sigues y de tus amigos, por partes. */
export function getActivity(token: string, offset = 0, fetchFn: typeof fetch = fetch) {
  return get<Page<ActivityEntry> & NextPage<ActivityEntry>>(
    `/me/activity?offset=${offset}`,
    token,
    fetchFn,
  );
}
