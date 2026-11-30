// HU-36 · Denunciar una reseña. Quien denuncia lo saca la API del token.
import { API_URL } from './api-url';
import type { FieldErrors } from './api';

const CONNECTION_ERROR = 'No se ha podido conectar con Hertz. Inténtalo de nuevo en un momento.';
const SEND_ERROR = 'No se ha podido enviar la denuncia. Inténtalo de nuevo en un momento.';

export type ReportReason = 'offensive' | 'spam' | 'inappropriate' | 'other';
export type ReportResult =
  { ok: true } | { ok: false; errors: FieldErrors; needsLogin: boolean; alreadyReported: boolean };

/** PA-36-01: queda pendiente de revisión. PA-36-02: si ya la habías denunciado, se avisa. */
export async function reportReview(
  token: string,
  reviewId: string,
  report: { reason: ReportReason; comment: string },
  fetchFn: typeof fetch = fetch,
): Promise<ReportResult> {
  try {
    const response = await fetchFn(`${API_URL}/reviews/${encodeURIComponent(reviewId)}/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(report),
    });
    if (response.ok) return { ok: true };
    const body = await response.json();
    return {
      ok: false,
      errors: body.errors ?? { form: body.error ?? SEND_ERROR },
      needsLogin: response.status === 401,
      alreadyReported: response.status === 409,
    };
  } catch {
    return {
      ok: false,
      errors: { form: CONNECTION_ERROR },
      needsLogin: false,
      alreadyReported: false,
    };
  }
}
