// Pruebas de aceptación de HU-31 (invitar), HU-55 (nombrar administrador) y HU-32 (expulsar a un
// miembro) contra una base de datos PostgreSQL real.
const request = require('supertest');

const config = require('../../src/config');
const { createSessionToken } = require('../../src/auth/token');

const describeIfDatabase = process.env.DATABASE_URL ? describe : describe.skip;

describeIfDatabase('Gestionar los miembros de una comunidad (integración)', () => {
  let db;
  let app;
  const ids = {};

  const tokenFor = (userId) =>
    `Bearer ${createSessionToken({ id: userId, username: 'x', role: 'user' }, { secret: config.jwtSecret, expiresIn: '1h' })}`;
  const as = (call, userId) => (userId ? call.set('Authorization', tokenFor(userId)) : call);
  const post = (path, body, userId) => as(request(app).post(path).send(body), userId);
  const query = (sql, values) => db.pool.query(sql, values);

  async function cleanUp() {
    await query("DELETE FROM communities WHERE name ILIKE 'hu31 %'");
    await query("DELETE FROM users WHERE email LIKE '%@hu31.test'");
  }

  async function insertUser(username) {
    const { rows } = await query(
      `INSERT INTO users (name, username, email, password_hash, privacy_accepted_at)
       VALUES ($1, $1, $2, 'x', now()) RETURNING id::text AS id`,
      [username, `${username}@hu31.test`],
    );
    return rows[0].id;
  }

  /** Ana es la creadora (principal); Bea, administradora; Carla, miembro. */
  async function insertCommunity(name, access = 'private') {
    const { rows } = await query(
      `INSERT INTO communities (name, description, access, creator_id)
       VALUES ($1, 'Descripción', $2, $3) RETURNING id::text AS id`,
      [name, access, ids.ana],
    );
    const id = rows[0].id;
    await query(
      `INSERT INTO community_memberships (community_id, user_id, role)
       VALUES ($1, $2, 'main_admin'), ($1, $3, 'admin'), ($1, $4, 'member')`,
      [id, ids.ana, ids.bea, ids.carla],
    );
    return id;
  }

  const roleOf = async (communityId, userId) =>
    (
      await query(
        'SELECT role FROM community_memberships WHERE community_id = $1 AND user_id = $2',
        [communityId, userId],
      )
    ).rows[0]?.role ?? null;

  beforeAll(async () => {
    db = require('../../src/db');
    const { createApp } = require('../../src/app');
    app = createApp({
      db,
      readRateLimit: { windowMs: 60_000, limit: 10_000 },
      communityChangesLimit: { windowMs: 60_000, limit: 10_000 },
    });
    await cleanUp();
    for (const name of ['ana', 'bea', 'carla', 'dani', 'eva']) {
      ids[name] = await insertUser(`hu31_${name}`);
    }
  });

  afterAll(async () => {
    await query('DELETE FROM notifications WHERE recipient_id = ANY($1::bigint[])', [
      Object.values(ids),
    ]);
    await cleanUp();
    await db.pool.end();
  });

  test('test_PA_31_01_invitation_canBeAcceptedOrRejected', async () => {
    const id = await insertCommunity('HU31 Invitaciones');

    expect(
      (await post(`/communities/${id}/invitations`, { username: 'hu31_dani' }, ids.bea)).status,
    ).toBe(201);
    expect(
      (await post(`/communities/${id}/invitations`, { username: 'hu31_eva' }, ids.ana)).status,
    ).toBe(201);
    // Le llega el aviso y la ve en la comunidad y en su lista de invitaciones.
    const notice = await query(
      "SELECT 1 FROM notifications WHERE recipient_id = $1 AND type = 'community_invitation'",
      [ids.dani],
    );
    expect(notice.rowCount).toBe(1);
    const page = (await as(request(app).get(`/communities/${id}`), ids.dani)).body;
    expect(page.entry).toBe('invited');
    const mine = (await as(request(app).get('/me/community-invitations'), ids.dani)).body;
    expect(mine.items).toEqual([
      expect.objectContaining({
        id: page.invitationId,
        communityId: id,
        name: 'HU31 Invitaciones',
      }),
    ]);

    const accepted = await post(
      `/me/community-invitations/${page.invitationId}/accept`,
      {},
      ids.dani,
    );
    expect(accepted.body).toEqual({ role: 'member', communityId: id });
    expect(await roleOf(id, ids.dani)).toBe('member');

    const evaInvitation = (await as(request(app).get(`/communities/${id}`), ids.eva)).body
      .invitationId;
    expect(
      (await post(`/me/community-invitations/${evaInvitation}/reject`, {}, ids.eva)).body,
    ).toEqual({
      status: 'rejected',
      communityId: id,
    });
    expect(await roleOf(id, ids.eva)).toBeNull();
    // Nadie responde la invitación de otro.
    expect(
      (await post(`/me/community-invitations/${evaInvitation}/accept`, {}, ids.dani)).status,
    ).toBe(404);
  });

  test('test_invite_memberTwice_unknown_orByAMember_isRejected', async () => {
    const id = await insertCommunity('HU31 Invitar mal');
    const member = await post(
      `/communities/${id}/invitations`,
      { username: 'hu31_carla' },
      ids.ana,
    );
    expect(member.status).toBe(409);
    expect(member.body.errors).toEqual({ username: 'Ya es miembro de la comunidad.' });
    await post(`/communities/${id}/invitations`, { username: 'hu31_dani' }, ids.ana);
    expect(
      (await post(`/communities/${id}/invitations`, { username: 'hu31_dani' }, ids.ana)).status,
    ).toBe(409);
    expect(
      (await post(`/communities/${id}/invitations`, { username: 'hu31_nadie' }, ids.ana)).status,
    ).toBe(404);
    expect(
      (await post(`/communities/${id}/invitations`, { username: 'hu31_eva' }, ids.carla)).status,
    ).toBe(400);
  });

  test('test_PA_55_01_RN_24_namedAdmin_canManage_butNotTheCreator', async () => {
    const id = await insertCommunity('HU31 Administradores');

    expect(
      (await as(request(app).put(`/communities/${id}/members/hu31_carla/admin`), ids.bea)).body,
    ).toEqual({
      role: 'admin',
    });
    expect(await roleOf(id, ids.carla)).toBe('admin');
    // Carla ya tiene permisos: puede ver las solicitudes, pero no tocar a la creadora.
    expect((await as(request(app).get(`/communities/${id}/requests`), ids.carla)).status).toBe(200);
    const demoteCreator = await as(
      request(app).delete(`/communities/${id}/members/hu31_ana/admin`),
      ids.carla,
    );
    expect(demoteCreator.status).toBe(400);
    expect(demoteCreator.body.errors.form).toBe(
      'Nadie puede expulsar al creador de la comunidad ni quitarle el rol de administrador.',
    );
    expect(
      (await post(`/communities/${id}/members/hu31_ana/expel`, { reason: 'x' }, ids.carla)).status,
    ).toBe(400);
    expect(await roleOf(id, ids.ana)).toBe('main_admin');
    // Quitar el rol a otro administrador solo puede la principal.
    expect(
      (await as(request(app).delete(`/communities/${id}/members/hu31_carla/admin`), ids.bea))
        .status,
    ).toBe(400);
    expect(
      (await as(request(app).delete(`/communities/${id}/members/hu31_carla/admin`), ids.ana)).body,
    ).toEqual({
      role: 'member',
    });
  });

  test('test_PA_32_01_02_03_expel_withReason_secondChance_thenNoMore', async () => {
    const id = await insertCommunity('HU31 Expulsar');

    const first = await post(
      `/communities/${id}/members/hu31_carla/expel`,
      { reason: ' Spam ' },
      ids.bea,
    );

    expect(first.body).toEqual({ expelled: true });
    expect(await roleOf(id, ids.carla)).toBeNull();
    const expulsion = await query(
      'SELECT id::text AS id, reason, expelled_by::text AS by FROM community_expulsions WHERE community_id = $1 AND user_id = $2',
      [id, ids.carla],
    );
    expect(expulsion.rows[0]).toMatchObject({ reason: 'Spam', by: ids.bea });
    const notice = await query(
      `SELECT related_kind AS kind, related_id::text AS "relatedId" FROM notifications
        WHERE recipient_id = $1 AND type = 'community_expulsion'`,
      [ids.carla],
    );
    expect(notice.rows).toEqual([{ kind: 'community_expulsion', relatedId: expulsion.rows[0].id }]);

    // PA-32-02: puede volver a pedirlo y llega a los administradores.
    expect((await post(`/communities/${id}/requests`, {}, ids.carla)).status).toBe(201);
    const requestId = (await as(request(app).get(`/communities/${id}/requests`), ids.ana)).body
      .items[0].id;
    await post(`/communities/${id}/requests/${requestId}/accept`, {}, ids.ana);
    expect(await roleOf(id, ids.carla)).toBe('member');

    // PA-32-03: tras la segunda expulsión, recibe el aviso y ya no puede pedirlo.
    await post(`/communities/${id}/members/hu31_carla/expel`, { reason: 'Otra vez spam' }, ids.ana);
    const notices = await query(
      "SELECT 1 FROM notifications WHERE recipient_id = $1 AND type = 'community_expulsion'",
      [ids.carla],
    );
    expect(notices.rowCount).toBe(2);
    expect((await as(request(app).get(`/communities/${id}`), ids.carla)).body.entry).toBe('banned');
    expect((await post(`/communities/${id}/requests`, {}, ids.carla)).status).toBe(400);
  });

  test('test_expel_needsReason_andMembersOnlySeePrivateMembers', async () => {
    const id = await insertCommunity('HU31 Motivo');
    const noReason = await post(
      `/communities/${id}/members/hu31_carla/expel`,
      { reason: '  ' },
      ids.ana,
    );
    expect(noReason.status).toBe(400);
    expect(noReason.body.errors).toEqual({ reason: 'Indica el motivo de la expulsión.' });
    expect(
      (await post(`/communities/${id}/members/hu31_carla/expel`, { reason: 'x' }, ids.carla))
        .status,
    ).toBe(400);

    const members = (await as(request(app).get(`/communities/${id}/members`), ids.carla)).body;
    expect(members.items.map((member) => [member.username, member.role])).toEqual([
      ['hu31_ana', 'main_admin'],
      ['hu31_bea', 'admin'],
      ['hu31_carla', 'member'],
    ]);
    expect((await as(request(app).get(`/communities/${id}/members`), ids.dani)).status).toBe(400);
    const open = await insertCommunity('HU31 Abierta', 'public');
    expect((await request(app).get(`/communities/${open}/members`)).body.items).toHaveLength(3);
  });

  test('test_security_injectionInUsernameOrReason_isHarmless', async () => {
    const id = await insertCommunity('HU31 Segura');
    expect(
      (await post(`/communities/${id}/invitations`, { username: "x' OR '1'='1" }, ids.ana)).status,
    ).toBe(404);
    const reason = "<script>alert(1)</script>'; DROP TABLE users; --";
    await post(`/communities/${id}/members/hu31_carla/expel`, { reason }, ids.ana);
    const { rows } = await query(
      'SELECT reason FROM community_expulsions WHERE community_id = $1',
      [id],
    );
    expect(rows[0].reason).toBe(reason);
  });
});
