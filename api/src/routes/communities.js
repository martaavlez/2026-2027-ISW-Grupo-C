const express = require('express');

const { rateLimit } = require('express-rate-limit');

const { ValidationError } = require('../errors');
const { IMAGE_MESSAGES } = require('../communities/community-service');

// Contra el abuso: como mucho 20 cambios por IP cada 15 minutos (crear, editar o eliminar
// comunidades, o cambiar su imagen).
const COMMUNITY_CHANGES_LIMIT = { windowMs: 15 * 60 * 1000, limit: 20 };
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/**
 * Comunidades. Quien actúa sale siempre del token.
 * HU-14 · POST /communities y PUT /communities/:id/image (la imagen, como imagen de 1 MB como máximo).
 * GET /communities, GET /communities/:id, GET /communities/:id/image y GET /me/communities.
 * HU-29 · PATCH /communities/:id        HU-51 · DELETE /communities/:id
 */
function createCommunityRouter(communityService, limit = COMMUNITY_CHANGES_LIMIT) {
  const router = express.Router();
  const limiter = rateLimit({
    ...limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Has hecho muchos cambios seguidos. Espera unos minutos.' },
  });
  const imageBody = express.raw({ type: IMAGE_TYPES, limit: '1mb' });

  router.post('/communities', limiter, async (req, res) => {
    res.status(201).json(await communityService.create(req.viewerId, req.body));
  });
  router.get('/communities', async (req, res) => {
    res.json(await communityService.list(req.viewerId, req.query.offset));
  });
  router.get('/me/communities', async (req, res) => {
    res.json(await communityService.listMine(req.viewerId));
  });
  router.get('/communities/:id', async (req, res) => {
    res.json(await communityService.get(req.viewerId, req.params.id));
  });
  router.patch('/communities/:id', limiter, async (req, res) => {
    res.json(await communityService.update(req.viewerId, req.params.id, req.body));
  });
  router.delete('/communities/:id', limiter, async (req, res) => {
    res.json(await communityService.remove(req.viewerId, req.params.id));
  });
  router.put('/communities/:id/image', limiter, (req, res, next) => {
    imageBody(req, res, (error) => {
      if (error?.type === 'entity.too.large') {
        return next(new ValidationError({ image: IMAGE_MESSAGES.tooBig }));
      }
      return next(error);
    });
  });
  router.put('/communities/:id/image', async (req, res) => {
    res.json(await communityService.updateImage(req.viewerId, req.params.id, req.body));
  });
  router.get('/communities/:id/image', async (req, res) => {
    const image = await communityService.getImage(req.params.id);
    res.set({
      'Content-Type': image.type,
      // Se muestra desde la web (otro origen) como imagen y nunca se interpreta como otra cosa.
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'",
      'Cache-Control': 'public, max-age=86400',
    });
    res.send(image.data);
  });
  return router;
}

module.exports = { createCommunityRouter, COMMUNITY_CHANGES_LIMIT };
