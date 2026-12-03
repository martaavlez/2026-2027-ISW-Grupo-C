// HU-33 · Publicar en una comunidad, HU-38 · Denunciar una publicación y HU-39 · Moderar.
// Quien actúa lo saca la API del token.
import { API_URL } from './api-url';
import type { Album, ArtistRef, FieldErrors, ItemKind, NextPage, Page } from './api';
import type { ReportReason } from './reports-api';

const CONNECTION_ERROR = 'No se ha podido conectar con Hertz. Inténtalo de nuevo en un momento.';
const LOAD_ERROR = 'No se ha podido cargar. Inténtalo de nuevo en un momento.';

export type CommunityPost = {
  id: string;
  body: string | null;
  createdAt: string;
  author: { username: string; name: string; photoUrl: string | null };
  isMine: boolean;
  /** Si quien mira ya la ha denunciado (RN-18). */
  reported: boolean;
  item: {
    kind: ItemKind;
    id: string;
    title: string;
    coverUrl: string | null;
    artists: ArtistRef[];
  } | null;
};

export type PostPage = Page<CommunityPost> &
  NextPage<CommunityPost> & { canPost: boolean; canModerate: boolean };

export type PostReport = {
  id: string;
  reason: ReportReason;
  comment: string | null;
  createdAt: string;
  reporter: string;
  postId: string;
  body: string | null;
  author: string;
  itemTitle: string | null;
};

export type PostResult<T> =
  | { ok: true; data: T }
  | { ok: false; errors: FieldErrors; needsLogin: boolean; notFound: boolean };

async function send<T>(
  path: string,
  init: RequestInit,
  token: string | undefined,
  fetchFn: typeof fetch,
): Promise<PostResult<T>> {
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

const base = (id: string) => `/communities/${encodeURIComponent(id)}`;
const json = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

export type NewPost = { body: string; item?: { kind: ItemKind; id: string } };
export type PostItemPreview = {
  kind: ItemKind;
  id: string;
  title: string;
  albumType?: Album['type'];
};

/** Las publicaciones, de la más reciente a la más antigua (en una privada, solo sus miembros). */
export function getPosts(id: string, token?: string, offset = 0, fetchFn: typeof fetch = fetch) {
  return send<PostPage>(`${base(id)}/posts?offset=${offset}`, { method: 'GET' }, token, fetchFn);
}

/** HU-33 · PA-33-01: publica un mensaje, con una canción o un álbum si quieres. */
export function createPost(
  token: string,
  id: string,
  post: NewPost,
  fetchFn: typeof fetch = fetch,
) {
  const body: Record<string, string> = { body: post.body };
  if (post.item) {
    body.kind = post.item.kind;
    body.itemId = post.item.id;
  }
  return send<{ id: string }>(`${base(id)}/posts`, json(body), token, fetchFn);
}

/** HU-33 · PA-33-02: la elimina (la tuya, o cualquiera si eres administrador). */
export function deletePost(
  token: string,
  id: string,
  postId: string,
  fetchFn: typeof fetch = fetch,
) {
  return send<{ deleted: true }>(
    `${base(id)}/posts/${encodeURIComponent(postId)}`,
    { method: 'DELETE' },
    token,
    fetchFn,
  );
}

/** HU-38 · PA-38-01: la denuncias con un motivo; llega a sus administradores. */
export function reportPost(
  token: string,
  id: string,
  postId: string,
  report: { reason: ReportReason; comment: string },
  fetchFn: typeof fetch = fetch,
) {
  return send<{ status: 'pending' }>(
    `${base(id)}/posts/${encodeURIComponent(postId)}/report`,
    json(report),
    token,
    fetchFn,
  );
}

/** HU-39 · PA-39-01: las denuncias pendientes (solo sus administradores). */
export function getPostReports(token: string, id: string, fetchFn: typeof fetch = fetch) {
  return send<{ items: PostReport[] }>(`${base(id)}/reports`, { method: 'GET' }, token, fetchFn);
}

/** HU-39 · PA-39-02 (eliminar la publicación) o PA-39-03 (rechazar la denuncia). */
export function resolvePostReport(
  token: string,
  id: string,
  reportId: string,
  accept: boolean,
  fetchFn: typeof fetch = fetch,
) {
  return send<{ status: 'accepted' | 'rejected' }>(
    `${base(id)}/reports/${encodeURIComponent(reportId)}/${accept ? 'accept' : 'reject'}`,
    { method: 'POST' },
    token,
    fetchFn,
  );
}
