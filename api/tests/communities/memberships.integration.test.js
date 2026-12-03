// Pruebas de aceptación de HU-30 (unirse), HU-52 (solicitar acceso), HU-54 (responder solicitudes)
// y HU-53 (abandonar) contra una base de datos PostgreSQL real.
const request = require('supertest');

const config = require('../../src/config');
const { createSessionToken } = require('../../src/auth/token');

const describeIfDatabase = process.env.DATABASE_URL ? describe : describe.skip;

describeIfDatabase('Entrar y salir de una comunidad (integración)', () => {
  let db;
  let app;
  const ids = {};

  const tokenFor = (userId) =>
    `Bearer ${createSessionToken({ id: userId, username: 'x', role: 'user' }, { secret: config.jwtSecret, expiresIn: '1h' })}`;
  const as = (call, userId) => (userId ? call.set('Authorization', tokenFor(userId)) : call);
  const post = (path, userId) => as(request(app).post(path), userId);
  const view = (id, userId) => as(request(app).get(`/communities/${id}`), userId);
  const query = (sql, values) => db.pool.query(sql, values);

  async function cleanUp() {
    await query("DELETE FROM communities WHERE name ILIKE 'hu30 %'");
    await query("DELETE FROM users WHERE email LIKE '%@hu30.test'");
  }

  async function insertUser(username) {
    const { rows } = await query(
      `INSERT INTO users (name, username, email, password_hash, privacy_accepted_at)
       VALUES ($1, $1, $2, 'x', now()) RETURNING id::text AS id`,
      [username, `${username}@hu30.test`],
    );
    return rows[0].id;
  }

  /** Comunidad de Ana (administradora principal); `members` son [userId, rol, minutos atrás]. */
  async function insertCommunity(name, access, members = []) {
    const { rows } = await query(
      `INSERT INTO communities (name, description, access, creator_id)
       VALUES ($1, 'Descripción', $2, $3) RETURNING id::text AS id`,
      [name, access, ids.ana],
    );
    const id = rows[0].id;
    for (const [userId, role, minutes] of [[ids.ana, 'main_admin', 100], ...members]) {
      await query(
        `INSERT INTO community_memberships (community_id, user_id, role, joined_at)
         VALUES ($1, $2, $3, now() - make_interval(mins => $4))`,
        [id, userId, role, minutes],
      );
    }
    return id;
  }

  const roleOf = async (communityId, userId) =>
    (
      await query(
        'SELECT role FROM community_memberships WHERE community_id = $1 AND user_id = $2',
        [communityId, userId],
      )
    ).rows[0]?.role ?? null;

  const notifications = async (userId, type) =>
    (
      await query(
        'SELECT related_kind AS kind, related_id::text AS "relatedId" FROM notifications WHERE recipient_id = $1 AND type = $2',
        [userId, type],
      )
    ).rows;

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
      ids[name] = await insertUser(`hu30_${name}`);
  });

  afterAll(async () => {
    await query('DELETE FROM notifications WHERE recipient_id = ANY($1::bigint[])', [
      Object.values(ids),
    ]);
    await cleanUp();
    await db.pool.end();
  });

  test('test_PA_30_01_public_joinButton_makesYouAMember', async () => {
    const id = await insertCommunity('HU30 Pública', 'public');
    expect((await view(id, ids.bea)).body).toMatchObject({ entry: 'join', myRole: null });

    const response = await post(`/communities/${id}/join`, ids.bea);

    expect(response.status).toBe(200);
    expect(await roleOf(id, ids.bea)).toBe('member');
    expect((await view(id, ids.bea)).body).toMatchObject({
      entry: null,
      myRole: 'member',
      membersCount: 2,
    });
    expect((await post(`/communities/${id}/join`, ids.bea)).status).toBe(409);
    expect((await view(id)).body.entry).toBeNull();
  });

  test('test_PA_52_01_PA_54_01_private_requestReachesAdmins_andAcceptingMakesAMember', async () => {
    const id = await insertCommunity('HU30 Privada', 'private', [[ids.carla, 'admin', 50]]);
    const join = await post(`/communities/${id}/join`, ids.bea);
    expect(join.status).toBe(400);
    expect(join.body.errors.form).toBe(
      'Esta comunidad es privada: solicita el acceso a sus administradores.',
    );

    expect((await post(`/communities/${id}/requests`, ids.bea)).status).toBe(201);
    expect((await view(id, ids.bea)).body.entry).toBe('pending');
    expect((await post(`/communities/${id}/requests`, ids.bea)).status).toBe(409);
    // Les llega a sus dos administradores.
    const requestId = (
      await query('SELECT id::text AS id FROM community_requests WHERE community_id = $1', [id])
    ).rows[0].id;
    for (const admin of [ids.ana, ids.carla]) {
      expect(await notifications(admin, 'access_request')).toContainEqual({
        kind: 'community_request',
        relatedId: requestId,
      });
    }
    expect((await view(id, ids.ana)).body.pendingRequests).toBe(1);
    const list = await as(request(app).get(`/communities/${id}/requests`), ids.carla);
    expect(list.body.items).toEqual([
      expect.objectContaining({ id: requestId, username: 'hu30_bea', expulsions: 0 }),
    ]);

    const accept = await post(`/communities/${id}/requests/${requestId}/accept`, ids.carla);

    expect(accept.body).toEqual({ status: 'accepted' });
    expect(await roleOf(id, ids.bea)).toBe('member');
    expect(await notifications(ids.bea, 'access_response')).toContainEqual({
      kind: 'community_request',
      relatedId: requestId,
    });
    expect((await post(`/communities/${id}/requests/${requestId}/reject`, ids.carla)).status).toBe(
      404,
    );
  });

  test('test_PA_54_02_rejected_isNotAdded_butIsNotified', async () => {
    const id = await insertCommunity('HU30 Rechazo', 'private');
    await post(`/communities/${id}/requests`, ids.dani);
    const requestId = (
      await query('SELECT id::text AS id FROM community_requests WHERE community_id = $1', [id])
    ).rows[0].id;

    expect((await post(`/communities/${id}/requests/${requestId}/reject`, ids.ana)).body).toEqual({
      status: 'rejected',
    });

    expect(await roleOf(id, ids.dani)).toBeNull();
    expect(await notifications(ids.dani, 'access_response')).toContainEqual({
      kind: 'community_request',
      relatedId: requestId,
    });
    // Después puede volver a pedirlo.
    expect((await view(id, ids.dani)).body.entry).toBe('request');
  });

  test('test_RN_13_onlyAdmins_seeAndAnswerRequests', async () => {
    const id = await insertCommunity('HU30 Solo admins', 'private', [[ids.carla, 'member', 10]]);
    await post(`/communities/${id}/requests`, ids.bea);
    const requestId = (
      await query('SELECT id::text AS id FROM community_requests WHERE community_id = $1', [id])
    ).rows[0].id;

    expect((await as(request(app).get(`/communities/${id}/requests`), ids.carla)).status).toBe(400);
    expect((await post(`/communities/${id}/requests/${requestId}/accept`, ids.carla)).status).toBe(
      400,
    );
    expect((await view(id, ids.carla)).body.pendingRequests).toBeNull();
    expect(await roleOf(id, ids.bea)).toBeNull();
  });

  test('test_PA_32_02_03_RN_17_expelledOnce_mustRequest_twice_cannot', async () => {
    const id = await insertCommunity('HU30 Expulsiones', 'public');
    await query(
      'INSERT INTO community_expulsions (community_id, user_id, expelled_by) VALUES ($1, $2, $3)',
      [id, ids.dani, ids.ana],
    );
    expect((await view(id, ids.dani)).body.entry).toBe('request');
    expect((await post(`/communities/${id}/join`, ids.dani)).status).toBe(400);
    expect((await post(`/communities/${id}/requests`, ids.dani)).status).toBe(201);

    await query(
      "UPDATE community_requests SET status = 'rejected', answered_at = now() WHERE community_id = $1",
      [id],
    );
    await query(
      'INSERT INTO community_expulsions (community_id, user_id, expelled_by) VALUES ($1, $2, $3)',
      [id, ids.dani, ids.ana],
    );
    expect((await view(id, ids.dani)).body.entry).toBe('banned');
    const again = await post(`/communities/${id}/requests`, ids.dani);
    expect(again.status).toBe(400);
    expect(again.body.errors.form).toBe('Ya no puedes solicitar el acceso a esta comunidad.');
  });

  test('test_PA_53_01_member_leaves', async () => {
    const id = await insertCommunity('HU30 Salir', 'public', [[ids.bea, 'member', 10]]);

    expect((await post(`/communities/${id}/leave`, ids.bea)).body).toEqual({ left: true });

    expect(await roleOf(id, ids.bea)).toBeNull();
    expect((await post(`/communities/${id}/leave`, ids.bea)).status).toBe(400);
  });

  test('test_PA_53_02_RN_24_creatorLeaves_oldestAdminBecomesMain', async () => {
    const id = await insertCommunity('HU30 Relevo', 'public', [
      [ids.bea, 'admin', 30],
      [ids.carla, 'admin', 60],
      [ids.dani, 'member', 90],
    ]);

    expect((await post(`/communities/${id}/leave`, ids.ana)).status).toBe(200);

    // Carla es la administradora más antigua: pasa a ser la principal.
    expect(await roleOf(id, ids.carla)).toBe('main_admin');
    expect(await roleOf(id, ids.bea)).toBe('admin');
    expect(await roleOf(id, ids.ana)).toBeNull();
  });

  test('test_PA_53_03_RN_04_onlyAdmin_cannotLeave', async () => {
    const id = await insertCommunity('HU30 Único admin', 'public', [[ids.bea, 'member', 10]]);

    const response = await post(`/communities/${id}/leave`, ids.ana);

    expect(response.status).toBe(409);
    expect(response.body.errors.form).toBe(
      'Eres el único administrador: antes de irte, nombra a otro administrador o elimina la comunidad.',
    );
    expect(await roleOf(id, ids.ana)).toBe('main_admin');
  });

  test('test_security_withoutSession_invalidIds_doNothing', async () => {
    const id = await insertCommunity('HU30 Segura', 'public');
    expect((await post(`/communities/${id}/join`)).status).toBe(401);
    expect((await post('/communities/1 OR 1=1/join', ids.bea)).status).toBe(404);
    expect((await post(`/communities/${id}/requests/1 OR 1=1/accept`, ids.ana)).status).toBe(404);
  });
});
