const request = require('supertest');

const { createApp } = require('../../src/app');

function appWith(rankingService, limit = 100) {
  return createApp({
    db: { pool: {} },
    services: { rankingService, resolveViewer: jest.fn().mockResolvedValue('7') },
    readRateLimit: { windowMs: 60_000, limit: 100 },
    rankingChangesLimit: { windowMs: 60_000, limit },
  });
}

test('test_rankingRoutes_passViewerFromToken', async () => {
  const rankingService = {
    weeklyRanking: jest.fn().mockResolvedValue({ albums: [], songs: [] }),
    forAlbum: jest.fn().mockResolvedValue({ mine: null, items: [] }),
    save: jest
      .fn()
      .mockResolvedValueOnce({ created: true, ranking: { id: '1' } })
      .mockResolvedValueOnce({ created: false, ranking: { id: '1' } }),
    remove: jest.fn().mockResolvedValue({ removed: true }),
  };
  const app = appWith(rankingService);
  const auth = (call) => call.set('Authorization', 'Bearer t');

  expect((await request(app).get('/rankings/weekly')).body).toEqual({ albums: [], songs: [] });
  await auth(request(app).get('/albums/4/rankings'));
  const body = { songIds: ['1', '2', '3'] };
  expect((await auth(request(app).put('/albums/4/ranking').send(body))).status).toBe(201);
  expect((await auth(request(app).put('/albums/4/ranking').send(body))).status).toBe(200);
  expect((await auth(request(app).delete('/albums/4/ranking'))).body).toEqual({ removed: true });

  expect(rankingService.forAlbum).toHaveBeenCalledWith('7', '4');
  expect(rankingService.save).toHaveBeenCalledWith('7', '4', body);
  expect(rankingService.remove).toHaveBeenCalledWith('7', '4');
});

test('test_rankingChanges_areLimited', async () => {
  const rankingService = { remove: jest.fn().mockResolvedValue({ removed: true }) };
  const app = appWith(rankingService, 1);
  expect((await request(app).delete('/albums/4/ranking')).status).toBe(200);
  const limited = await request(app).delete('/albums/4/ranking');
  expect(limited.status).toBe(429);
  expect(limited.body.error).toMatch(/rankings/);
});
