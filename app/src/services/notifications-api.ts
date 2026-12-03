// HU-11 · Avisos en la web (la campana). Quién los recibe lo saca la API del token.
import { API_URL } from './api-url';
import type { NextPage, Page } from './api';

const CONNECTION_ERROR = 'No se ha podido conectar con Hertz. Inténtalo de nuevo en un momento.';
const LOAD_ERROR = 'No se ha podido cargar. Inténtalo de nuevo en un momento.';

export type NotificationType =
  | 'new_follower'
  | 'friend_request'
  | 'friend_accepted'
  | 'community_invitation'
  | 'access_request'
  | 'access_response'
  | 'community_deleted'
  | 'community_expulsion'
  | 'board_updated'
  | 'community_report'
  | 'report_resolved'
  | 'post_removed';

export type AppNotification = {
  id: string;
  type: NotificationType;
  createdAt: string;
  read: boolean;
  user: { username: string; name: string; photoUrl: string | null } | null;
  board: { id: string; name: string; owner: string } | null;
  community: { id: string; name: string } | null;
  requestStatus: 'pending' | 'accepted' | 'rejected' | null;
  invitationId: string | null;
  reason: string | null;
};

export type NotificationResult<T> =
  { ok: true; data: T } | { ok: false; error: string; needsLogin: boolean };

async function call<T>(
  method: string,
  path: string,
  token: string,
  fetchFn: typeof fetch,
): Promise<NotificationResult<T>> {
  try {
    const response = await fetchFn(`${API_URL}${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}` },
    });
    const body = await response.json();
    if (response.ok) return { ok: true, data: body as T };
    return { ok: false, error: body.error ?? LOAD_ERROR, needsLogin: response.status === 401 };
  } catch {
    return { ok: false, error: CONNECTION_ERROR, needsLogin: false };
  }
}

/** Tus avisos, del más reciente al más antiguo, por partes. */
export function getNotifications(token: string, offset = 0, fetchFn: typeof fetch = fetch) {
  return call<Page<AppNotification> & NextPage<AppNotification> & { unread: number }>(
    'GET',
    `/me/notifications?offset=${offset}`,
    token,
    fetchFn,
  );
}

/** El número de la campana: cuántos avisos no has visto. */
export function getUnreadNotifications(token: string, fetchFn: typeof fetch = fetch) {
  return call<{ unread: number }>('GET', '/me/notifications/unread', token, fetchFn);
}

/** Al abrir los avisos, quedan todos vistos. */
export function markNotificationsRead(token: string, fetchFn: typeof fetch = fetch) {
  return call<{ unread: 0 }>('POST', '/me/notifications/read', token, fetchFn);
}
