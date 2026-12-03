// Pruebas de aceptación de HU-29 · Editar una comunidad y HU-51 · Eliminarla, contra una base de
// datos PostgreSQL real.
const request = require('supertest');

const config = require('../../src/config');
const { createSessionToken } = require('../../src/auth/token');

const describeIfDatabase = process.env.DATABASE_URL ? describe : describe.skip;

describeIfDatabase('HU-29 y HU-51 · Editar y eliminar una comunidad (integración)', () => {
  let db;
  let app;
  const ids = {};

  const tokenFor = (userId) =>
    `Bearer ${createSessionToken({ id: userId, username: 'x', role: 'user' }, { secret: config.jwtSecret, expiresIn: '1h' })}`;
  const as = (call, userId) => (userId ? call.set('Authorization', tokenFor(userId)) : call);
  const edit = (id, body, userId) =>
    as(request(app).patch(`/communities/${id}`).send(body), userId);
  const remove = (id, userId) => as(request(app).delete(`/communities/${id}`), userId);
  const query = (sql, values) => db.pool.query(sql, values);

  async function cleanUp() {
    await query("DELETE FROM communities WHERE name ILIKE 'hu29 %'");
    await query("DELETE FROM users WHERE email LIKE '%@hu29.test'");
  }

  async function insertUser(username) {
    const { rows } = await query(
      `INSERT INTO users (name, username, email, password_hash, privacy_accepted_at)
       VALUES ($1, $1, $2, 'x', now()) RETURNING id::text AS id`,
      [username, `${username}@hu29.test`],
    );
    return rows[0].id;
  }

  /** Una comunidad de Ana (administradora principal), con Bea de administradora y Carla de miembro. */
  async function insertCommunity(name) {
    const { rows } = await query(
      `INSERT INTO communities (name, description, rules, access, creator_id)
       VALUES ($1, 'Descripción', 'Normas', 'public', $2) RETURNING id::text AS id`,
      [name, ids.ana],
    );
    const id = rows[0].id;
    await query(
      `INSERT INTO community_memberships (community_id, user_id, role)
       VALUES ($1, $2, 'main_admin'), ($1, $3, 'admin'), ($1, $4, 'member')`,
      [id, ids.ana, ids.bea, ids.carla],
    );
    return id;
  }

  beforeAll(async () => {
    db = require('../../src/db');
    const { createApp } = require('../../src/app');
    app = createApp({
      db,
      readRateLimit: { windowMs: 60_000, limit: 10_000 },
      communityChangesLimit: { windowMs: 60_000, limit: 10_000 },
    });
    await cleanUp();
    for (const name of ['ana', 'bea', 'carla', 'dani'])
      ids[name] = await insertUser(`hu29_${name}`);
  });

  afterAll(async () => {
    await cleanUp();
    await db.pool.end();
  });

  test('test_PA_29_01_admin_editsDescriptionRulesAndAccess_andItShowsUpdated', async () => {
    const id = await insertCommunity('HU29 Indie');

    const response = await edit(
      id,
      { description: ' Indie de madrugada ', rules: '', access: 'private' },
      ids.bea,
    );

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      id,
      name: 'HU29 Indie',
      description: 'Indie de madrugada',
      rules: null,
      access: 'private',
      myRole: 'admin',
    });
    expect((await as(request(app).get(`/communities/${id}`), ids.dani)).body).toMatchObject({
      description: 'Indie de madrugada',
      access: 'private',
    });
  });

  test('test_PA_29_02_RN_13_memberOrOutsider_cannotEditOrDelete', async () => {
    const id = await insertCommunity('HU29 Solo admins');

    for (const userId of [ids.carla, ids.dani]) {
      const editing = await edit(id, { description: 'Mía' }, userId);
      expect(editing.status).toBe(400);
      expect(editing.body.errors).toEqual({
        form: 'Solo los administradores de la comunidad pueden hacerlo.',
      });
      expect((await remove(id, userId)).status).toBe(400);
    }
    expect((await edit(id, { description: 'Mía' })).status).toBe(401);
    const { rows } = await query('SELECT description FROM communities WHERE id = $1', [id]);
    expect(rows[0].description).toBe('Descripción');
  });

  test('test_RN_16_renameToAnExistingName_evenWithOtherCase_isRejected', async () => {
    await insertCommunity('HU29 Ocupado');
    const id = await insertCommunity('HU29 Libre');

    const response = await edit(id, { name: 'hu29 OCUPADO' }, ids.ana);

    expect(response.status).toBe(409);
    expect(response.body.errors).toEqual({
      name: 'Ya existe una comunidad con ese nombre. Elige otro.',
    });
    expect((await edit(id, { name: 'HU29 Renombrada' }, ids.ana)).body.name).toBe(
      'HU29 Renombrada',
    );
  });

  test('test_PA_51_01_admin_deletes_withPosts_andMembersAreNotified', async () => {
    const id = await insertCommunity('HU29 Para borrar');
    await query(
      "INSERT INTO community_posts (community_id, author_id, body) VALUES ($1, $2, 'Hola')",
      [id, ids.carla],
    );

    const response = await remove(id, ids.ana);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ deleted: true });
    expect((await request(app).get(`/communities/${id}`)).status).toBe(404);
    const posts = await query('SELECT 1 FROM community_posts WHERE community_id = $1', [id]);
    expect(posts.rowCount).toBe(0);
    const notified = await query(
      `SELECT recipient_id::text AS id FROM notifications
        WHERE type = 'community_deleted' AND related_kind = 'community' AND related_id = $1
        ORDER BY recipient_id`,
      [id],
    );
    // Sus miembros reciben el aviso; quien la elimina, no.
    expect(notified.rows.map((row) => row.id).sort()).toEqual([ids.bea, ids.carla].sort());
    await query("DELETE FROM notifications WHERE type = 'community_deleted' AND related_id = $1", [
      id,
    ]);
  });

  test('test_security_invalidIdAndInjection_doNothing', async () => {
    const id = await insertCommunity('HU29 Segura');
    expect((await remove('1 OR 1=1', ids.ana)).status).toBe(404);
    const name = "HU29 '; DROP TABLE communities; --";
    expect((await edit(id, { name }, ids.ana)).body.name).toBe(name);
  });
});
