// HU-60 · Elegir mi compañero. Quién lo cambia lo saca la API del token.
import { API_URL } from './api-url';
import type { Companion } from '../components/worms';

const CONNECTION_ERROR = 'No se ha podido conectar con Hertz. Inténtalo de nuevo en un momento.';
const SAVE_ERROR = 'No se ha podido guardar. Inténtalo de nuevo en un momento.';

export type CompanionResult =
  { ok: true; data: { companion: Companion } } | { ok: false; error: string; needsLogin: boolean };

/** Guarda el gusanillo que te acompaña en el perfil; lo verá todo el que entre en él. */
export async function updateCompanion(
  token: string,
  companion: Companion,
  fetchFn: typeof fetch = fetch,
): Promise<CompanionResult> {
  try {
    const response = await fetchFn(`${API_URL}/me/companion`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ companion }),
    });
    const body = await response.json();
    if (response.ok) return { ok: true, data: body };
    return {
      ok: false,
      error: body.errors?.companion ?? body.error ?? SAVE_ERROR,
      needsLogin: response.status === 401,
    };
  } catch {
    return { ok: false, error: CONNECTION_ERROR, needsLogin: false };
  }
}
