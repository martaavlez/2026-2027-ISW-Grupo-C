const { Router } = require('express');

/**
 * Página principal. Quien mira sale siempre del token.
 * HU-12 · GET /me/recommendations     HU-28 · GET /me/activity?offset=
 */
function createHomeRouter({ recommendationService, activityService }) {
  const router = Router();
  router.get('/me/recommendations', async (req, res) => {
    res.json(await recommendationService.forViewer(req.viewerId));
  });
  router.get('/me/activity', async (req, res) => {
    res.json(await activityService.feed(req.viewerId, req.query.offset));
  });
  return router;
}

module.exports = { createHomeRouter };
