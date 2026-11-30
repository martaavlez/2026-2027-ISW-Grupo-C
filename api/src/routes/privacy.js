const { Router } = require('express');

const { rateLimit } = require('express-rate-limit');

// Contra el abuso: como mucho 30 cambios de privacidad por IP cada 15 minutos.
const PRIVACY_CHANGES_LIMIT = { windowMs: 15 * 60 * 1000, limit: 30 };

/**
 * HU-43 · Configurar la privacidad de mi cuenta. Quien la cambia sale siempre del token.
 * GET /me/privacy · PATCH /me/privacy { defaultContentPrivacy?, favoritesVisibility? }
 */
function createPrivacyRouter(privacyService, limit = PRIVACY_CHANGES_LIMIT) {
  const router = Router();
  const limiter = rateLimit({
    ...limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Has hecho muchos cambios seguidos. Espera unos minutos.' },
  });

  router.get('/me/privacy', async (req, res) => {
    res.json(await privacyService.get(req.viewerId));
  });
  router.patch('/me/privacy', limiter, async (req, res) => {
    res.json(await privacyService.update(req.viewerId, req.body));
  });
  return router;
}

module.exports = { createPrivacyRouter, PRIVACY_CHANGES_LIMIT };
