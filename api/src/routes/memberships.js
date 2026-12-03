const { Router } = require('express');

const { rateLimit } = require('express-rate-limit');

const { COMMUNITY_CHANGES_LIMIT } = require('./communities');

/**
 * Entrar y salir de una comunidad. Quien actúa sale siempre del token.
 * HU-30 · POST /communities/:id/join                  HU-52 · POST /communities/:id/requests
 * HU-54 · GET /communities/:id/requests y POST /communities/:id/requests/:requestId/(accept|reject)
 * HU-53 · POST /communities/:id/leave
 */
function createMembershipRouter(membershipService, limit = COMMUNITY_CHANGES_LIMIT) {
  const router = Router();
  const limiter = rateLimit({
    ...limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Has hecho muchos cambios seguidos. Espera unos minutos.' },
  });

  router.post('/communities/:id/join', limiter, async (req, res) => {
    res.json(await membershipService.join(req.viewerId, req.params.id));
  });
  router.post('/communities/:id/requests', limiter, async (req, res) => {
    res.status(201).json(await membershipService.requestAccess(req.viewerId, req.params.id));
  });
  router.get('/communities/:id/requests', async (req, res) => {
    res.json(await membershipService.listRequests(req.viewerId, req.params.id));
  });
  router.post('/communities/:id/requests/:requestId/accept', limiter, async (req, res) => {
    res.json(
      await membershipService.answer(req.viewerId, req.params.id, req.params.requestId, true),
    );
  });
  router.post('/communities/:id/requests/:requestId/reject', limiter, async (req, res) => {
    res.json(
      await membershipService.answer(req.viewerId, req.params.id, req.params.requestId, false),
    );
  });
  router.post('/communities/:id/leave', limiter, async (req, res) => {
    res.json(await membershipService.leave(req.viewerId, req.params.id));
  });
  return router;
}

module.exports = { createMembershipRouter };
