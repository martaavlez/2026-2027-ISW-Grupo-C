// Panel del administrador de la plataforma (HU-13, HU-37, HU-40 y HU-57). La API comprueba que
// quien llama es administrador.
import { API_URL } from './api-url';
import type { FieldErrors } from './api';

const CONNECTION_ERROR = 'No se ha podido conectar con Hertz. Inténtalo de nuevo en un momento.';
const LOAD_ERROR = 'No se ha podido cargar. Inténtalo de nuevo en un momento.';

export type AdminResult<T> =
  | { ok: true; data: T }
  | { ok: false; errors: FieldErrors; needsLogin: boolean; forbidden: boolean; notFound: boolean };

export type AdminAction = {
  action: string;
  at: string;
  admin: string | null;
  subject: string | null;
  subjectUser: string | null;
};

export type ImportRun = {
  id: string;
  kind: 'initial' | 'daily';
  status: 'running' | 'success' | 'failed';
  startedAt: string;
  finishedAt: string | null;
  added: number;
  updated: number;
  skipped: number;
  error: string | null;
};

export type AdminSummary = {
  pendingReports: number;
  suspendedUsers: number;
  withdrawnReviews: number;
  excludedItems: number;
  albums: number;
  songs: number;
  artists: number;
  recent: AdminAction[];
  lastImport: ImportRun | null;
};

export type ReportReason = 'offensive' | 'spam' | 'inappropriate' | 'other';

export type AdminReport = {
  id: string;
  reason: ReportReason;
  comment: string | null;
  status: 'pending' | 'accepted' | 'rejected';
  createdAt: string;
  resolvedAt: string | null;
  reporter: string;
  resolvedBy: string | null;
  reviewId: string;
  rating: number;
  body: string | null;
  reviewStatus: 'visible' | 'withdrawn';
  author: string;
  authorStatus: 'active' | 'suspended';
  kind: 'album' | 'song';
  itemId: string;
  itemTitle: string;
  reportsOnReview: number;
};

export type AdminUser = {
  username: string;
  name: string;
  photoUrl: string | null;
  status: 'active' | 'suspended';
  suspensionReason: string | null;
  createdAt: string;
  withdrawnReviews: number;
  reportsReceived: number;
};

export type CatalogKind = 'album' | 'song' | 'artist';

export type ItemImpact = {
  name: string;
  songs: number;
  reviews: number;
  favorites: number;
  boardItems: number;
};

export type Exclusion = {
  kind: CatalogKind;
  externalId: string;
  excludedAt: string;
  admin: string | null;
};

async function send<T>(
  path: string,
  token: string,
  init: RequestInit = { method: 'GET' },
  fetchFn: typeof fetch = fetch,
): Promise<AdminResult<T>> {
  const headers: Record<string, string> = {
    ...(init.headers as Record<string, string>),
    Authorization: `Bearer ${token}`,
  };
  try {
    const response = await fetchFn(`${API_URL}${path}`, { ...init, headers });
    const body = await response.json();
    if (response.ok) return { ok: true, data: body as T };
    return {
      ok: false,
      errors: body.errors ?? { form: body.error ?? LOAD_ERROR },
      needsLogin: response.status === 401,
      forbidden: response.status === 403,
      notFound: response.status === 404,
    };
  } catch {
    return {
      ok: false,
      errors: { form: CONNECTION_ERROR },
      needsLogin: false,
      forbidden: false,
      notFound: false,
    };
  }
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});
const at = (value: string) => encodeURIComponent(value);

export const getAdminSummary = (token: string, fetchFn?: typeof fetch) =>
  send<AdminSummary>('/admin/summary', token, undefined, fetchFn);

export const getAdminReports = (
  token: string,
  state: 'pending' | 'resolved',
  fetchFn?: typeof fetch,
) => send<{ items: AdminReport[] }>(`/admin/reports?state=${state}`, token, undefined, fetchFn);

export const resolveAdminReport = (
  token: string,
  id: string,
  decision: 'accept' | 'reject',
  fetchFn?: typeof fetch,
) =>
  send<{ status: string; resolved: number }>(
    `/admin/reports/${at(id)}/${decision}`,
    token,
    { method: 'POST' },
    fetchFn,
  );

export const getAdminUsers = (
  token: string,
  search: string,
  onlySuspended: boolean,
  fetchFn?: typeof fetch,
) =>
  send<{ items: AdminUser[] }>(
    `/admin/users?q=${at(search)}${onlySuspended ? '&suspended=true' : ''}`,
    token,
    undefined,
    fetchFn,
  );

export const suspendUser = (
  token: string,
  username: string,
  reason: string,
  fetchFn?: typeof fetch,
) =>
  send<Pick<AdminUser, 'username' | 'status' | 'suspensionReason'>>(
    `/admin/users/${at(username)}/suspend`,
    token,
    json('POST', { reason }),
    fetchFn,
  );

export const liftSuspension = (token: string, username: string, fetchFn?: typeof fetch) =>
  send<Pick<AdminUser, 'username' | 'status' | 'suspensionReason'>>(
    `/admin/users/${at(username)}/suspend`,
    token,
    { method: 'DELETE' },
    fetchFn,
  );

export const getItemImpact = (
  token: string,
  kind: CatalogKind,
  id: string,
  fetchFn?: typeof fetch,
) => send<ItemImpact>(`/admin/catalog/${kind}/${at(id)}/impact`, token, undefined, fetchFn);

export const updateCatalogItem = (
  token: string,
  kind: CatalogKind,
  id: string,
  values: Record<string, string | number | null>,
  fetchFn?: typeof fetch,
) =>
  send<{ updated: true }>(
    `/admin/catalog/${kind}/${at(id)}`,
    token,
    json('PATCH', values),
    fetchFn,
  );

export const removeCatalogItem = (
  token: string,
  kind: CatalogKind,
  id: string,
  fetchFn?: typeof fetch,
) =>
  send<{ removed: true }>(`/admin/catalog/${kind}/${at(id)}`, token, { method: 'DELETE' }, fetchFn);

export const getExclusions = (token: string, fetchFn?: typeof fetch) =>
  send<{ items: Exclusion[] }>('/admin/exclusions', token, undefined, fetchFn);

export const getImports = (token: string, fetchFn?: typeof fetch) =>
  send<{ items: ImportRun[] }>('/admin/imports', token, undefined, fetchFn);
