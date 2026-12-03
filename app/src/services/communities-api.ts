// HU-14 · Crear una comunidad, y consultarlas. HU-29 · Editarla y HU-51 · Eliminarla.
// HU-30 · Unirse, HU-52 · Solicitar acceso, HU-54 · Responder solicitudes y HU-53 · Abandonar.
// HU-31 · Invitar, HU-55 · Nombrar administrador y HU-32 · Expulsar a un miembro.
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

/**
 * Cómo puedes entrar (RN-17): 'invited' tienes una invitación (HU-31), 'join' unirte (pública),
 * 'request' solicitar acceso, 'pending' solicitud enviada, 'banned' ya no puedes, o null si ya eres
 * miembro o no tienes sesión.
 */
export type CommunityEntry = 'invited' | 'join' | 'request' | 'pending' | 'banned' | null;

export type Community = CommunitySummary & {
  rules: string | null;
  createdAt: string;
  creator: { username: string } | null;
  entry?: CommunityEntry;
  /** Solo para sus administradores: cuántas solicitudes de acceso hay pendientes (HU-54). */
  pendingRequests?: number | null;
  /** HU-31 · Tu invitación pendiente a esta comunidad, para aceptarla o rechazarla. */
  invitationId?: string | null;
};

export type CommunityMember = {
  username: string;
  name: string;
  photoUrl: string | null;
  role: CommunityRole;
  joinedAt: string;
};

export type CommunityInvitation = {
  id: string;
  invitedAt: string;
  communityId: string;
  name: string;
  access: CommunityAccess;
  imageUrl: string | null;
};

export type AccessRequest = {
  id: string;
  createdAt: string;
  username: string;
  name: string;
  photoUrl: string | null;
  /** Veces que le han expulsado de esta comunidad (RN-17). */
  expulsions: number;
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

/** HU-30 · PA-30-01: en una comunidad pública pasas a ser miembro al momento. */
export function joinCommunity(token: string, id: string, fetchFn: typeof fetch = fetch) {
  return send<{ role: 'member' }>(`${communityPath(id)}/join`, { method: 'POST' }, token, fetchFn);
}

/** HU-52 · PA-52-01: la solicitud llega a sus administradores. */
export function requestCommunityAccess(token: string, id: string, fetchFn: typeof fetch = fetch) {
  return send<{ entry: 'pending' }>(
    `${communityPath(id)}/requests`,
    { method: 'POST' },
    token,
    fetchFn,
  );
}

/** HU-54 · Las solicitudes pendientes (solo sus administradores). */
export function getCommunityRequests(token: string, id: string, fetchFn: typeof fetch = fetch) {
  return send<{ items: AccessRequest[] }>(
    `${communityPath(id)}/requests`,
    { method: 'GET' },
    token,
    fetchFn,
  );
}

/** HU-54 · PA-54-01 y PA-54-02: la acepta o la rechaza; quien la pidió recibe un aviso. */
export function answerCommunityRequest(
  token: string,
  id: string,
  requestId: string,
  accept: boolean,
  fetchFn: typeof fetch = fetch,
) {
  return send<{ status: 'accepted' | 'rejected' }>(
    `${communityPath(id)}/requests/${encodeURIComponent(requestId)}/${accept ? 'accept' : 'reject'}`,
    { method: 'POST' },
    token,
    fetchFn,
  );
}

/** HU-53 · Dejas la comunidad (el único administrador no puede, RN-04). */
export function leaveCommunity(token: string, id: string, fetchFn: typeof fetch = fetch) {
  return send<{ left: true }>(`${communityPath(id)}/leave`, { method: 'POST' }, token, fetchFn);
}

const memberPath = (id: string, username: string) =>
  `${communityPath(id)}/members/${encodeURIComponent(username)}`;
const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

/** Sus miembros con su rol (en una privada, solo para sus miembros). */
export function getCommunityMembers(id: string, token?: string, fetchFn: typeof fetch = fetch) {
  return send<{ items: CommunityMember[] }>(
    `${communityPath(id)}/members`,
    { method: 'GET' },
    token,
    fetchFn,
  );
}

/** HU-31 · PA-31-01: le llega una invitación que puede aceptar o rechazar. */
export function inviteToCommunity(
  token: string,
  id: string,
  username: string,
  fetchFn: typeof fetch = fetch,
) {
  return send<{ invited: true }>(
    `${communityPath(id)}/invitations`,
    json('POST', { username }),
    token,
    fetchFn,
  );
}

/** HU-31 · Tus invitaciones pendientes. */
export function getMyCommunityInvitations(token: string, fetchFn: typeof fetch = fetch) {
  return send<{ items: CommunityInvitation[] }>(
    '/me/community-invitations',
    { method: 'GET' },
    token,
    fetchFn,
  );
}

/** HU-31 · La aceptas (pasas a ser miembro) o la rechazas. */
export function answerCommunityInvitation(
  token: string,
  invitationId: string,
  accept: boolean,
  fetchFn: typeof fetch = fetch,
) {
  return send<{ communityId: string }>(
    `/me/community-invitations/${encodeURIComponent(invitationId)}/${accept ? 'accept' : 'reject'}`,
    { method: 'POST' },
    token,
    fetchFn,
  );
}

/** HU-55 · Nombra administrador a un miembro, o le quita el rol (solo el principal). */
export function setCommunityAdmin(
  token: string,
  id: string,
  username: string,
  makeAdmin: boolean,
  fetchFn: typeof fetch = fetch,
) {
  return send<{ role: CommunityRole }>(
    `${memberPath(id, username)}/admin`,
    { method: makeAdmin ? 'PUT' : 'DELETE' },
    token,
    fetchFn,
  );
}

/** HU-32 · PA-32-01: lo expulsa indicando el motivo; recibe un aviso. */
export function expelFromCommunity(
  token: string,
  id: string,
  username: string,
  reason: string,
  fetchFn: typeof fetch = fetch,
) {
  return send<{ expelled: true }>(
    `${memberPath(id, username)}/expel`,
    json('POST', { reason }),
    token,
    fetchFn,
  );
}
