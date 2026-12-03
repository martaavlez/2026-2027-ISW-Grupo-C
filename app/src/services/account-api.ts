// HU-19 · Eliminar mi cuenta. Quien la elimina sale del token; la contraseña confirma que es él.
import { API_URL } from './api-url';
import type { FieldErrors } from './api';

const CONNECTION_ERROR = 'No se ha podido conectar con Hertz. Inténtalo de nuevo en un momento.';

export type DeleteAccountResult =
  { ok: true } | { ok: false; errors: FieldErrors; needsLogin: boolean };

export async function deleteMyAccount(
  token: string,
  password: string,
  fetchFn: typeof fetch = fetch,
): Promise<DeleteAccountResult> {
  try {
    const response = await fetchFn(`${API_URL}/me`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ password }),
    });
    if (response.ok) return { ok: true };
    const body = await response.json();
    return {
      ok: false,
      errors: body.errors ?? { form: body.error ?? CONNECTION_ERROR },
      needsLogin: response.status === 401,
    };
  } catch {
    return { ok: false, errors: { form: CONNECTION_ERROR }, needsLogin: false };
  }
}
