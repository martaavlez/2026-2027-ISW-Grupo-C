// HU-14 · Crear una comunidad, y consultarlas. HU-29 · Editarla y HU-51 · Eliminarla.
// Quien actúa lo saca la API del token.
import { API_URL } from './api-url';
import type { FieldErrors } from './api';

const CONNECTION_ERROR = 'No se ha podido conectar con Hertz. Inténtalo de nuevo en un momento.';
const LOAD_ERROR = 'No se ha podido cargar. Inténtalo de nuevo en un momento.';

export type CommunityAccess = 'public' | 'private';
export type CommunityRole = 'member' | 'admin' | 'main_admin';

export type CommunitySummary = {
  id: string;
  name: string;
  description: string;
  access: CommunityAccess;
  imageUrl: string | null;
  membersCount: number;
  /** Tu papel en ella, o null si no eres miembro. */
  myRole: CommunityRole | null;
};

export type Community = CommunitySummary & {
  rules: string | null;
  createdAt: string;
  creator: { username: string } | null;
};

export type CommunityForm = {
  name: string;
  description: string;
  rules: string;
  access: CommunityAccess;
};

export type CommunityResult<T> =
  | { ok: true; data: T }
  | { ok: false; errors: FieldErrors; needsLogin: boolean; notFound: boolean };

async function send<T>(
  path: string,
  init: RequestInit,
  token: string | undefined,
  fetchFn: typeof fetch,
): Promise<CommunityResult<T>> {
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

const communityPath = (id: string) => `/communities/${encodeURIComponent(id)}`;

/** PA-14-01: la crea y quien la crea pasa a ser su administrador. PA-14-02: nombre único. */
export function createCommunity(token: string, form: CommunityForm, fetchFn: typeof fetch = fetch) {
  return send<{ id: string }>(
    '/communities',
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) },
    token,
    fetchFn,
  );
}

/** La imagen de la comunidad, como imagen JPEG, PNG o WebP de 1 MB como máximo. */
export function uploadCommunityImage(
  token: string,
  id: string,
  image: Blob,
  fetchFn: typeof fetch = fetch,
) {
  return send<{ imageUrl: string }>(
    `${communityPath(id)}/image`,
    { method: 'PUT', headers: { 'Content-Type': image.type }, body: image },
    token,
    fetchFn,
  );
}

export function getCommunity(id: string, token?: string, fetchFn: typeof fetch = fetch) {
  return send<Community>(communityPath(id), { method: 'GET' }, token, fetchFn);
}

export function getCommunities(token?: string, offset = 0, fetchFn: typeof fetch = fetch) {
  return send<{ total: number; items: CommunitySummary[]; offset: number; pageSize: number }>(
    `/communities?offset=${offset}`,
    { method: 'GET' },
    token,
    fetchFn,
  );
}

export function getMyCommunities(token: string, fetchFn: typeof fetch = fetch) {
  return send<{ items: CommunitySummary[] }>('/me/communities', { method: 'GET' }, token, fetchFn);
}

export type CommunityChanges = Partial<{
  name: string;
  description: string;
  rules: string;
  access: CommunityAccess;
}>;

/** HU-29 · PA-29-01: cambia su información. Solo sus administradores (RN-13). */
export function updateCommunity(
  token: string,
  id: string,
  changes: CommunityChanges,
  fetchFn: typeof fetch = fetch,
) {
  return send<Community>(
    communityPath(id),
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(changes),
    },
    token,
    fetchFn,
  );
}

/** HU-51 · PA-51-01: la elimina con sus publicaciones; sus miembros reciben un aviso. */
export function deleteCommunity(token: string, id: string, fetchFn: typeof fetch = fetch) {
  return send<{ deleted: true }>(communityPath(id), { method: 'DELETE' }, token, fetchFn);
}
