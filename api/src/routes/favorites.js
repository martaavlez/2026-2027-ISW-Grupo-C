const { Router } = require('express');

const { rateLimit } = require('express-rate-limit');

// Contra el abuso: como mucho 120 cambios de favoritos por IP cada 15 minutos.
const FAVORITE_CHANGES_LIMIT = { windowMs: 15 * 60 * 1000, limit: 120 };

function changesLimiter(limit) {
  return rateLimit({
    ...limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Has hecho muchos cambios seguidos. Espera unos minutos.' },
  });
}

const KINDS = { songs: 'song', albums: 'album', artists: 'artist' };

/**
 * HU-07 y HU-46 · PUT y DELETE /{songs|albums|artists}/:id/favorite, y GET /me/favorites.
 * El usuario sale siempre del token.
 */
function createFavoriteRouter(favoriteService, limit = FAVORITE_CHANGES_LIMIT) {
  const router = Router();
  const limiter = changesLimiter(limit);

  for (const [path, kind] of Object.entries(KINDS)) {
    router.put(`/${path}/:id/favorite`, limiter, async (req, res) => {
      res.json(await favoriteService.setFavorite(kind, req.params.id, req.viewerId, true));
    });
    router.delete(`/${path}/:id/favorite`, limiter, async (req, res) => {
      res.json(await favoriteService.setFavorite(kind, req.params.id, req.viewerId, false));
    });
  }

  // GET /me/favorites?type=songs&offset=6 · «Ver más» de una subcategoría.
  router.get('/me/favorites', async (req, res) => {
    res.json(await favoriteService.listMine(req.viewerId, req.query.type, req.query.offset));
  });

  return router;
}

module.exports = { createFavoriteRouter, FAVORITE_CHANGES_LIMIT };
