// Pruebas de aceptación de HU-14 · Crear una comunidad contra una base de datos PostgreSQL real.
const request = require('supertest');

const config = require('../../src/config');
const { createSessionToken } = require('../../src/auth/token');

const describeIfDatabase = process.env.DATABASE_URL ? describe : describe.skip;
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(32),
]);

describeIfDatabase('HU-14 · Crear una comunidad (integración)', () => {
  let db;
  let app;
  const ids = {};

  const tokenFor = (userId) =>
    `Bearer ${createSessionToken({ id: userId, username: 'x', role: 'user' }, { secret: config.jwtSecret, expiresIn: '1h' })}`;
  const as = (call, userId) => (userId ? call.set('Authorization', tokenFor(userId)) : call);
  const create = (body, userId) => as(request(app).post('/communities').send(body), userId);
  const valid = (name) => ({
    name,
    description: 'Para compartir música de madrugada',
    rules: '1. Respeto\n2. Nada de spam',
    access: 'private',
  });

  async function cleanUp() {
    await db.pool.query("DELETE FROM communities WHERE name ILIKE 'hu14 %'");
    await db.pool.query("DELETE FROM users WHERE email LIKE '%@hu14.test'");
  }

  async function insertUser(username) {
    const { rows } = await db.pool.query(
      `INSERT INTO users (name, username, email, password_hash, privacy_accepted_at)
       VALUES ($1, $1, $2, 'x', now()) RETURNING id::text AS id`,
      [username, `${username}@hu14.test`],
    );
    return rows[0].id;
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
    ids.ana = await insertUser('hu14_ana');
    ids.bea = await insertUser('hu14_bea');
  });

  afterAll(async () => {
    await cleanUp();
    await db.pool.end();
  });

  test('test_PA_14_01_create_andTheCreatorIsItsMainAdmin', async () => {
    const created = await create(valid('HU14 Indie de madrugada'), ids.ana);

    expect(created.status).toBe(201);
    ids.community = created.body.id;
    const community = (await as(request(app).get(`/communities/${ids.community}`), ids.ana)).body;
    expect(community).toMatchObject({
      name: 'HU14 Indie de madrugada',
      description: 'Para compartir música de madrugada',
      rules: '1. Respeto\n2. Nada de spam',
      access: 'private',
      membersCount: 1,
      myRole: 'main_admin',
      creator: { username: 'hu14_ana' },
      imageUrl: null,
    });
    const { rows } = await db.pool.query(
      'SELECT user_id::text AS id, role FROM community_memberships WHERE community_id = $1',
      [ids.community],
    );
    expect(rows).toEqual([{ id: ids.ana, role: 'main_admin' }]);
    expect((await as(request(app).get('/me/communities'), ids.ana)).body.items).toEqual([
      expect.objectContaining({ id: ids.community, myRole: 'main_admin' }),
    ]);
    // Otra persona la ve, pero no es miembro.
    expect(
      (await as(request(app).get(`/communities/${ids.community}`), ids.bea)).body.myRole,
    ).toBeNull();
  });

  test('test_PA_14_02_repeatedName_evenWithOtherCase_asksForAnother', async () => {
    for (const name of ['HU14 Indie de madrugada', 'hu14 INDIE DE MADRUGADA']) {
      const response = await create(valid(name), ids.bea);
      expect(response.status).toBe(409);
      expect(response.body.errors).toEqual({
        name: 'Ya existe una comunidad con ese nombre. Elige otro.',
      });
    }
    const both = await Promise.all([1, 2].map(() => create(valid('HU14 A la vez'), ids.bea)));
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  test('test_PA_14_01_image_onlyByItsAdmins', async () => {
    const put = (userId, body = PNG) =>
      as(
        request(app)
          .put(`/communities/${ids.community}/image`)
          .set('Content-Type', 'image/png')
          .send(body),
        userId,
      );
    expect((await put(ids.bea)).status).toBe(400);
    const saved = await put(ids.ana);
    expect(saved.status).toBe(200);
    expect(saved.body.imageUrl).toMatch(
      new RegExp(`^/communities/${ids.community}/image\\?v=\\d+$`),
    );
    const image = await request(app).get(`/communities/${ids.community}/image`);
    expect(image.headers['content-type']).toBe('image/png');
    expect(Buffer.compare(image.body, PNG)).toBe(0);
    expect(
      (await as(request(app).get(`/communities/${ids.community}`), ids.bea)).body.imageUrl,
    ).toBe(saved.body.imageUrl);
  });

  test('test_list_showsAllCommunities_withMembersAndMyRole', async () => {
    const list = (await as(request(app).get('/communities'), ids.ana)).body;
    expect(list.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: ids.community, membersCount: 1, myRole: 'main_admin' }),
      ]),
    );
  });

  test('test_security_needsLogin_invalidData_andTextStoredAsIs', async () => {
    expect((await create(valid('HU14 Visitante'))).status).toBe(401);
    const invalid = await create({ name: '', description: '', access: 'all' }, ids.ana);
    expect(invalid.status).toBe(400);
    expect(Object.keys(invalid.body.errors).sort()).toEqual(['access', 'description', 'name']);
    const name = "HU14 <script>alert(1)</script>'; DROP TABLE communities; --";
    const created = await create(valid(name), ids.ana);
    expect((await request(app).get(`/communities/${created.body.id}`)).body.name).toBe(name);
    expect((await request(app).get('/communities/1 OR 1=1')).status).toBe(404);
  });
});
