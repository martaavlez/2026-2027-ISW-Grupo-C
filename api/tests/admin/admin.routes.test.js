const request = require('supertest');

const { createApp } = require('../../src/app');

test('test_adminRoutes_passViewerAndParams_andChangesAreLimited', async () => {
  const adminService = {
    summary: jest.fn().mockResolvedValue({}),
    reports: jest.fn().mockResolvedValue({ items: [] }),
    resolveReport: jest.fn().mockResolvedValue({ status: 'accepted' }),
    users: jest.fn().mockResolvedValue({ items: [] }),
    suspend: jest.fn().mockResolvedValue({}),
    lift: jest.fn().mockResolvedValue({}),
    impact: jest.fn().mockResolvedValue({}),
    updateItem: jest.fn().mockResolvedValue({ updated: true }),
    removeItem: jest.fn().mockResolvedValue({ removed: true }),
    exclusions: jest.fn().mockResolvedValue({ items: [] }),
    imports: jest.fn().mockResolvedValue({ items: [] }),
  };
  const app = createApp({
    db: { pool: {} },
    services: { adminService, resolveViewer: jest.fn().mockResolvedValue('1') },
    readRateLimit: { windowMs: 60_000, limit: 100 },
    adminChangesLimit: { windowMs: 60_000, limit: 6 },
  });
  const auth = (call) => call.set('Authorization', 'Bearer t');

  await auth(request(app).get('/admin/summary'));
  await auth(request(app).get('/admin/reports?state=resolved'));
  await auth(request(app).post('/admin/reports/5/accept'));
  await auth(request(app).post('/admin/reports/6/reject'));
  await auth(request(app).get('/admin/users?q=ana'));
  await auth(request(app).post('/admin/users/ana/suspend').send({ reason: 'r' }));
  await auth(request(app).delete('/admin/users/ana/suspend'));
  await auth(request(app).get('/admin/catalog/album/2/impact'));
  await auth(request(app).patch('/admin/catalog/song/3').send({ title: 't' }));
  await auth(request(app).delete('/admin/catalog/artist/4'));
  await auth(request(app).get('/admin/exclusions'));
  await auth(request(app).get('/admin/imports'));

  expect(adminService.reports).toHaveBeenCalledWith('1', 'resolved');
  expect(adminService.resolveReport).toHaveBeenCalledWith('1', '5', 'accept');
  expect(adminService.resolveReport).toHaveBeenCalledWith('1', '6', 'reject');
  expect(adminService.users).toHaveBeenCalledWith('1', { q: 'ana' });
  expect(adminService.suspend).toHaveBeenCalledWith('1', 'ana', { reason: 'r' });
  expect(adminService.lift).toHaveBeenCalledWith('1', 'ana');
  expect(adminService.impact).toHaveBeenCalledWith('1', 'album', '2');
  expect(adminService.updateItem).toHaveBeenCalledWith('1', 'song', '3', { title: 't' });
  expect(adminService.removeItem).toHaveBeenCalledWith('1', 'artist', '4');
  const limited = await auth(request(app).delete('/admin/catalog/artist/4'));
  expect(limited.status).toBe(429);
  expect(limited.body.error).toMatch(/panel/);
});
