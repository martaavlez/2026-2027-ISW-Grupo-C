const { Router } = require('express');

const { rateLimit } = require('express-rate-limit');

// Contra el abuso: como mucho 120 cambios de valoraciones por IP cada 15 minutos.
const RATING_CHANGES_LIMIT = { windowMs: 15 * 60 * 1000, limit: 120 };

function changesLimiter(limit) {
  return rateLimit({
    ...limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Has hecho muchos cambios seguidos. Espera unos minutos.' },
  });
}

/** HU-05 · PUT /albums/:id/rating y PUT /songs/:id/rating. El usuario sale siempre del token. */
function createRatingRouter(ratingService, limit = RATING_CHANGES_LIMIT) {
  const router = Router();
  const limiter = changesLimiter(limit);

  router.put('/albums/:id/rating', limiter, async (req, res) => {
    res.json(await ratingService.rate('album', req.params.id, req.viewerId, req.body));
  });

  router.put('/songs/:id/rating', limiter, async (req, res) => {
    res.json(await ratingService.rate('song', req.params.id, req.viewerId, req.body));
  });

  return router;
}

module.exports = { createRatingRouter, RATING_CHANGES_LIMIT };
