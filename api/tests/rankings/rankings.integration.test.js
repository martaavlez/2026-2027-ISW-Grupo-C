// Pruebas de aceptación de HU-15 (ranking semanal) y HU-44 (ranking personal de un álbum) contra
// una base de datos PostgreSQL real.
const request = require('supertest');

const config = require('../../src/config');
const { createSessionToken } = require('../../src/auth/token');

const describeIfDatabase = process.env.DATABASE_URL ? describe : describe.skip;

describeIfDatabase('Rankings (integración)', () => {
  let db;
  let app;
  const ids = {};
  const USERS = ['ana', 'bea', 'carla', 'dani', 'eva', 'amiga'];

  const tokenFor = (userId) =>
    `Bearer ${createSessionToken({ id: userId, username: 'x', role: 'user' }, { secret: config.jwtSecret, expiresIn: '1h' })}`;
  const as = (call, userId) => (userId ? call.set('Authorization', tokenFor(userId)) : call);
  const query = (sql, values) => db.pool.query(sql, values);

  async function cleanUp() {
    await query("DELETE FROM albums WHERE external_id LIKE 'test-hu15-%'");
    await query("DELETE FROM users WHERE email LIKE '%@hu15.test'");
  }

  async function insertUser(username) {
    const { rows } = await query(
      `INSERT INTO users (name, username, email, password_hash, privacy_accepted_at)
       VALUES ($1, $1, $2, 'x', now()) RETURNING id::text AS id`,
      [username, `${username}@hu15.test`],
    );
    return rows[0].id;
  }

  let albumCount = 0;
  async function insertAlbum(title, songs = 0) {
    albumCount += 1;
    const album = await query(
      `INSERT INTO albums (title, type, external_id) VALUES ($1, 'album', $2) RETURNING id::text AS id`,
      [title, `test-hu15-a${albumCount}`],
    );
    const songIds = [];
    for (let n = 1; n <= songs; n += 1) {
      const song = await query(
        `INSERT INTO songs (title, album_id, track_number, duration_seconds, external_id)
         VALUES ($1, $2, $3, 200, $4) RETURNING id::text AS id`,
        [`${title} ${n}`, album.rows[0].id, n, `test-hu15-a${albumCount}-s${n}`],
      );
      songIds.push(song.rows[0].id);
    }
    return { id: album.rows[0].id, songIds };
  }

  /** Valoración sin texto de hace `daysAgo` días. */
  const rate = (userId, column, itemId, rating, daysAgo = 0) =>
    query(
      `INSERT INTO reviews (author_id, ${column}, rating, privacy, created_at)
       VALUES ($1, $2, $3, 'public', now() - make_interval(days => $4))`,
      [userId, itemId, rating, daysAgo],
    );

  const weekly = async () => (await request(app).get('/rankings/weekly')).body;
  const recalculate = () => query('DELETE FROM weekly_rankings');
  const saveRanking = (albumId, body, userId) =>
    as(request(app).put(`/albums/${albumId}/ranking`).send(body), userId);
  const rankingsOf = async (albumId, userId) =>
    (await as(request(app).get(`/albums/${albumId}/rankings`), userId)).body;

  beforeAll(async () => {
    db = require('../../src/db');
    const { createApp } = require('../../src/app');
    app = createApp({
      db,
      readRateLimit: { windowMs: 60_000, limit: 10_000 },
      rankingChangesLimit: { windowMs: 60_000, limit: 10_000 },
    });
    await cleanUp();
    for (const name of USERS) ids[name] = await insertUser(`hu15_${name}`);
    await query(
      "INSERT INTO friendships (requester_id, recipient_id, status, responded_at) VALUES ($1, $2, 'accepted', now())",
      [ids.ana, ids.amiga],
    );
  });

  afterAll(async () => {
    await recalculate();
    await cleanUp();
    await db.pool.end();
  });

  describe('HU-15 · Ranking semanal', () => {
    test('test_PA_15_01_to_05_RN_19_onlyTheLastWeek_minimumThree_tieByCount', async () => {
      const three = await insertAlbum('HU15 Tres');
      const four = await insertAlbum('HU15 Cuatro');
      const two = await insertAlbum('HU15 Dos');
      const old = await insertAlbum('HU15 Antiguo');
      const song = await insertAlbum('HU15 Single', 1);
      for (const user of ['ana', 'bea', 'carla']) await rate(ids[user], 'album_id', three.id, 5);
      for (const user of ['ana', 'bea', 'carla', 'dani']) {
        await rate(ids[user], 'album_id', four.id, 5);
      }
      for (const user of ['ana', 'bea']) await rate(ids[user], 'album_id', two.id, 5);
      // Tres valoraciones, pero una es de hace 8 días: solo cuentan 2.
      for (const user of ['ana', 'bea']) await rate(ids[user], 'album_id', old.id, 5);
      await rate(ids.carla, 'album_id', old.id, 5, 8);
      for (const user of ['ana', 'bea', 'carla']) {
        await rate(ids[user], 'song_id', song.songIds[0], 4);
      }
      await recalculate();

      const ranking = await weekly();

      const albumIds = ranking.albums.map((item) => item.id);
      expect(albumIds).toContain(three.id);
      expect(albumIds).not.toContain(two.id);
      expect(albumIds).not.toContain(old.id);
      // Empate a 5: primero el que tiene más valoraciones.
      expect(albumIds.indexOf(four.id)).toBeLessThan(albumIds.indexOf(three.id));
      expect(ranking.albums.find((item) => item.id === four.id)).toMatchObject({
        kind: 'album',
        title: 'HU15 Cuatro',
        averageRating: 5,
        ratingCount: 4,
      });
      expect(ranking.songs.find((item) => item.id === song.songIds[0])).toMatchObject({
        kind: 'song',
        averageRating: 4,
        ratingCount: 3,
      });
      expect(ranking.albums.length).toBeLessThanOrEqual(10);
    });

    test('test_RN_19_isCalculatedOncePerDay', async () => {
      const late = await insertAlbum('HU15 Tarde');
      await recalculate();
      const before = await weekly();
      for (const user of ['ana', 'bea', 'carla']) await rate(ids[user], 'album_id', late.id, 5);

      // El mismo día sigue el ranking ya calculado.
      expect(await weekly()).toEqual(before);
      // Al día siguiente (sin el cálculo de hoy) entra.
      await recalculate();
      expect((await weekly()).albums.map((item) => item.id)).toContain(late.id);
    });
  });

  describe('HU-44 · Ranking personal de un álbum', () => {
    test('test_PA_44_01_and_02_createdWithDefaultPrivacy_isSeenOnAlbumAndProfile', async () => {
      const album = await insertAlbum('HU44 Crear', 5);
      await query(
        `INSERT INTO privacy_settings (user_id, default_content_privacy) VALUES ($1, 'friends')
         ON CONFLICT (user_id) DO UPDATE SET default_content_privacy = 'friends'`,
        [ids.ana],
      );
      const [first, second, third] = album.songIds;

      const saved = await saveRanking(album.id, { songIds: [third, first, second] }, ids.ana);

      expect(saved.status).toBe(201);
      expect(saved.body.ranking).toMatchObject({
        privacy: 'friends',
        username: 'hu15_ana',
        songs: [
          { id: third, title: 'HU44 Crear 3' },
          { id: first, title: 'HU44 Crear 1' },
          { id: second, title: 'HU44 Crear 2' },
        ],
      });
      expect((await rankingsOf(album.id, ids.ana)).mine.id).toBe(saved.body.ranking.id);
      expect((await rankingsOf(album.id, ids.amiga)).items.map((item) => item.id)).toEqual([
        saved.body.ranking.id,
      ]);
      const profile = (await as(request(app).get('/me/profile'), ids.ana)).body;
      expect(profile.rankings[0]).toMatchObject({ albumId: album.id, albumTitle: 'HU44 Crear' });
      const activity = await query(
        "SELECT privacy FROM activities WHERE user_id = $1 AND type = 'personal_ranking' AND album_id = $2",
        [ids.ana, album.id],
      );
      expect(activity.rows).toEqual([{ privacy: 'friends' }]);
    });

    test('test_PA_44_03_twoSongs_isRefused', async () => {
      const album = await insertAlbum('HU44 Pocas', 4);
      const response = await saveRanking(album.id, { songIds: album.songIds.slice(0, 2) }, ids.bea);
      expect(response.status).toBe(400);
      expect(response.body.errors.songIds).toBe('Elige al menos 3 canciones para tu ranking.');
    });

    test('test_PA_44_04_allElevenSongs_isSaved', async () => {
      const album = await insertAlbum('HU44 Once', 11);
      const response = await saveRanking(album.id, { songIds: album.songIds }, ids.bea);
      expect(response.status).toBe(201);
      expect(response.body.ranking.songs).toHaveLength(11);
    });

    test('test_PA_44_05_doesNotChangeTheAverageNorTheWeeklyRanking', async () => {
      const album = await insertAlbum('HU44 Media', 3);
      for (const user of ['ana', 'bea', 'carla']) await rate(ids[user], 'album_id', album.id, 4);
      await recalculate();
      const entry = async () => (await weekly()).albums.find((item) => item.id === album.id);
      const before = await entry();
      const average = async () =>
        (await query('SELECT average_rating FROM albums WHERE id = $1', [album.id])).rows[0];
      const averageBefore = await average();

      await saveRanking(album.id, { songIds: album.songIds, privacy: 'public' }, ids.carla);

      expect(await average()).toEqual(averageBefore);
      await recalculate();
      expect(await entry()).toEqual(before);
    });

    test('test_PA_44_06_privateRanking_isOnlySeenByItsAuthor', async () => {
      const album = await insertAlbum('HU44 Privado', 3);
      await saveRanking(album.id, { songIds: album.songIds, privacy: 'private' }, ids.dani);

      expect((await rankingsOf(album.id, ids.ana)).items).toEqual([]);
      expect((await rankingsOf(album.id)).items).toEqual([]);
      const profile = (await as(request(app).get('/users/hu15_dani/profile'), ids.ana)).body;
      expect(profile.rankings).toEqual([]);
      expect((await rankingsOf(album.id, ids.dani)).mine.privacy).toBe('private');
    });

    test('test_PA_44_07_editAndRemove_neverTwoForTheSameAlbum', async () => {
      const album = await insertAlbum('HU44 Editar', 4);
      const [a, b, c, d] = album.songIds;
      await saveRanking(album.id, { songIds: [a, b, c, d], privacy: 'public' }, ids.eva);

      const edited = await saveRanking(album.id, { songIds: [c, a, b] }, ids.eva);

      expect(edited.status).toBe(200);
      expect(edited.body.ranking.songs.map((song) => song.id)).toEqual([c, a, b]);
      expect(edited.body.ranking.privacy).toBe('public');
      const count = await query(
        'SELECT count(*)::int AS n FROM personal_rankings WHERE author_id = $1 AND album_id = $2',
        [ids.eva, album.id],
      );
      expect(count.rows[0].n).toBe(1);

      const removed = await as(request(app).delete(`/albums/${album.id}/ranking`), ids.eva);
      expect(removed.body).toEqual({ removed: true });
      expect((await rankingsOf(album.id, ids.eva)).mine).toBeNull();
      expect((await rankingsOf(album.id, ids.ana)).items).toEqual([]);
      expect((await as(request(app).delete(`/albums/${album.id}/ranking`), ids.eva)).status).toBe(
        404,
      );
    });

    test('test_RN_25_foreignOrRepeatedSongs_andShortAlbum_areRefused', async () => {
      const album = await insertAlbum('HU44 Reglas', 3);
      const other = await insertAlbum('HU44 Otro', 3);
      const short = await insertAlbum('HU44 Corto', 2);
      const [a, b] = album.songIds;

      const foreign = await saveRanking(album.id, { songIds: [a, b, other.songIds[0]] }, ids.bea);
      const repeated = await saveRanking(album.id, { songIds: [a, a, b] }, ids.bea);
      const tooShort = await saveRanking(short.id, { songIds: short.songIds }, ids.bea);

      expect(foreign.body.errors.songIds).toBe('Solo puedes elegir canciones de este álbum.');
      expect(repeated.body.errors.songIds).toBe('No puedes repetir canciones en el ranking.');
      expect(tooShort.body.errors.songIds).toMatch(/menos de 3 canciones/);
      expect((await rankingsOf(short.id, ids.bea)).canCreate).toBe(false);
      expect((await saveRanking(album.id, { songIds: album.songIds })).status).toBe(401);
    });
  });
});
