const request = require('supertest');

const { createApp } = require('../../src/app');

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(8),
]);

function appWith(communityService, limit = 100) {
  return createApp({
    db: { pool: {} },
    services: { communityService, resolveViewer: jest.fn().mockResolvedValue('7') },
    readRateLimit: { windowMs: 60_000, limit: 100 },
    communityChangesLimit: { windowMs: 60_000, limit },
  });
}

const service = () => ({
  create: jest.fn().mockResolvedValue({ id: '9' }),
  get: jest.fn().mockResolvedValue({ id: '9' }),
  list: jest.fn().mockResolvedValue({ total: 0, items: [] }),
  listMine: jest.fn().mockResolvedValue({ items: [] }),
  updateImage: jest.fn().mockResolvedValue({ imageUrl: '/communities/9/image?v=1' }),
  getImage: jest.fn().mockResolvedValue({ data: PNG, type: 'image/png' }),
  update: jest.fn().mockResolvedValue({ id: '9' }),
  remove: jest.fn().mockResolvedValue({ deleted: true }),
});

test('test_routes_passViewerFromToken', async () => {
  const communities = service();
  const app = appWith(communities);
  const auth = (call) => call.set('Authorization', 'Bearer t');
  const body = { name: 'Indie', description: 'x', access: 'public' };
  expect((await auth(request(app).post('/communities').send(body))).status).toBe(201);
  await auth(request(app).get('/communities?offset=24'));
  await auth(request(app).get('/me/communities'));
  await auth(request(app).get('/communities/9'));
  await auth(request(app).put('/communities/9/image').set('Content-Type', 'image/png').send(PNG));
  expect(communities.create).toHaveBeenCalledWith('7', body);
  expect(communities.list).toHaveBeenCalledWith('7', '24');
  expect(communities.listMine).toHaveBeenCalledWith('7');
  expect(communities.get).toHaveBeenCalledWith('7', '9');
  expect(communities.updateImage).toHaveBeenCalledWith('7', '9', PNG);
});

test('test_image_isServedAsAnImageThatNeverRuns', async () => {
  const response = await request(appWith(service())).get('/communities/9/image');
  expect(response.status).toBe(200);
  expect(response.headers['content-type']).toBe('image/png');
  expect(response.headers['x-content-type-options']).toBe('nosniff');
  expect(response.headers['content-security-policy']).toBe("default-src 'none'");
});

test('test_imageOver1MB_isRejectedBeforeTheService', async () => {
  const communities = service();
  const response = await request(appWith(communities))
    .put('/communities/9/image')
    .set('Content-Type', 'image/png')
    .send(Buffer.alloc(1024 * 1024 + 10));
  expect(response.status).toBe(400);
  expect(response.body.errors).toEqual({ image: 'La imagen puede ocupar como máximo 1 MB.' });
  expect(communities.updateImage).not.toHaveBeenCalled();
});

test('test_RNF_12_tooManyChanges_areLimited_readsAreNot', async () => {
  const app = appWith(service(), 2);
  for (let i = 0; i < 2; i += 1) await request(app).post('/communities').send({});
  expect((await request(app).post('/communities').send({})).status).toBe(429);
  expect((await request(app).get('/communities/9')).status).toBe(200);
});

test('test_HU_29_51_editAndDelete_passViewerFromToken_andAreLimited', async () => {
  const communities = service();
  const app = appWith(communities, 2);
  const auth = (call) => call.set('Authorization', 'Bearer t');

  await auth(request(app).patch('/communities/9').send({ access: 'private', creatorId: '1' }));
  expect((await auth(request(app).delete('/communities/9'))).body).toEqual({ deleted: true });

  expect(communities.update).toHaveBeenCalledWith('7', '9', { access: 'private', creatorId: '1' });
  expect(communities.remove).toHaveBeenCalledWith('7', '9');
  expect((await auth(request(app).delete('/communities/9'))).status).toBe(429);
});
