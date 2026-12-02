// HU-28 · Consultar la actividad de mis seguidos y amigos. Quien mira sale siempre del token.
const { UnauthorizedError } = require('../auth/auth-errors');
const { safeImageUrl } = require('../catalog/catalog-service');
const { parseOffset } = require('../favorites/favorite-service');

const ACTIVITY_PAGE_SIZE = 20;
const LOGIN_REQUIRED = 'Inicia sesión para ver la actividad de tus amigos.';

function createActivityService({ activity }) {
  /** PA-28-01, PA-28-02 y PA-28-03: lo que puede ver de quien sigue y de sus amigos. */
  async function feed(viewerId, rawOffset) {
    if (!viewerId) throw new UnauthorizedError(LOGIN_REQUIRED);
    const offset = parseOffset(rawOffset);
    const page = await activity.findFeed(viewerId, { limit: ACTIVITY_PAGE_SIZE, offset });
    return {
      ...page,
      offset,
      pageSize: ACTIVITY_PAGE_SIZE,
      items: page.items.map((entry) => ({
        ...entry,
        user: { ...entry.user, photoUrl: safeImageUrl(entry.user.photoUrl) },
      })),
    };
  }

  return { feed };
}

module.exports = { createActivityService, ACTIVITY_PAGE_SIZE };
