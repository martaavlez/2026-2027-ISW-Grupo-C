// HU-27 · Seguir un tablero público. Quien sigue lo saca la API del token.
import { API_URL } from './api-url';
import type { NextPage, Page } from './api';

const CONNECTION_ERROR = 'No se ha podido conectar con Hertz. Inténtalo de nuevo en un momento.';
const LOAD_ERROR = 'No se ha podido cargar. Inténtalo de nuevo en un momento.';

export type BoardFollowState = { following: boolean; followersCount: number };
export type FollowedBoard = {
  id: string;
  name: string;
  username: string;
  ownerName: string;
  itemsCount: number;
  coverUrl: string | null;
};
export type BoardFollowResult<T> =
  { ok: true; data: T } | { ok: false; error: string; needsLogin: boolean };

async function call<T>(
  method: string,
  path: string,
  token: string,
  fetchFn: typeof fetch,
): Promise<BoardFollowResult<T>> {
  try {
    const response = await fetchFn(`${API_URL}${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}` },
    });
    const body = await response.json();
    if (response.ok) return { ok: true, data: body as T };
    return {
      ok: false,
      error: body.errors?.form ?? body.error ?? LOAD_ERROR,
      needsLogin: response.status === 401,
    };
  } catch {
    return { ok: false, error: CONNECTION_ERROR, needsLogin: false };
  }
}

const followPath = (boardId: string) => `/boards/${encodeURIComponent(boardId)}/follow`;

/** PA-27-01 · Sigues el tablero. Solo los públicos de otras personas (RN-15). */
export function followBoard(boardId: string, token: string, fetchFn: typeof fetch = fetch) {
  return call<BoardFollowState>('PUT', followPath(boardId), token, fetchFn);
}

/** Dejas de seguirlo. */
export function unfollowBoard(boardId: string, token: string, fetchFn: typeof fetch = fetch) {
  return call<BoardFollowState>('DELETE', followPath(boardId), token, fetchFn);
}

/** PA-27-01 · Los tableros que sigues, por partes. */
export function getFollowedBoards(token: string, offset = 0, fetchFn: typeof fetch = fetch) {
  return call<Page<FollowedBoard> & NextPage<FollowedBoard>>(
    'GET',
    `/me/followed-boards?offset=${offset}`,
    token,
    fetchFn,
  );
}
