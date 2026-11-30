const { Router } = require('express');

const { rateLimit } = require('express-rate-limit');

// Contra el abuso: como mucho 20 denuncias por IP cada 15 minutos.
const REPORT_LIMIT = { windowMs: 15 * 60 * 1000, limit: 20 };

/** HU-36 · POST /reviews/:id/report { reason, comment? }. Quien denuncia sale del token. */
function createReportRouter(reportService, limit = REPORT_LIMIT) {
  const router = Router();
  const limiter = rateLimit({
    ...limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Has enviado muchas denuncias seguidas. Espera unos minutos.' },
  });

  router.post('/reviews/:id/report', limiter, async (req, res) => {
    res.status(201).json(await reportService.reportReview(req.viewerId, req.params.id, req.body));
  });
  return router;
}

module.exports = { createReportRouter, REPORT_LIMIT };
