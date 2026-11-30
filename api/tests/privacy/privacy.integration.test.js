// Pruebas de aceptación de HU-43 · Configurar la privacidad de mi cuenta contra una base de datos
// PostgreSQL real.
const request = require('supertest');

const config = require('../../src/config');
const { createSessionToken } = require('../../src/auth/token');

const describeIfDatabase = process.env.DATABASE_URL ? describe : describe.skip;

describeIfDatabase('HU-43 · Privacidad de mi cuenta (integración)', () => {
  let db;
  let app;
  const ids = {};

  const tokenFor = (userId) =>
    `Bearer ${createSessionToken({ id: userId, username: 'x', role: 'user' }, { secret: config.jwtSecret, expiresIn: '1h' })}`;
  const as = (call, userId) => (userId ? call.set('Authorization', tokenFor(userId)) : call);
  const settings = (userId) => as(request(app).get('/me/privacy'), userId);
  const change = (body, userId) => as(request(app).patch('/me/privacy').send(body), userId);

  async function cleanUp() {
    await db.pool.query("DELETE FROM albums WHERE external_id LIKE 'test-hu43-%'");
    await db.pool.query("DELETE FROM users WHERE email LIKE '%@hu43.test'");
  }

  async function insertUser(username) {
    const { rows } = await db.pool.query(
      `INSERT INTO users (name, username, email, password_hash, privacy_accepted_at)
       VALUES ($1, $1, $2, 'x', now()) RETURNING id::text AS id`,
      [username, `${username}@hu43.test`],
    );
    return rows[0].id;
  }

  beforeAll(async () => {
    db = require('../../src/db');
    const { createApp } = require('../../src/app');
    app = createApp({
      db,
      readRateLimit: { windowMs: 60_000, limit: 10_000 },
      privacyChangesLimit: { windowMs: 60_000, limit: 10_000 },
      reviewPublishLimit: { windowMs: 60_000, limit: 10_000 },
      boardChangesLimit: { windowMs: 60_000, limit: 10_000 },
    });
    await cleanUp();
    for (const name of ['ana', 'bea', 'carla']) ids[name] = await insertUser(`hu43_${name}`);
    await db.pool.query(
      "INSERT INTO friendships (requester_id, recipient_id, status, responded_at) VALUES ($1, $2, 'accepted', now())",
      [ids.ana, ids.bea],
    );
    const albums = await db.pool.query(
      `INSERT INTO albums (title, type, external_id)
       VALUES ('Antes HU43', 'album', 'test-hu43-1'), ('Después HU43', 'album', 'test-hu43-2')
       RETURNING id::text AS id`,
    );
    [ids.before, ids.after] = albums.rows.map((row) => row.id);
    await db.pool.query('INSERT INTO favorites (user_id, album_id) VALUES ($1, $2)', [
      ids.ana,
      ids.before,
    ]);
  });

  afterAll(async () => {
    await cleanUp();
    await db.pool.end();
  });

  test('test_withoutSettingsRow_everythingIsPublic', async () => {
    const response = await settings(ids.ana);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      defaultContentPrivacy: 'public',
      favoritesVisibility: 'public',
    });
  });

  test('test_PA_43_01_03_newDefault_appliesToNewContent_andOldContentKeepsItsLevel', async () => {
    const oldReview = await as(
      request(app).put(`/albums/${ids.before}/review`).send({ rating: 4, body: 'Anterior' }),
      ids.ana,
    );
    expect(oldReview.body.myReview.privacy).toBe('public');
    const oldBoard = (await as(request(app).post('/boards').send({ name: 'Anterior' }), ids.ana))
      .body.id;

    const changed = await change({ defaultContentPrivacy: 'friends' }, ids.ana);
    expect(changed.body).toEqual({
      defaultContentPrivacy: 'friends',
      favoritesVisibility: 'public',
    });

    const newReview = await as(
      request(app).put(`/albums/${ids.after}/review`).send({ rating: 5, body: 'Nueva' }),
      ids.ana,
    );
    expect(newReview.body.myReview.privacy).toBe('friends');
    const newBoard = (await as(request(app).post('/boards').send({ name: 'Nuevo' }), ids.ana)).body
      .id;
    const { rows } = await db.pool.query(
      'SELECT id::text AS id, privacy FROM boards WHERE id = ANY($1::bigint[]) ORDER BY id',
      [[oldBoard, newBoard]],
    );
    expect(rows.map((row) => row.privacy)).toEqual(['public', 'friends']);
    const reviews = await db.pool.query(
      'SELECT album_id::text AS id, privacy FROM reviews WHERE author_id = $1 ORDER BY album_id',
      [ids.ana],
    );
    expect(reviews.rows.map((row) => row.privacy)).toEqual(['public', 'friends']);
  });

  test('test_PA_43_02_privateFavorites_areHiddenFromOthers_evenFriends', async () => {
    expect(
      (await as(request(app).get('/users/hu43_ana/profile'), ids.carla)).body.favorites,
    ).not.toBeNull();

    await change({ favoritesVisibility: 'private' }, ids.ana);

    for (const viewer of [ids.carla, ids.bea, undefined]) {
      const profile = await as(request(app).get('/users/hu43_ana/profile'), viewer);
      expect(profile.body.favorites).toBeNull();
      expect(
        (await as(request(app).get('/users/hu43_ana/favorites?type=albums'), viewer)).status,
      ).toBe(404);
    }
    // Ella sigue viendo los suyos.
    expect((await as(request(app).get('/me/profile'), ids.ana)).body.counts.favorites).toBe(1);
    // Y el nivel por defecto no se ha tocado.
    expect((await settings(ids.ana)).body).toEqual({
      defaultContentPrivacy: 'friends',
      favoritesVisibility: 'private',
    });
  });

  test('test_friendsOnlyFavorites_areSeenByFriendsOnly', async () => {
    await change({ favoritesVisibility: 'friends' }, ids.ana);
    expect(
      (await as(request(app).get('/users/hu43_ana/profile'), ids.bea)).body.favorites,
    ).not.toBeNull();
    expect(
      (await as(request(app).get('/users/hu43_ana/profile'), ids.carla)).body.favorites,
    ).toBeNull();
  });

  test('test_security_needsLogin_invalidValues_andOnlyOwnSettings', async () => {
    expect((await settings()).status).toBe(401);
    expect((await change({ favoritesVisibility: 'private' })).status).toBe(401);
    const bad = await change({ defaultContentPrivacy: "public'; DROP TABLE users; --" }, ids.carla);
    expect(bad.status).toBe(400);
    // Aunque mande otro usuario en el cuerpo, solo cambia lo suyo.
    await change({ defaultContentPrivacy: 'private', userId: ids.ana }, ids.carla);
    expect((await settings(ids.carla)).body.defaultContentPrivacy).toBe('private');
    expect((await settings(ids.ana)).body.defaultContentPrivacy).toBe('friends');
  });
});
