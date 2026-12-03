// Pruebas de aceptación de HU-33 (publicar), HU-38 (denunciar una publicación) y HU-39 (moderar)
// contra una base de datos PostgreSQL real.
const request = require('supertest');

const config = require('../../src/config');
const { createSessionToken } = require('../../src/auth/token');

const describeIfDatabase = process.env.DATABASE_URL ? describe : describe.skip;

describeIfDatabase('Publicaciones de una comunidad (integración)', () => {
  let db;
  let app;
  const ids = {};

  const tokenFor = (userId) =>
    `Bearer ${createSessionToken({ id: userId, username: 'x', role: 'user' }, { secret: config.jwtSecret, expiresIn: '1h' })}`;
  const as = (call, userId) => (userId ? call.set('Authorization', tokenFor(userId)) : call);
  const posts = (id, userId) => as(request(app).get(`/communities/${id}/posts`), userId);
  const publish = (id, body, userId) =>
    as(request(app).post(`/communities/${id}/posts`).send(body), userId);
  const query = (sql, values) => db.pool.query(sql, values);

  async function cleanUp() {
    await query("DELETE FROM communities WHERE name ILIKE 'hu33 %'");
    await query("DELETE FROM albums WHERE external_id LIKE 'test-hu33-%'");
    await query("DELETE FROM users WHERE email LIKE '%@hu33.test'");
  }

  async function insertUser(username) {
    const { rows } = await query(
      `INSERT INTO users (name, username, email, password_hash, privacy_accepted_at)
       VALUES ($1, $1, $2, 'x', now()) RETURNING id::text AS id`,
      [username, `${username}@hu33.test`],
    );
    return rows[0].id;
  }

  /** Ana administra; Bea y Carla son miembros; Dani no. */
  async function insertCommunity(name, access) {
    const { rows } = await query(
      `INSERT INTO communities (name, description, access) VALUES ($1, 'x', $2) RETURNING id::text AS id`,
      [name, access],
    );
    const id = rows[0].id;
    await query(
      `INSERT INTO community_memberships (community_id, user_id, role)
       VALUES ($1, $2, 'main_admin'), ($1, $3, 'member'), ($1, $4, 'member')`,
      [id, ids.ana, ids.bea, ids.carla],
    );
    return id;
  }

  const notices = async (userId, type) =>
    (
      await query(
        'SELECT related_id::text AS id FROM notifications WHERE recipient_id = $1 AND type = $2',
        [userId, type],
      )
    ).rows.map((row) => row.id);

  beforeAll(async () => {
    db = require('../../src/db');
    const { createApp } = require('../../src/app');
    app = createApp({
      db,
      readRateLimit: { windowMs: 60_000, limit: 10_000 },
      postChangesLimit: { windowMs: 60_000, limit: 10_000 },
    });
    await cleanUp();
    for (const name of ['ana', 'bea', 'carla', 'dani'])
      ids[name] = await insertUser(`hu33_${name}`);
    const album = await query(
      `INSERT INTO albums (title, type, external_id) VALUES ('Disco HU33', 'album', 'test-hu33-a') RETURNING id::text AS id`,
    );
    ids.album = album.rows[0].id;
    const song = await query(
      `INSERT INTO songs (title, album_id, duration_seconds, external_id) VALUES ('Canción HU33', $1, 200, 'test-hu33-s') RETURNING id::text AS id`,
      [ids.album],
    );
    ids.song = song.rows[0].id;
  });

  afterAll(async () => {
    await query('DELETE FROM notifications WHERE recipient_id = ANY($1::bigint[])', [
      [ids.ana, ids.bea, ids.carla, ids.dani],
    ]);
    await cleanUp();
    await db.pool.end();
  });

  test('test_PA_33_01_postWithASong_isSeenByAllMembers', async () => {
    const id = await insertCommunity('HU33 Privada', 'private');

    const created = await publish(
      id,
      { body: 'Escuchad esta', kind: 'song', itemId: ids.song },
      ids.bea,
    );

    expect(created.status).toBe(201);
    for (const member of [ids.ana, ids.carla]) {
      const page = (await posts(id, member)).body;
      expect(page.items[0]).toMatchObject({
        body: 'Escuchad esta',
        author: { username: 'hu33_bea' },
        item: { kind: 'song', id: ids.song, title: 'Canción HU33' },
        isMine: false,
      });
    }
    expect((await posts(id, ids.bea)).body.items[0].isMine).toBe(true);
  });

  test('test_PA_33_03_RN_17_notMemberOfPrivate_cannotSeeOrPost', async () => {
    const id = await insertCommunity('HU33 Cerrada', 'private');
    await publish(id, { body: 'Solo miembros' }, ids.bea);

    const page = await posts(id, ids.dani);

    expect(page.status).toBe(400);
    expect(page.body.items).toBeUndefined();
    expect((await posts(id)).status).toBe(400);
    expect((await publish(id, { body: 'Hola' }, ids.dani)).status).toBe(400);
    const open = await insertCommunity('HU33 Abierta', 'public');
    await publish(open, { body: 'Para todos' }, ids.bea);
    expect((await posts(open)).body).toMatchObject({ total: 1, canPost: false });
  });

  test('test_PA_33_02_authorDeletes_andItIsNoLongerSeen', async () => {
    const id = await insertCommunity('HU33 Borrar', 'public');
    const postId = (await publish(id, { body: 'Me equivoqué' }, ids.bea)).body.id;
    expect(
      (await as(request(app).delete(`/communities/${id}/posts/${postId}`), ids.carla)).status,
    ).toBe(400);

    expect(
      (await as(request(app).delete(`/communities/${id}/posts/${postId}`), ids.bea)).body,
    ).toEqual({ deleted: true });

    expect((await posts(id, ids.ana)).body.total).toBe(0);
  });

  test('test_PA_38_01_02_PA_39_01_02_report_reachesAdmins_andRemovingNotifiesTheAuthor', async () => {
    const id = await insertCommunity('HU33 Denuncias', 'public');
    const postId = (await publish(id, { body: 'Insultos' }, ids.bea)).body.id;

    const report = await as(
      request(app).post(`/communities/${id}/posts/${postId}/report`).send({ reason: 'offensive' }),
      ids.carla,
    );

    expect(report.status).toBe(201);
    expect(await notices(ids.ana, 'community_report')).toContain(id);
    const again = await as(
      request(app).post(`/communities/${id}/posts/${postId}/report`).send({ reason: 'spam' }),
      ids.carla,
    );
    expect(again.status).toBe(409);
    expect(again.body.errors.form).toBe('Ya has denunciado esta publicación. Está en revisión.');
    expect((await posts(id, ids.carla)).body.items[0].reported).toBe(true);

    const pending = (await as(request(app).get(`/communities/${id}/reports`), ids.ana)).body.items;
    expect(pending).toEqual([
      expect.objectContaining({
        postId,
        body: 'Insultos',
        author: 'hu33_bea',
        reporter: 'hu33_carla',
        reason: 'offensive',
      }),
    ]);
    expect((await as(request(app).get(`/communities/${id}/reports`), ids.carla)).status).toBe(400);

    const removed = await as(
      request(app).post(`/communities/${id}/reports/${pending[0].id}/accept`),
      ids.ana,
    );

    expect(removed.body).toEqual({ status: 'accepted' });
    expect((await posts(id, ids.ana)).body.total).toBe(0);
    expect(await notices(ids.bea, 'post_removed')).toContain(id);
  });

  test('test_PA_39_03_invalidReport_isRejected_postStays_andReportIsResolved', async () => {
    const id = await insertCommunity('HU33 Rechazar', 'public');
    const postId = (await publish(id, { body: 'Opinión normal' }, ids.bea)).body.id;
    await as(
      request(app)
        .post(`/communities/${id}/posts/${postId}/report`)
        .send({ reason: 'other', comment: 'No me gusta' }),
      ids.carla,
    );
    const reportId = (await as(request(app).get(`/communities/${id}/reports`), ids.ana)).body
      .items[0].id;

    expect(
      (await as(request(app).post(`/communities/${id}/reports/${reportId}/reject`), ids.ana)).body,
    ).toEqual({ status: 'rejected' });

    expect((await posts(id, ids.ana)).body.total).toBe(1);
    const { rows } = await query(
      'SELECT status, resolved_by::text AS by FROM reports WHERE id = $1',
      [reportId],
    );
    expect(rows[0]).toEqual({ status: 'rejected', by: ids.ana });
    expect(await notices(ids.carla, 'report_resolved')).toContain(id);
    expect((await as(request(app).get(`/communities/${id}/reports`), ids.ana)).body.items).toEqual(
      [],
    );
  });

  test('test_adminRemovesDirectly_andAuthorIsNotified_ownPostCannotBeReported', async () => {
    const id = await insertCommunity('HU33 Admin', 'public');
    const postId = (await publish(id, { body: 'Spam' }, ids.carla)).body.id;
    expect(
      (
        await as(
          request(app).post(`/communities/${id}/posts/${postId}/report`).send({ reason: 'spam' }),
          ids.carla,
        )
      ).status,
    ).toBe(400);

    await as(request(app).delete(`/communities/${id}/posts/${postId}`), ids.ana);

    expect(await notices(ids.carla, 'post_removed')).toContain(id);
  });

  test('test_security_textIsStoredAsIs_andBadIdsDoNothing', async () => {
    const id = await insertCommunity('HU33 Segura', 'public');
    const body = "<script>alert(1)</script>'; DROP TABLE community_posts; --";
    await publish(id, { body }, ids.bea);
    expect((await posts(id)).body.items[0].body).toBe(body);
    expect((await publish(id, { kind: 'song', itemId: '999999999' }, ids.bea)).status).toBe(404);
    expect(
      (await as(request(app).delete(`/communities/${id}/posts/1 OR 1=1`), ids.ana)).status,
    ).toBe(404);
  });
});
