// Pruebas de aceptación de HU-19 (eliminar mi cuenta) contra una base de datos PostgreSQL real.
const request = require('supertest');

const config = require('../../src/config');
const { createSessionToken } = require('../../src/auth/token');
const { hashPassword } = require('../../src/auth/password');

const describeIfDatabase = process.env.DATABASE_URL ? describe : describe.skip;

describeIfDatabase('HU-19 · Eliminar mi cuenta (integración)', () => {
  let db;
  let app;
  const ids = {};
  const PASSWORD = 'Contraseña2026';

  const tokenFor = (userId) =>
    `Bearer ${createSessionToken({ id: userId, username: 'x', role: 'user' }, { secret: config.jwtSecret, expiresIn: '1h' })}`;
  const as = (call, userId) => (userId ? call.set('Authorization', tokenFor(userId)) : call);
  const query = (sql, values) => db.pool.query(sql, values);

  async function cleanUp() {
    await query("DELETE FROM albums WHERE external_id LIKE 'test-hu19-%'");
    await query("DELETE FROM communities WHERE name LIKE 'ADM %'");
    await query("DELETE FROM users WHERE email LIKE '%@hu19.test'");
  }

  async function insertUser(username) {
    const { rows } = await query(
      `INSERT INTO users (name, username, email, password_hash, privacy_accepted_at)
       VALUES ($1, $1, $2, $3, now()) RETURNING id::text AS id`,
      [username, `${username}@hu19.test`, await hashPassword(PASSWORD)],
    );
    return rows[0].id;
  }

  let albumCount = 0;
  async function insertAlbum(title) {
    albumCount += 1;
    const album = await query(
      `INSERT INTO albums (title, type, external_id) VALUES ($1, 'album', $2) RETURNING id::text AS id`,
      [title, `test-hu19-a${albumCount}`],
    );
    return { id: album.rows[0].id };
  }

  const review = (authorId, albumId, rating) =>
    query(
      `INSERT INTO reviews (author_id, album_id, rating, body, privacy)
       VALUES ($1, $2, $3, 'Texto', 'public')`,
      [authorId, albumId, rating],
    );
  const average = async (albumId) =>
    (await query('SELECT average_rating::float AS a FROM albums WHERE id = $1', [albumId])).rows[0]
      .a;

  beforeAll(async () => {
    db = require('../../src/db');
    const { createApp } = require('../../src/app');
    app = createApp({
      db,
      readRateLimit: { windowMs: 60_000, limit: 10_000 },
      profileChangesLimit: { windowMs: 60_000, limit: 10_000 },
    });
    await cleanUp();
    for (const name of ['ana', 'bea', 'carla']) ids[name] = await insertUser(`hu19_${name}`);
  });

  afterAll(async () => {
    await cleanUp();
    await db.pool.end();
  });

  test('test_PA_19_02_onlyAdminOfACommunity_mustNameAnotherFirst', async () => {
    const community = await query(
      `INSERT INTO communities (name, description, access, creator_id)
       VALUES ('ADM Sola', 'x', 'public', $1) RETURNING id`,
      [ids.carla],
    );
    await query(
      `INSERT INTO community_memberships (community_id, user_id, role) VALUES ($1, $2, 'main_admin')`,
      [community.rows[0].id, ids.carla],
    );

    const response = await as(request(app).delete('/me').send({ password: PASSWORD }), ids.carla);

    expect(response.status).toBe(409);
    expect(response.body.errors.form).toMatch(/único administrador.*«ADM Sola»/);
    expect((await query('SELECT 1 FROM users WHERE id = $1', [ids.carla])).rowCount).toBe(1);
  });

  test('test_PA_19_01_deletesEverything_recalculatesAverages_andPassesTheCommunityOn', async () => {
    const album = await insertAlbum('ADM Cuenta');
    await review(ids.bea, album.id, 1);
    await review(ids.ana, album.id, 5);
    await query(`UPDATE albums SET average_rating = 3.0 WHERE id = $1`, [album.id]);
    const community = await query(
      `INSERT INTO communities (name, description, access, creator_id)
       VALUES ('ADM Relevo', 'x', 'public', $1) RETURNING id`,
      [ids.bea],
    );
    await query(
      `INSERT INTO community_memberships (community_id, user_id, role, joined_at)
       VALUES ($1, $2, 'main_admin', now() - interval '2 days'), ($1, $3, 'admin', now())`,
      [community.rows[0].id, ids.bea, ids.ana],
    );
    expect(
      (await as(request(app).delete('/me').send({ password: 'mal' }), ids.bea)).body.errors,
    ).toEqual({ password: 'La contraseña no es correcta.' });

    const deleted = await as(request(app).delete('/me').send({ password: PASSWORD }), ids.bea);

    expect(deleted.body).toEqual({ deleted: true });
    expect((await query('SELECT 1 FROM users WHERE id = $1', [ids.bea])).rowCount).toBe(0);
    expect(await average(album.id)).toBe(5);
    const roles = await query(
      'SELECT user_id::text AS id, role FROM community_memberships WHERE community_id = $1',
      [community.rows[0].id],
    );
    expect(roles.rows).toEqual([{ id: ids.ana, role: 'main_admin' }]);
    expect((await as(request(app).get('/me/profile'), ids.bea)).status).toBe(401);
    expect((await request(app).delete('/me').send({ password: PASSWORD })).status).toBe(401);
  });
});
