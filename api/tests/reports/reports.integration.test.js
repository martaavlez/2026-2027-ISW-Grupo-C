// Pruebas de aceptación de HU-36 · Denunciar una reseña contra una base de datos PostgreSQL real.
const request = require('supertest');

const config = require('../../src/config');
const { createSessionToken } = require('../../src/auth/token');

const describeIfDatabase = process.env.DATABASE_URL ? describe : describe.skip;

describeIfDatabase('HU-36 · Denunciar una reseña (integración)', () => {
  let db;
  let app;
  const ids = {};

  const tokenFor = (userId) =>
    `Bearer ${createSessionToken({ id: userId, username: 'x', role: 'user' }, { secret: config.jwtSecret, expiresIn: '1h' })}`;
  const report = (reviewId, body, userId) => {
    const call = request(app).post(`/reviews/${reviewId}/report`).send(body);
    return userId ? call.set('Authorization', tokenFor(userId)) : call;
  };
  const reportsOf = async (reviewId) =>
    (
      await db.pool.query(
        'SELECT reporter_id::text AS reporter, reason, comment, status FROM reports WHERE review_id = $1 ORDER BY id',
        [reviewId],
      )
    ).rows;

  async function cleanUp() {
    await db.pool.query("DELETE FROM albums WHERE external_id LIKE 'test-hu36-%'");
    await db.pool.query("DELETE FROM users WHERE email LIKE '%@hu36.test'");
  }

  async function insertUser(username) {
    const { rows } = await db.pool.query(
      `INSERT INTO users (name, username, email, password_hash, privacy_accepted_at)
       VALUES ($1, $1, $2, 'x', now()) RETURNING id::text AS id`,
      [username, `${username}@hu36.test`],
    );
    return rows[0].id;
  }

  async function insertReview(authorId, albumId, privacy, body = 'Texto de la reseña') {
    const { rows } = await db.pool.query(
      `INSERT INTO reviews (author_id, album_id, rating, body, privacy)
       VALUES ($1, $2, 3, $3, $4) RETURNING id::text AS id`,
      [authorId, albumId, body, privacy],
    );
    return rows[0].id;
  }

  beforeAll(async () => {
    db = require('../../src/db');
    const { createApp } = require('../../src/app');
    app = createApp({
      db,
      readRateLimit: { windowMs: 60_000, limit: 10_000 },
      reportLimit: { windowMs: 60_000, limit: 10_000 },
    });
    await cleanUp();
    for (const name of ['ana', 'bea', 'carla', 'dani'])
      ids[name] = await insertUser(`hu36_${name}`);
    const albums = await db.pool.query(
      `INSERT INTO albums (title, type, external_id)
       VALUES ('Uno HU36', 'album', 'test-hu36-1'), ('Dos HU36', 'album', 'test-hu36-2'),
              ('Tres HU36', 'album', 'test-hu36-3') RETURNING id::text AS id`,
    );
    const [one, two, three] = albums.rows.map((row) => row.id);
    ids.albumOne = one;
    ids.public = await insertReview(ids.ana, one, 'public', 'Esto es un insulto');
    ids.private = await insertReview(ids.ana, two, 'private');
    ids.quick = await insertReview(ids.ana, three, 'public', null);
    // Dani ha bloqueado a Ana.
    await db.pool.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [
      ids.dani,
      ids.ana,
    ]);
  });

  afterAll(async () => {
    await cleanUp();
    await db.pool.end();
  });

  test('test_PA_36_01_report_isPendingReview', async () => {
    const response = await report(
      ids.public,
      { reason: 'offensive', comment: 'Insulta al grupo' },
      ids.bea,
    );
    expect(response.status).toBe(201);
    expect(response.body).toEqual({ status: 'pending' });
    expect(await reportsOf(ids.public)).toEqual([
      { reporter: ids.bea, reason: 'offensive', comment: 'Insulta al grupo', status: 'pending' },
    ]);
  });

  test('test_reportedReview_staysMarkedForTheReporter_afterReloading', async () => {
    const reviewsAs = async (userId) => {
      const call = request(app).get(`/albums/${ids.albumOne}/reviews`);
      const response = await (userId ? call.set('Authorization', tokenFor(userId)) : call);
      return response.body.items.find((review) => review.id === ids.public);
    };
    expect((await reviewsAs(ids.bea)).reported).toBe(true);
    expect((await reviewsAs(ids.carla)).reported).toBe(false);
    expect((await reviewsAs()).reported).toBe(false);
  });

  test('test_PA_36_02_repeated_orAtTheSameTime_saysItIsUnderReview', async () => {
    const again = await report(ids.public, { reason: 'spam' }, ids.bea);
    expect(again.status).toBe(409);
    expect(again.body.errors).toEqual({ form: 'Ya has denunciado esta reseña. Está en revisión.' });
    const both = await Promise.all(
      [1, 2].map(() => report(ids.public, { reason: 'spam' }, ids.carla)),
    );
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await reportsOf(ids.public)).toHaveLength(2);
  });

  test('test_other_needsAComment', async () => {
    const response = await report(ids.public, { reason: 'other' }, ids.dani);
    expect(response.status).toBe(400);
    expect(response.body.errors).toEqual({ comment: 'Cuéntanos el motivo en el comentario.' });
  });

  test('test_cannotReport_ownReview_hiddenReview_quickRating_orBlockedAuthor', async () => {
    const own = await report(ids.public, { reason: 'spam' }, ids.ana);
    expect(own.status).toBe(400);
    expect(own.body.errors).toEqual({ form: 'No puedes denunciar tu propia reseña.' });
    for (const [reviewId, userId] of [
      [ids.private, ids.bea],
      [ids.quick, ids.bea],
      [ids.public, ids.dani],
      ['999999999', ids.bea],
    ]) {
      const response = await report(reviewId, { reason: 'spam' }, userId);
      expect(response.status).toBe(404);
      expect(response.body.error).toBe('Esta reseña no está disponible.');
    }
  });

  test('test_security_needsLogin_andCommentIsStoredAsText', async () => {
    expect((await report(ids.public, { reason: 'spam' })).status).toBe(401);
    const album = await db.pool.query(
      "INSERT INTO albums (title, type, external_id) VALUES ('Cuatro HU36', 'album', 'test-hu36-4') RETURNING id::text AS id",
    );
    const reviewId = await insertReview(ids.bea, album.rows[0].id, 'public');
    const comment = "<script>alert(1)</script>'; DROP TABLE reports; --";
    expect((await report(reviewId, { reason: 'other', comment }, ids.carla)).status).toBe(201);
    expect((await reportsOf(reviewId))[0].comment).toBe(comment);
    const { rows } = await db.pool.query("SELECT to_regclass('reports') IS NOT NULL AS ok");
    expect(rows[0].ok).toBe(true);
  });
});
