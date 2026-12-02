// Pruebas de aceptación de la HU-27 · Seguir un tablero público, contra una base de datos
// PostgreSQL real.
const request = require('supertest');

const config = require('../../src/config');
const { createSessionToken } = require('../../src/auth/token');

const describeIfDatabase = process.env.DATABASE_URL ? describe : describe.skip;

describeIfDatabase('HU-27 · Seguir un tablero público (integración)', () => {
  let db;
  let app;
  const ids = {};

  const tokenFor = (userId) =>
    `Bearer ${createSessionToken({ id: userId, username: 'x', role: 'user' }, { secret: config.jwtSecret, expiresIn: '1h' })}`;
  const as = (call, userId) => (userId ? call.set('Authorization', tokenFor(userId)) : call);
  const follow = (boardId, userId) => as(request(app).put(`/boards/${boardId}/follow`), userId);
  const unfollow = (boardId, userId) =>
    as(request(app).delete(`/boards/${boardId}/follow`), userId);
  const followed = (userId) => as(request(app).get('/me/followed-boards'), userId);
  const view = (boardId, userId) => as(request(app).get(`/boards/${boardId}`), userId);
  const add = (boardId, body, userId) =>
    as(request(app).post(`/boards/${boardId}/items`).send(body), userId);
  const changePrivacy = (boardId, privacy, userId) =>
    as(request(app).patch(`/boards/${boardId}`).send({ privacy }), userId);

  async function cleanUp() {
    await db.pool.query("DELETE FROM albums WHERE external_id LIKE 'test-hu27-%'");
    await db.pool.query("DELETE FROM users WHERE email LIKE '%@hu27.test'");
  }

  async function insertUser(username) {
    const { rows } = await db.pool.query(
      `INSERT INTO users (name, username, email, password_hash, privacy_accepted_at)
       VALUES ($1, $1, $2, 'x', now()) RETURNING id::text AS id`,
      [username, `${username}@hu27.test`],
    );
    return rows[0].id;
  }

  async function insertBoard(ownerId, name, privacy) {
    const { rows } = await db.pool.query(
      'INSERT INTO boards (owner_id, name, privacy) VALUES ($1, $2, $3) RETURNING id::text AS id',
      [ownerId, name, privacy],
    );
    return rows[0].id;
  }

  const notifications = async (userId) =>
    (
      await db.pool.query(
        `SELECT type, related_kind AS kind, related_id::text AS "relatedId"
           FROM notifications WHERE recipient_id = $1 ORDER BY id`,
        [userId],
      )
    ).rows;

  beforeAll(async () => {
    db = require('../../src/db');
    const { createApp } = require('../../src/app');
    app = createApp({
      db,
      readRateLimit: { windowMs: 60_000, limit: 10_000 },
      boardChangesLimit: { windowMs: 60_000, limit: 10_000 },
    });
    await cleanUp();
    for (const name of ['ana', 'bea', 'carla']) ids[name] = await insertUser(`hu27_${name}`);
    // Bea es amiga de Ana.
    await db.pool.query(
      "INSERT INTO friendships (requester_id, recipient_id, status, responded_at) VALUES ($1, $2, 'accepted', now())",
      [ids.ana, ids.bea],
    );
    const albums = await db.pool.query(
      `INSERT INTO albums (title, type, external_id)
       VALUES ('Disco HU27', 'album', 'test-hu27-a'), ('Otro HU27', 'album', 'test-hu27-b'),
              ('Tercero HU27', 'album', 'test-hu27-c')
       RETURNING id::text AS id`,
    );
    [ids.album, ids.album2, ids.album3] = albums.rows.map((row) => row.id);
  });

  beforeEach(async () => {
    await db.pool.query('DELETE FROM blocks WHERE blocker_id = $1', [ids.ana]);
    await db.pool.query('DELETE FROM boards WHERE owner_id IN ($1, $2, $3)', [
      ids.ana,
      ids.bea,
      ids.carla,
    ]);
    await db.pool.query('DELETE FROM notifications WHERE recipient_id IN ($1, $2, $3)', [
      ids.ana,
      ids.bea,
      ids.carla,
    ]);
  });

  afterAll(async () => {
    await cleanUp();
    await db.pool.end();
  });

  test('test_PA_27_01_followPublicBoard_appearsInMyFollowedBoards', async () => {
    const board = await insertBoard(ids.ana, 'Carretera', 'public');

    const response = await follow(board, ids.carla);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ following: true, followersCount: 1 });
    expect((await view(board, ids.carla)).body).toMatchObject({
      canFollow: true,
      isFollowing: true,
      followersCount: 1,
    });
    const list = await followed(ids.carla);
    expect(list.body).toMatchObject({ total: 1, items: [{ id: board, name: 'Carretera' }] });
    expect(list.body.items[0]).toMatchObject({ username: 'hu27_ana', itemsCount: 0 });
    // Seguirlo otra vez no lo duplica.
    expect((await follow(board, ids.carla)).body.followersCount).toBe(1);
  });

  test('test_PA_27_02_ownerAddsContent_followersAreNotifiedOnce', async () => {
    const board = await insertBoard(ids.ana, 'Carretera', 'public');
    await follow(board, ids.carla);
    await follow(board, ids.bea);

    expect((await add(board, { kind: 'album', id: ids.album }, ids.ana)).status).toBe(201);
    await add(board, { kind: 'album', id: ids.album2 }, ids.ana);

    const expected = [{ type: 'board_updated', kind: 'board', relatedId: board }];
    expect(await notifications(ids.carla)).toEqual(expected);
    expect(await notifications(ids.bea)).toEqual(expected);
    // La dueña no se avisa a sí misma.
    expect(await notifications(ids.ana)).toEqual([]);

    // Cuando el aviso ya se ha enviado, el siguiente contenido nuevo vuelve a avisar.
    await db.pool.query('UPDATE notifications SET email_sent_at = now() WHERE recipient_id = $1', [
      ids.carla,
    ]);
    await add(board, { kind: 'album', id: ids.album3 }, ids.ana);
    expect(await notifications(ids.carla)).toHaveLength(2);
  });

  test('test_unfollow_disappearsFromListAndStopsNotifications', async () => {
    const board = await insertBoard(ids.ana, 'Carretera', 'public');
    await follow(board, ids.carla);
    await add(board, { kind: 'album', id: ids.album }, ids.ana);

    expect((await unfollow(board, ids.carla)).body).toEqual({
      following: false,
      followersCount: 0,
    });

    expect((await followed(ids.carla)).body).toMatchObject({ total: 0, items: [] });
    expect(await notifications(ids.carla)).toEqual([]);
    await add(board, { kind: 'album', id: ids.album2 }, ids.ana);
    expect(await notifications(ids.carla)).toEqual([]);
  });

  test('test_RN_15_notPublic_cannotBeFollowed_evenByAFriend', async () => {
    const friendsOnly = await insertBoard(ids.ana, 'Amigos', 'friends');
    const own = await insertBoard(ids.ana, 'Mío', 'public');

    const byFriend = await follow(friendsOnly, ids.bea);
    expect(byFriend.status).toBe(409);
    expect(byFriend.body.errors).toEqual({ form: 'Solo se pueden seguir los tableros públicos.' });
    // Quien no puede verlo recibe el mismo 404 que si no existiera.
    expect((await follow(friendsOnly, ids.carla)).status).toBe(404);
    expect((await follow(own, ids.ana)).status).toBe(409);
    expect((await follow(own)).status).toBe(401);
    expect((await view(friendsOnly, ids.bea)).body.canFollow).toBe(false);
  });

  test('test_RN_15_whenItStopsBeingPublic_itLeavesTheListOfThoseWithoutAccess', async () => {
    const board = await insertBoard(ids.ana, 'Carretera', 'public');
    await follow(board, ids.bea);
    await follow(board, ids.carla);

    await changePrivacy(board, 'friends', ids.ana);

    expect((await followed(ids.carla)).body.total).toBe(0);
    expect((await followed(ids.bea)).body.items.map((item) => item.id)).toEqual([board]);
    await changePrivacy(board, 'private', ids.ana);
    expect((await followed(ids.bea)).body.total).toBe(0);
  });

  test('test_RN_12_afterABlock_theBoardIsNoLongerFollowed', async () => {
    const board = await insertBoard(ids.ana, 'Carretera', 'public');
    await follow(board, ids.carla);

    await as(request(app).put('/users/hu27_carla/block'), ids.ana);

    expect((await followed(ids.carla)).body.total).toBe(0);
    expect((await follow(board, ids.carla)).status).toBe(404);
  });

  test('test_security_sqlInjectionInIdDoesNothing', async () => {
    const board = await insertBoard(ids.ana, 'Carretera', 'public');
    expect((await follow(`${board}; DELETE FROM boards`, ids.carla)).status).toBe(404);
    expect((await view(board, ids.carla)).status).toBe(200);
  });
});
