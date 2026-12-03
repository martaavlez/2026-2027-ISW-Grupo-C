const request = require('supertest');

const { createApp } = require('../../src/app');

test('test_postRoutes_passViewerFromToken_andAreLimited', async () => {
  const postService = {
    list: jest.fn().mockResolvedValue({ total: 0, items: [] }),
    create: jest.fn().mockResolvedValue({ id: '3' }),
    remove: jest.fn().mockResolvedValue({ deleted: true }),
    report: jest.fn().mockResolvedValue({ status: 'pending' }),
    listReports: jest.fn().mockResolvedValue({ items: [] }),
    resolve: jest.fn().mockResolvedValue({ status: 'accepted' }),
  };
  const app = createApp({
    db: { pool: {} },
    services: { postService, resolveViewer: jest.fn().mockResolvedValue('7') },
    readRateLimit: { windowMs: 60_000, limit: 100 },
    postChangesLimit: { windowMs: 60_000, limit: 5 },
  });
  const auth = (call) => call.set('Authorization', 'Bearer t');

  await auth(request(app).get('/communities/9/posts?offset=20'));
  expect(
    (await auth(request(app).post('/communities/9/posts').send({ body: 'Hola' }))).status,
  ).toBe(201);
  await auth(request(app).delete('/communities/9/posts/3'));
  expect(
    (await auth(request(app).post('/communities/9/posts/3/report').send({ reason: 'spam' })))
      .status,
  ).toBe(201);
  await auth(request(app).get('/communities/9/reports'));
  await auth(request(app).post('/communities/9/reports/4/accept'));
  await auth(request(app).post('/communities/9/reports/5/reject'));

  expect(postService.list).toHaveBeenCalledWith('7', '9', '20');
  expect(postService.create).toHaveBeenCalledWith('7', '9', { body: 'Hola' });
  expect(postService.remove).toHaveBeenCalledWith('7', '9', '3');
  expect(postService.report).toHaveBeenCalledWith('7', '9', '3', { reason: 'spam' });
  expect(postService.listReports).toHaveBeenCalledWith('7', '9');
  expect(postService.resolve).toHaveBeenCalledWith('7', '9', '4', true);
  expect(postService.resolve).toHaveBeenCalledWith('7', '9', '5', false);
  expect((await auth(request(app).post('/communities/9/posts').send({ body: 'x' }))).status).toBe(
    429,
  );
});
