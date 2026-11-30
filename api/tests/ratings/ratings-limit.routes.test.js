// RNF-12 · Valoraciones y favoritos tienen su propio límite contra el abuso.
const request = require('supertest');

const { createApp } = require('../../src/app');

function appWith(limit) {
  return createApp({
    db: { pool: {} },
    services: {
      ratingService: { rate: jest.fn().mockResolvedValue({ myRating: 4 }) },
      favoriteService: {
        setFavorite: jest.fn().mockResolvedValue({ isFavorite: true }),
        listMine: jest.fn().mockResolvedValue({ total: 0, items: [] }),
      },
      resolveViewer: jest.fn().mockResolvedValue('7'),
    },
    readRateLimit: { windowMs: 60_000, limit: 100 },
    ratingChangesLimit: limit,
    favoriteChangesLimit: limit,
  });
}

test('test_RNF_12_tooManyRatings_areLimited', async () => {
  const app = appWith({ windowMs: 60_000, limit: 2 });
  await request(app).put('/albums/1/rating').send({ rating: 4 });
  await request(app).put('/songs/1/rating').send({ rating: 4 });
  const blocked = await request(app).put('/albums/1/rating').send({ rating: 5 });
  expect(blocked.status).toBe(429);
  expect(blocked.body).toEqual({
    error: 'Has hecho muchos cambios seguidos. Espera unos minutos.',
  });
});

test('test_RNF_12_tooManyFavoriteChanges_areLimited_readsAreNot', async () => {
  const app = appWith({ windowMs: 60_000, limit: 2 });
  await request(app).put('/albums/1/favorite');
  await request(app).delete('/albums/1/favorite');
  expect((await request(app).put('/songs/1/favorite')).status).toBe(429);
  expect((await request(app).get('/me/favorites?type=songs')).status).toBe(200);
});
