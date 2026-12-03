const { Router } = require('express');
const { rateLimit } = require('express-rate-limit');

// Contra el abuso: como mucho 30 cambios de rankings personales por IP cada 15 minutos.
const RANKING_CHANGES_LIMIT = { windowMs: 15 * 60 * 1000, limit: 30 };

/**
 * HU-15 · GET /rankings/weekly: el ranking semanal, también para visitantes.
 * HU-44 · GET /albums/:id/rankings, PUT y DELETE /albums/:id/ranking: los rankings personales
 * de un álbum y el tuyo. Quien actúa sale siempre del token.
 */
function createRankingRouter(rankingService, limit = RANKING_CHANGES_LIMIT) {
  const router = Router();
  const limiter = rateLimit({
    ...limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Has hecho muchos cambios en tus rankings seguidos. Espera unos minutos.' },
  });

  router.get('/rankings/weekly', async (req, res) => {
    res.json(await rankingService.weeklyRanking());
  });
  router.get('/albums/:id/rankings', async (req, res) => {
    res.json(await rankingService.forAlbum(req.viewerId, req.params.id));
  });
  router.put('/albums/:id/ranking', limiter, async (req, res) => {
    const result = await rankingService.save(req.viewerId, req.params.id, req.body);
    res.status(result.created ? 201 : 200).json(result);
  });
  router.delete('/albums/:id/ranking', limiter, async (req, res) => {
    res.json(await rankingService.remove(req.viewerId, req.params.id));
  });
  return router;
}

module.exports = { createRankingRouter, RANKING_CHANGES_LIMIT };
