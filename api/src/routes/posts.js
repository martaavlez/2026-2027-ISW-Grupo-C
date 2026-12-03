const { Router } = require('express');

const { rateLimit } = require('express-rate-limit');

// Contra el abuso: como mucho 30 publicaciones, denuncias o moderaciones por IP cada 15 minutos.
const POST_CHANGES_LIMIT = { windowMs: 15 * 60 * 1000, limit: 30 };

/**
 * Publicaciones de una comunidad. Quien actúa sale siempre del token.
 * HU-33 · GET y POST /communities/:id/posts, DELETE /communities/:id/posts/:postId
 * HU-38 · POST /communities/:id/posts/:postId/report
 * HU-39 · GET /communities/:id/reports y POST /communities/:id/reports/:reportId/(accept|reject)
 */
function createPostRouter(postService, limit = POST_CHANGES_LIMIT) {
  const router = Router();
  const limiter = rateLimit({
    ...limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Has hecho muchos cambios seguidos. Espera unos minutos.' },
  });

  router.get('/communities/:id/posts', async (req, res) => {
    res.json(await postService.list(req.viewerId, req.params.id, req.query.offset));
  });
  router.post('/communities/:id/posts', limiter, async (req, res) => {
    res.status(201).json(await postService.create(req.viewerId, req.params.id, req.body));
  });
  router.delete('/communities/:id/posts/:postId', limiter, async (req, res) => {
    res.json(await postService.remove(req.viewerId, req.params.id, req.params.postId));
  });
  router.post('/communities/:id/posts/:postId/report', limiter, async (req, res) => {
    res
      .status(201)
      .json(await postService.report(req.viewerId, req.params.id, req.params.postId, req.body));
  });
  router.get('/communities/:id/reports', async (req, res) => {
    res.json(await postService.listReports(req.viewerId, req.params.id));
  });
  router.post('/communities/:id/reports/:reportId/accept', limiter, async (req, res) => {
    res.json(await postService.resolve(req.viewerId, req.params.id, req.params.reportId, true));
  });
  router.post('/communities/:id/reports/:reportId/reject', limiter, async (req, res) => {
    res.json(await postService.resolve(req.viewerId, req.params.id, req.params.reportId, false));
  });
  return router;
}

module.exports = { createPostRouter, POST_CHANGES_LIMIT };
