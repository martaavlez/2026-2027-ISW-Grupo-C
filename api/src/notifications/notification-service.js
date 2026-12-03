// HU-11 · Recibir notificaciones: los avisos se ven en la web, en la campana de la barra de arriba,
// aunque todavía no lleguen por correo. Quien mira sale siempre del token.
const { UnauthorizedError } = require('../auth/auth-errors');
const { safeImageUrl } = require('../catalog/catalog-service');
const { parseOffset } = require('../favorites/favorite-service');

const PAGE_SIZE = 20;
const LOGIN_REQUIRED = 'Inicia sesión para ver tus avisos.';

function createNotificationService({ notifications }) {
  function requireLogin(viewerId) {
    if (!viewerId) throw new UnauthorizedError(LOGIN_REQUIRED);
  }

  /** Sus avisos, del más reciente al más antiguo, por partes, y cuántos no ha visto. */
  async function list(viewerId, rawOffset) {
    requireLogin(viewerId);
    const offset = parseOffset(rawOffset);
    const [page, unread] = await Promise.all([
      notifications.findFeed(viewerId, { limit: PAGE_SIZE, offset }),
      notifications.countUnread(viewerId),
    ]);
    return {
      ...page,
      offset,
      pageSize: PAGE_SIZE,
      unread,
      items: page.items.map((item) =>
        item.user
          ? { ...item, user: { ...item.user, photoUrl: safeImageUrl(item.user.photoUrl) } }
          : item,
      ),
    };
  }

  /** El número de la campana. */
  async function unreadCount(viewerId) {
    requireLogin(viewerId);
    return { unread: await notifications.countUnread(viewerId) };
  }

  /** Al abrir los avisos, quedan todos vistos. */
  async function markAllRead(viewerId) {
    requireLogin(viewerId);
    await notifications.markAllRead(viewerId);
    return { unread: 0 };
  }

  return { list, unreadCount, markAllRead };
}

module.exports = { createNotificationService, PAGE_SIZE };
