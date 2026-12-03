const { Router } = require('express');

/**
 * HU-11 · Avisos en la web. Quien mira sale siempre del token.
 * GET /me/notifications?offset=    GET /me/notifications/unread    POST /me/notifications/read
 */
function createNotificationRouter(notificationService) {
  const router = Router();
  router.get('/me/notifications', async (req, res) => {
    res.json(await notificationService.list(req.viewerId, req.query.offset));
  });
  router.get('/me/notifications/unread', async (req, res) => {
    res.json(await notificationService.unreadCount(req.viewerId));
  });
  router.post('/me/notifications/read', async (req, res) => {
    res.json(await notificationService.markAllRead(req.viewerId));
  });
  return router;
}

module.exports = { createNotificationRouter };
