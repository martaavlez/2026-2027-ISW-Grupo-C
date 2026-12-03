// HU-15 · Ranking semanal y HU-44 · Ranking personal de un álbum. Quien actúa lo saca la API del
// token.
import { API_URL } from './api-url';
import type { FieldErrors, Privacy } from './api';
import type { WeeklyRanking } from './home-api';

const CONNECTION_ERROR = 'No se ha podido conectar con Hertz. Inténtalo de nuevo en un momento.';
const LOAD_ERROR = 'No se ha podido cargar. Inténtalo de nuevo en un momento.';

export type PersonalRanking = {
  id: string;
  privacy: Privacy;
  createdAt: string;
  updatedAt: string | null;
  username: string;
  name: string;
  photoUrl: string | null;
  /** En orden: la primera es su número 1. */
  songs: { id: string; title: string }[];
};

export type AlbumRankings = {
  /** RN-25: un álbum con menos de 3 canciones no puede tener rankings. */
  canCreate: boolean;
  minSongs: number;
  mine: PersonalRanking | null;
  items: PersonalRanking[];
};

/** En la pestaña Reseñas del perfil. */
export type ProfileRanking = {
  id: string;
  privacy: Privacy;
  createdAt: string;
  albumId: string;
  albumTitle: string;
  coverUrl: string | null;
  songs: { id: string; title: string }[];
};

export type RankingResult<T> =
  | { ok: true; data: T }
  | { ok: false; errors: FieldErrors; needsLogin: boolean; notFound: boolean };

async function send<T>(
  path: string,
  init: RequestInit,
  token: string | undefined,
  fetchFn: typeof fetch,
): Promise<RankingResult<T>> {
  const headers: Record<string, string> = { ...(init.headers as Record<string, string>) };
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    const response = await fetchFn(`${API_URL}${path}`, { ...init, headers });
    const body = await response.json();
    if (response.ok) return { ok: true, data: body as T };
    return {
      ok: false,
      errors: body.errors ?? { form: body.error ?? LOAD_ERROR },
      needsLogin: response.status === 401,
      notFound: response.status === 404,
    };
  } catch {
    return { ok: false, errors: { form: CONNECTION_ERROR }, needsLogin: false, notFound: false };
  }
}

const album = (id: string) => `/albums/${encodeURIComponent(id)}`;

/** HU-15 · Las 10 canciones y los 10 álbumes mejor valorados de los últimos 7 días (RN-19). */
export function getWeeklyRanking(fetchFn: typeof fetch = fetch) {
  return send<WeeklyRanking>('/rankings/weekly', { method: 'GET' }, undefined, fetchFn);
}

/** HU-44 · El tuyo y los de los demás que puedes ver (RN-08). */
export function getAlbumRankings(id: string, token?: string, fetchFn: typeof fetch = fetch) {
  return send<AlbumRankings>(`${album(id)}/rankings`, { method: 'GET' }, token, fetchFn);
}

/** HU-44 · Crea o cambia tu ranking con las canciones en ese orden. */
export function saveRanking(
  token: string,
  id: string,
  ranking: { songIds: string[]; privacy?: Privacy },
  fetchFn: typeof fetch = fetch,
) {
  return send<{ created: boolean; ranking: PersonalRanking }>(
    `${album(id)}/ranking`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(ranking),
    },
    token,
    fetchFn,
  );
}

/** HU-44 · PA-44-07: lo elimina. */
export function deleteRanking(token: string, id: string, fetchFn: typeof fetch = fetch) {
  return send<{ removed: true }>(`${album(id)}/ranking`, { method: 'DELETE' }, token, fetchFn);
}
