// Pruebas de aceptación del panel del administrador (HU-13, HU-37, HU-40 y HU-57) contra una base
// de datos PostgreSQL real.
const request = require('supertest');

const config = require('../../src/config');
const { createSessionToken } = require('../../src/auth/token');
const { hashPassword } = require('../../src/auth/password');

const describeIfDatabase = process.env.DATABASE_URL ? describe : describe.skip;

describeIfDatabase('Panel del administrador (integración)', () => {
  let db;
  let app;
  const ids = {};
  const PASSWORD = 'Contraseña2026';

  const tokenFor = (userId) =>
    `Bearer ${createSessionToken({ id: userId, username: 'x', role: 'user' }, { secret: config.jwtSecret, expiresIn: '1h' })}`;
  const as = (call, userId) => (userId ? call.set('Authorization', tokenFor(userId)) : call);
  const query = (sql, values) => db.pool.query(sql, values);

  async function cleanUp() {
    await query("DELETE FROM import_exclusions WHERE external_id LIKE 'test-adm-%'");
    await query("DELETE FROM albums WHERE external_id LIKE 'test-adm-%'");
    await query("DELETE FROM communities WHERE name LIKE 'ADM %'");
    await query("DELETE FROM users WHERE email LIKE '%@adm.test'");
  }

  let passwordHash;
  async function insertUser(username, role = 'user') {
    passwordHash ??= await hashPassword(PASSWORD);
    const { rows } = await query(
      `INSERT INTO users (name, username, email, password_hash, role, privacy_accepted_at)
       VALUES ($1, $1, $2, $3, $4, now()) RETURNING id::text AS id`,
      [username, `${username}@adm.test`, passwordHash, role],
    );
    return rows[0].id;
  }

  let albumCount = 0;
  async function insertAlbum(title, songs = 1) {
    albumCount += 1;
    const album = await query(
      `INSERT INTO albums (title, type, external_id) VALUES ($1, 'album', $2) RETURNING id::text AS id`,
      [title, `test-adm-a${albumCount}`],
    );
    const songIds = [];
    for (let n = 1; n <= songs; n += 1) {
      const song = await query(
        `INSERT INTO songs (title, album_id, track_number, duration_seconds, external_id)
         VALUES ($1, $2, $3, 180, $4) RETURNING id::text AS id`,
        [`${title} ${n}`, album.rows[0].id, n, `test-adm-a${albumCount}-s${n}`],
      );
      songIds.push(song.rows[0].id);
    }
    return { id: album.rows[0].id, songIds };
  }

  const review = async (authorId, albumId, rating, body = 'Texto de la reseña') =>
    (
      await query(
        `INSERT INTO reviews (author_id, album_id, rating, body, privacy)
         VALUES ($1, $2, $3, $4, 'public') RETURNING id::text AS id`,
        [authorId, albumId, rating, body],
      )
    ).rows[0].id;
  const report = async (reporterId, reviewId) =>
    (
      await query(
        `INSERT INTO reports (reporter_id, review_id, reason) VALUES ($1, $2, 'offensive')
         RETURNING id::text AS id`,
        [reporterId, reviewId],
      )
    ).rows[0].id;
  const average = async (albumId) =>
    (await query('SELECT average_rating::float AS a FROM albums WHERE id = $1', [albumId])).rows[0]
      .a;
  const albumReviews = async (albumId, userId) =>
    (await as(request(app).get(`/albums/${albumId}/reviews`), userId)).body.items.map((r) => r.id);

  beforeAll(async () => {
    db = require('../../src/db');
    const { createApp } = require('../../src/app');
    app = createApp({
      db,
      readRateLimit: { windowMs: 60_000, limit: 10_000 },
      adminChangesLimit: { windowMs: 60_000, limit: 10_000 },
      authRateLimit: { windowMs: 60_000, limit: 10_000 },
    });
    await cleanUp();
    ids.admin = await insertUser('adm_jefa', 'admin');
    for (const name of ['ana', 'bea', 'carla', 'dani', 'eva'])
      ids[name] = await insertUser(`adm_${name}`);
  }, 30_000);

  afterAll(async () => {
    await cleanUp();
    await db.pool.end();
  });

  test('test_onlyThePlatformAdmin_canUseThePanel', async () => {
    expect((await request(app).get('/admin/summary')).status).toBe(401);
    const forbidden = await as(request(app).get('/admin/summary'), ids.ana);
    expect(forbidden.status).toBe(403);
    const ok = await as(request(app).get('/admin/summary'), ids.admin);
    expect(ok.status).toBe(200);
    expect(ok.body).toEqual(
      expect.objectContaining({
        pendingReports: expect.any(Number),
        suspendedUsers: expect.any(Number),
        recent: expect.any(Array),
      }),
    );
  });

  describe('HU-13 · Revisar denuncias de reseñas', () => {
    test('test_PA_13_01_and_02_pendingByDate_withdrawRecalculatesAndNotifies', async () => {
      const album = await insertAlbum('ADM Denuncias');
      const bad = await review(ids.ana, album.id, 1, 'Un insulto');
      await review(ids.bea, album.id, 5);
      const first = await report(ids.carla, bad);
      const second = await report(ids.dani, bad);
      expect(await average(album.id)).toBe(null); // las reseñas de la prueba no pasan por la API
      await query(`UPDATE albums SET average_rating = 3.0 WHERE id = $1`, [album.id]);

      const pending = (await as(request(app).get('/admin/reports'), ids.admin)).body.items;
      const mine = pending.filter((item) => item.reviewId === bad);
      expect(mine.map((item) => item.id)).toEqual([first, second]);
      expect(mine[0]).toMatchObject({
        reason: 'offensive',
        status: 'pending',
        reporter: 'adm_carla',
        author: 'adm_ana',
        itemTitle: 'ADM Denuncias',
        body: 'Un insulto',
        reportsOnReview: 2,
      });

      const accepted = await as(request(app).post(`/admin/reports/${first}/accept`), ids.admin);

      expect(accepted.body).toEqual({ status: 'accepted', resolved: 2 });
      expect(await albumReviews(album.id)).not.toContain(bad);
      expect(await average(album.id)).toBe(5);
      const notices = await query(
        `SELECT recipient_id::text AS id FROM notifications
          WHERE type = 'report_resolved' AND related_id = $1 ORDER BY recipient_id`,
        [bad],
      );
      expect(notices.rows.map((row) => row.id).sort()).toEqual([ids.carla, ids.dani].sort());
      const again = await as(request(app).post(`/admin/reports/${second}/reject`), ids.admin);
      expect(again.status).toBe(404);
      const resolved = (await as(request(app).get('/admin/reports?state=resolved'), ids.admin)).body
        .items;
      expect(resolved.find((item) => item.id === first)).toMatchObject({
        status: 'accepted',
        resolvedBy: 'adm_jefa',
        reviewStatus: 'withdrawn',
      });
    });

    test('test_PA_13_03_reject_keepsTheReview_andRecordsWhoResolvedIt', async () => {
      const album = await insertAlbum('ADM Rechazo');
      const fine = await review(ids.bea, album.id, 4, 'Opinión normal');
      const reportId = await report(ids.eva, fine);

      const rejected = await as(request(app).post(`/admin/reports/${reportId}/reject`), ids.admin);

      expect(rejected.body).toEqual({ status: 'rejected', resolved: 1 });
      expect(await albumReviews(album.id)).toContain(fine);
      const row = await query(
        'SELECT status, resolved_by::text AS by, resolved_at IS NOT NULL AS done FROM reports WHERE id = $1',
        [reportId],
      );
      expect(row.rows[0]).toEqual({ status: 'rejected', by: ids.admin, done: true });
    });
  });

  describe('HU-37 · Suspender a un usuario', () => {
    test('test_PA_37_01_and_02_suspendedCannotLogIn_andTheirContentIsHidden_untilLifted', async () => {
      const album = await insertAlbum('ADM Suspensión');
      const reviewId = await review(ids.dani, album.id, 3);
      const login = () =>
        request(app).post('/auth/login').send({ login: 'adm_dani', password: PASSWORD });
      expect((await login()).status).toBe(200);

      const missing = await as(
        request(app).post('/admin/users/adm_dani/suspend').send({ reason: '' }),
        ids.admin,
      );
      expect(missing.body.errors).toEqual({ reason: 'Escribe el motivo de la suspensión.' });
      const suspended = await as(
        request(app).post('/admin/users/adm_dani/suspend').send({ reason: 'Insultos reiterados' }),
        ids.admin,
      );

      expect(suspended.body).toEqual({
        username: 'adm_dani',
        status: 'suspended',
        suspensionReason: 'Insultos reiterados',
      });
      const blocked = await login();
      expect(blocked.status).toBe(403);
      expect(await albumReviews(album.id)).not.toContain(reviewId);
      expect((await request(app).get('/users/adm_dani/profile')).status).toBe(404);
      const listed = (
        await as(request(app).get('/admin/users?q=adm_dani&suspended=true'), ids.admin)
      ).body.items;
      expect(listed).toEqual([
        expect.objectContaining({ username: 'adm_dani', status: 'suspended' }),
      ]);

      const lifted = await as(request(app).delete('/admin/users/adm_dani/suspend'), ids.admin);

      expect(lifted.body).toEqual({
        username: 'adm_dani',
        status: 'active',
        suspensionReason: null,
      });
      expect((await login()).status).toBe(200);
      expect(await albumReviews(album.id)).toContain(reviewId);
    });

    test('test_adminsCannotBeSuspended_andUnknownUsersAreNotFound', async () => {
      const call = (name) =>
        as(request(app).post(`/admin/users/${name}/suspend`).send({ reason: 'x' }), ids.admin);
      expect((await call('adm_jefa')).status).toBe(404);
      expect((await call('nadie_por_aqui')).status).toBe(404);
    });
  });

  describe('HU-40 y HU-57 · Catálogo', () => {
    test('test_PA_40_01_correctedData_isShownOnTheItemPage', async () => {
      const album = await insertAlbum('ADM Corregir', 1);
      const songId = album.songIds[0];

      const invalid = await as(
        request(app)
          .patch(`/admin/catalog/song/${songId}`)
          .send({ title: ' ', durationSeconds: 0 }),
        ids.admin,
      );
      expect(invalid.body.errors).toEqual({
        title: 'El título no puede quedar vacío.',
        durationSeconds: 'La duración tiene que ser un número de segundos mayor que 0.',
      });
      const saved = await as(
        request(app)
          .patch(`/admin/catalog/song/${songId}`)
          .send({ title: 'Título corregido', trackNumber: 2, durationSeconds: 245, genre: 'Rock' }),
        ids.admin,
      );

      expect(saved.body).toEqual({ updated: true });
      const page = (await request(app).get(`/songs/${songId}`)).body;
      expect(page).toMatchObject({ title: 'Título corregido', durationSeconds: 245 });
      const albumSaved = await as(
        request(app)
          .patch(`/admin/catalog/album/${album.id}`)
          .send({ title: 'Álbum corregido', type: 'ep', releaseYear: 2020, genre: '' }),
        ids.admin,
      );
      expect(albumSaved.status).toBe(200);
      expect((await request(app).get(`/albums/${album.id}`)).body).toMatchObject({
        title: 'Álbum corregido',
        type: 'ep',
        releaseYear: 2020,
      });
    });

    test('test_PA_57_01_and_02_removed_withItsReviewsAndBoards_andExcludedFromImports', async () => {
      const album = await insertAlbum('ADM Eliminar', 2);
      await review(ids.eva, album.id, 4);
      await query('INSERT INTO favorites (user_id, album_id) VALUES ($1, $2)', [ids.eva, album.id]);
      const board = await query(
        `INSERT INTO boards (owner_id, name, privacy) VALUES ($1, 'ADM tablero', 'public')
         RETURNING id`,
        [ids.eva],
      );
      await query('INSERT INTO board_items (board_id, song_id) VALUES ($1, $2)', [
        board.rows[0].id,
        album.songIds[0],
      ]);
      const community = await query(
        `INSERT INTO communities (name, description, access, creator_id)
         VALUES ('ADM Comunidad', 'x', 'public', $1) RETURNING id`,
        [ids.eva],
      );
      await query(
        'INSERT INTO community_posts (community_id, author_id, album_id) VALUES ($1, $2, $3)',
        [community.rows[0].id, ids.eva, album.id],
      );

      const impact = (
        await as(request(app).get(`/admin/catalog/album/${album.id}/impact`), ids.admin)
      ).body;
      expect(impact).toEqual({
        name: 'ADM Eliminar',
        songs: 2,
        reviews: 1,
        favorites: 1,
        boardItems: 1,
      });

      const removed = await as(request(app).delete(`/admin/catalog/album/${album.id}`), ids.admin);

      expect(removed.body).toEqual({ removed: true });
      expect((await request(app).get(`/albums/${album.id}`)).status).toBe(404);
      const left = await query(
        `SELECT (SELECT count(*)::int FROM reviews WHERE album_id = $1) AS reviews,
                (SELECT count(*)::int FROM favorites WHERE album_id = $1) AS favorites,
                (SELECT count(*)::int FROM board_items WHERE board_id = $2) AS items`,
        [album.id, board.rows[0].id],
      );
      expect(left.rows[0]).toEqual({ reviews: 0, favorites: 0, items: 0 });
      const exclusions = (await as(request(app).get('/admin/exclusions'), ids.admin)).body.items;
      expect(exclusions[0]).toMatchObject({ kind: 'album', admin: 'adm_jefa' });
      expect(exclusions.map((e) => e.externalId)).toContain(`test-adm-a${albumCount}`);
      expect(
        (await as(request(app).delete(`/admin/catalog/album/${album.id}`), ids.admin)).status,
      ).toBe(404);
    });

    test('test_invalidKind_isRejected_andImportsAreListed', async () => {
      expect((await as(request(app).delete('/admin/catalog/disco/1'), ids.admin)).status).toBe(400);
      const imports = await as(request(app).get('/admin/imports'), ids.admin);
      expect(Array.isArray(imports.body.items)).toBe(true);
    });
  });
});
