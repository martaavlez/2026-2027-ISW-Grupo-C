const request = require('supertest');

const { createApp } = require('../../src/app');

test('test_notificationRoutes_passViewerFromToken', async () => {
  const notificationService = {
    list: jest.fn().mockResolvedValue({ total: 0, items: [] }),
    unreadCount: jest.fn().mockResolvedValue({ unread: 3 }),
    markAllRead: jest.fn().mockResolvedValue({ unread: 0 }),
  };
  const app = createApp({
    db: { pool: {} },
    services: { notificationService, resolveViewer: jest.fn().mockResolvedValue('7') },
    readRateLimit: { windowMs: 60_000, limit: 100 },
  });
  const auth = (call) => call.set('Authorization', 'Bearer t');

  await auth(request(app).get('/me/notifications?offset=20&userId=1'));
  expect((await auth(request(app).get('/me/notifications/unread'))).body).toEqual({ unread: 3 });
  await auth(request(app).post('/me/notifications/read').send({ userId: '1' }));

  expect(notificationService.list).toHaveBeenCalledWith('7', '20');
  expect(notificationService.unreadCount).toHaveBeenCalledWith('7');
  expect(notificationService.markAllRead).toHaveBeenCalledWith('7');
});
