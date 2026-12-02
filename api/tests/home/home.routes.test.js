const request = require('supertest');

const { createApp } = require('../../src/app');

test('test_homeRoutes_passViewerFromToken', async () => {
  const recommendationService = { forViewer: jest.fn().mockResolvedValue({ mode: 'ranking' }) };
  const activityService = { feed: jest.fn().mockResolvedValue({ total: 0, items: [] }) };
  const app = createApp({
    db: { pool: {} },
    services: {
      recommendationService,
      activityService,
      resolveViewer: jest.fn().mockResolvedValue('7'),
    },
    readRateLimit: { windowMs: 60_000, limit: 100 },
  });
  const auth = (call) => call.set('Authorization', 'Bearer t');

  expect((await auth(request(app).get('/me/recommendations'))).body).toEqual({ mode: 'ranking' });
  await auth(request(app).get('/me/activity?offset=20&userId=1'));

  expect(recommendationService.forViewer).toHaveBeenCalledWith('7');
  expect(activityService.feed).toHaveBeenCalledWith('7', '20');
});
