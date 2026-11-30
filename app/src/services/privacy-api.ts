// HU-43 · Configurar la privacidad de mi cuenta. Quién la cambia lo saca la API del token.
import { API_URL } from './api-url';
import type { Privacy } from './api';

const CONNECTION_ERROR = 'No se ha podido conectar con Hertz. Inténtalo de nuevo en un momento.';
const LOAD_ERROR = 'No se ha podido cargar. Inténtalo de nuevo en un momento.';

export type PrivacySettings = { defaultContentPrivacy: Privacy; favoritesVisibility: Privacy };
export type PrivacyResult =
  { ok: true; data: PrivacySettings } | { ok: false; error: string; needsLogin: boolean };

async function call(
  init: RequestInit,
  token: string,
  fetchFn: typeof fetch,
): Promise<PrivacyResult> {
  try {
    const response = await fetchFn(`${API_URL}/me/privacy`, {
      ...init,
      headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` },
    });
    const body = await response.json();
    if (response.ok) return { ok: true, data: body as PrivacySettings };
    const error = body.errors ? String(Object.values(body.errors)[0]) : (body.error ?? LOAD_ERROR);
    return { ok: false, error, needsLogin: response.status === 401 };
  } catch {
    return { ok: false, error: CONNECTION_ERROR, needsLogin: false };
  }
}

export function getMyPrivacy(token: string, fetchFn: typeof fetch = fetch) {
  return call({ method: 'GET' }, token, fetchFn);
}

/** PA-43-01 y 02: cambia el nivel por defecto o quién ve tus favoritos. */
export function updateMyPrivacy(
  token: string,
  changes: Partial<PrivacySettings>,
  fetchFn: typeof fetch = fetch,
) {
  return call(
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(changes),
    },
    token,
    fetchFn,
  );
}
