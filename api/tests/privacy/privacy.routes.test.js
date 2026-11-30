const request = require('supertest');

const { createApp } = require('../../src/app');

function appWith(privacyService, limit = 100) {
  return createApp({
    db: { pool: {} },
    services: { privacyService, resolveViewer: jest.fn().mockResolvedValue('7') },
    readRateLimit: { windowMs: 60_000, limit: 100 },
    privacyChangesLimit: { windowMs: 60_000, limit },
  });
}

const service = () => ({
  get: jest
    .fn()
    .mockResolvedValue({ defaultContentPrivacy: 'public', favoritesVisibility: 'public' }),
  update: jest
    .fn()
    .mockResolvedValue({ defaultContentPrivacy: 'friends', favoritesVisibility: 'public' }),
});

test('test_routes_passViewerFromToken', async () => {
  const privacy = service();
  const app = appWith(privacy);
  await request(app).get('/me/privacy').set('Authorization', 'Bearer t');
  await request(app)
    .patch('/me/privacy')
    .set('Authorization', 'Bearer t')
    .send({ defaultContentPrivacy: 'friends' });
  expect(privacy.get).toHaveBeenCalledWith('7');
  expect(privacy.update).toHaveBeenCalledWith('7', { defaultContentPrivacy: 'friends' });
});

test('test_RNF_12_tooManyChanges_areLimited', async () => {
  const app = appWith(service(), 1);
  await request(app).patch('/me/privacy').send({ favoritesVisibility: 'private' });
  expect(
    (await request(app).patch('/me/privacy').send({ favoritesVisibility: 'public' })).status,
  ).toBe(429);
  expect((await request(app).get('/me/privacy')).status).toBe(200);
});
