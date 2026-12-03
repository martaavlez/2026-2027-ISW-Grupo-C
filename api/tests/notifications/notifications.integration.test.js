// Pruebas de aceptación de HU-11 · Avisos en la web contra una base de datos PostgreSQL real.
const request = require('supertest');

const config = require('../../src/config');
const { createSessionToken } = require('../../src/auth/token');

const describeIfDatabase = process.env.DATABASE_URL ? describe : describe.skip;

describeIfDatabase('HU-11 · Avisos en la web (integración)', () => {
  let db;
  let app;
  const ids = {};

  const tokenFor = (userId) =>
    `Bearer ${createSessionToken({ id: userId, username: 'x', role: 'user' }, { secret: config.jwtSecret, expiresIn: '1h' })}`;
  const as = (call, userId) => (userId ? call.set('Authorization', tokenFor(userId)) : call);
  const feed = (userId) => as(request(app).get('/me/notifications'), userId);
  const query = (sql, values) => db.pool.query(sql, values);

  async function cleanUp() {
    await query("DELETE FROM communities WHERE name ILIKE 'hu11 %'");
    await query("DELETE FROM users WHERE email LIKE '%@hu11.test'");
  }

  async function insertUser(username) {
    const { rows } = await query(
      `INSERT INTO users (name, username, email, password_hash, privacy_accepted_at)
       VALUES ($1, $1, $2, 'x', now()) RETURNING id::text AS id`,
      [username, `${username}@hu11.test`],
    );
    return rows[0].id;
  }

  const notify = (recipient, type, kind, relatedId, minutesAgo) =>
    query(
      `INSERT INTO notifications (recipient_id, type, related_kind, related_id, created_at)
       VALUES ($1, $2, $3, $4, now() - make_interval(mins => $5))`,
      [recipient, type, kind, relatedId, minutesAgo],
    );

  beforeAll(async () => {
    db = require('../../src/db');
    const { createApp } = require('../../src/app');
    app = createApp({
      db,
      readRateLimit: { windowMs: 60_000, limit: 10_000 },
      boardChangesLimit: { windowMs: 60_000, limit: 10_000 },
    });
    await cleanUp();
    for (const name of ['yo', 'ana', 'bea', 'bloqueada'])
      ids[name] = await insertUser(`hu11_${name}`);
  });

  afterAll(async () => {
    await cleanUp();
    await db.pool.end();
  });

  test('test_HU_11_feed_tellsWhoAndWhat_newestFirst_andHidesBlockedUsers', async () => {
    const board = await query(
      "INSERT INTO boards (owner_id, name, privacy) VALUES ($1, 'Carretera', 'public') RETURNING id",
      [ids.ana],
    );
    const community = await query(
      "INSERT INTO communities (name, description, access) VALUES ('HU11 Indie', 'x', 'private') RETURNING id",
    );
    const communityId = String(community.rows[0].id);
    const invitation = await query(
      "INSERT INTO community_requests (community_id, user_id, kind) VALUES ($1, $2, 'invitation') RETURNING id",
      [communityId, ids.yo],
    );
    const access = await query(
      "INSERT INTO community_requests (community_id, user_id, kind) VALUES ($1, $2, 'request') RETURNING id",
      [communityId, ids.bea],
    );
    const expulsion = await query(
      "INSERT INTO community_expulsions (community_id, user_id, reason) VALUES ($1, $2, 'Spam') RETURNING id",
      [communityId, ids.yo],
    );
    await notify(ids.yo, 'new_follower', 'user', ids.ana, 60);
    await notify(ids.yo, 'board_updated', 'board', board.rows[0].id, 50);
    await notify(ids.yo, 'community_invitation', 'community_request', invitation.rows[0].id, 40);
    await notify(ids.yo, 'access_request', 'community_request', access.rows[0].id, 30);
    await notify(ids.yo, 'community_expulsion', 'community_expulsion', expulsion.rows[0].id, 20);
    await notify(ids.yo, 'new_follower', 'user', ids.bloqueada, 10);
    await query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [
      ids.yo,
      ids.bloqueada,
    ]);

    const response = await feed(ids.yo);

    expect(response.status).toBe(200);
    expect(response.body.total).toBe(5);
    expect(response.body.unread).toBe(6);
    const [expelled, accessRequest, invited, boardUpdated, follower] = response.body.items;
    expect(expelled).toMatchObject({
      type: 'community_expulsion',
      community: { id: communityId, name: 'HU11 Indie' },
      reason: 'Spam',
      read: false,
    });
    expect(accessRequest).toMatchObject({
      type: 'access_request',
      user: { username: 'hu11_bea' },
      community: { name: 'HU11 Indie' },
      requestStatus: 'pending',
    });
    expect(invited).toMatchObject({
      type: 'community_invitation',
      community: { name: 'HU11 Indie' },
      invitationId: String(invitation.rows[0].id),
    });
    expect(boardUpdated).toMatchObject({
      type: 'board_updated',
      board: { name: 'Carretera', owner: 'hu11_ana' },
    });
    expect(follower).toMatchObject({ type: 'new_follower', user: { username: 'hu11_ana' } });
  });

  test('test_HU_11_openingTheBell_marksThemRead_andOthersAreUntouched', async () => {
    await notify(ids.bea, 'new_follower', 'user', ids.ana, 5);
    expect(
      (await as(request(app).get('/me/notifications/unread'), ids.yo)).body.unread,
    ).toBeGreaterThan(0);

    expect((await as(request(app).post('/me/notifications/read'), ids.yo)).body).toEqual({
      unread: 0,
    });

    expect((await as(request(app).get('/me/notifications/unread'), ids.yo)).body).toEqual({
      unread: 0,
    });
    expect((await feed(ids.yo)).body.items.every((item) => item.read)).toBe(true);
    expect((await as(request(app).get('/me/notifications/unread'), ids.bea)).body.unread).toBe(1);
  });

  test('test_HU_27_afterSeeingTheBoardNotice_newContentNotifiesAgain', async () => {
    const board = await query(
      "INSERT INTO boards (owner_id, name, privacy) VALUES ($1, 'Avisos', 'public') RETURNING id::text AS id",
      [ids.ana],
    );
    const boardId = board.rows[0].id;
    const albums = await query(
      `INSERT INTO albums (title, type, external_id) VALUES ('A HU11', 'album', 'test-hu11-a'),
              ('B HU11', 'album', 'test-hu11-b') RETURNING id::text AS id`,
    );
    await as(request(app).put(`/boards/${boardId}/follow`), ids.bea);
    const add = (albumId) =>
      as(
        request(app).post(`/boards/${boardId}/items`).send({ kind: 'album', id: albumId }),
        ids.ana,
      );
    const boardNotices = async () =>
      (
        await query(
          "SELECT 1 FROM notifications WHERE recipient_id = $1 AND type = 'board_updated' AND related_id = $2",
          [ids.bea, boardId],
        )
      ).rowCount;

    await add(albums.rows[0].id);
    await as(request(app).post('/me/notifications/read'), ids.bea);
    await add(albums.rows[1].id);

    expect(await boardNotices()).toBe(2);
    await query("DELETE FROM albums WHERE external_id LIKE 'test-hu11-%'");
  });

  test('test_withoutSession_needsLogin', async () => {
    expect((await feed()).status).toBe(401);
    expect((await request(app).post('/me/notifications/read')).status).toBe(401);
  });
});
