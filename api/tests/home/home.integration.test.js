// Pruebas de aceptación de la HU-12 (recomendaciones) y de la HU-28 (actividad de mis seguidos y
// amigos) contra una base de datos PostgreSQL real.
const request = require('supertest');

const config = require('../../src/config');
const { createSessionToken } = require('../../src/auth/token');

const describeIfDatabase = process.env.DATABASE_URL ? describe : describe.skip;

const POP = 'Pop HU12';
const ROCK = 'Rock HU12';

describeIfDatabase('Página principal: HU-12 y HU-28 (integración)', () => {
  let db;
  let app;
  const ids = {};

  const tokenFor = (userId) =>
    `Bearer ${createSessionToken({ id: userId, username: 'x', role: 'user' }, { secret: config.jwtSecret, expiresIn: '1h' })}`;
  const as = (call, userId) => (userId ? call.set('Authorization', tokenFor(userId)) : call);
  const recommendations = (userId) => as(request(app).get('/me/recommendations'), userId);
  const activity = (userId) => as(request(app).get('/me/activity'), userId);
  const query = (sql, values) => db.pool.query(sql, values);

  async function cleanUp() {
    await query("DELETE FROM albums WHERE external_id LIKE 'test-hu12-%'");
    await query("DELETE FROM artists WHERE external_id LIKE 'test-hu12-%'");
    await query("DELETE FROM users WHERE email LIKE '%@hu12.test'");
  }

  async function insertUser(username) {
    const { rows } = await query(
      `INSERT INTO users (name, username, email, password_hash, privacy_accepted_at)
       VALUES ($1, $1, $2, 'x', now()) RETURNING id::text AS id`,
      [username, `${username}@hu12.test`],
    );
    return rows[0].id;
  }

  async function insertAlbum(key, genre, averageRating = null) {
    const { rows } = await query(
      `INSERT INTO albums (title, type, genre, average_rating, external_id)
       VALUES ($1, 'album', $2, $3, $4) RETURNING id::text AS id`,
      [key, genre, averageRating, `test-hu12-${key}`],
    );
    ids[key] = rows[0].id;
    return rows[0].id;
  }

  const rate = (userId, albumId, rating, extra = '') =>
    query(
      `INSERT INTO reviews (author_id, album_id, rating, privacy${extra ? ', status' : ''})
       VALUES ($1, $2, $3, 'public'${extra ? `, '${extra}'` : ''})`,
      [userId, albumId, rating],
    );

  beforeAll(async () => {
    db = require('../../src/db');
    const { createApp } = require('../../src/app');
    app = createApp({ db, readRateLimit: { windowMs: 60_000, limit: 10_000 } });
    await cleanUp();
    for (const name of ['yo', 'tres', 'nada', 'otro1', 'otro2', 'otro3', 'sigo', 'amiga', 'ajena'])
      ids[name] = await insertUser(`hu12_${name}`);
    ids.bloquea = await insertUser('hu12_bloquea');
  });

  afterAll(async () => {
    await cleanUp();
    await db.pool.end();
  });

  describe('HU-12 · Ver recomendaciones personalizadas', () => {
    beforeAll(async () => {
      // Lo que le gusta: 3 discos de pop favoritos y 2 de rock valorados con 5 → 60 % y 40 %.
      for (const key of ['popFav1', 'popFav2', 'popFav3']) {
        await insertAlbum(key, POP, 4);
        await query('INSERT INTO favorites (user_id, album_id) VALUES ($1, $2)', [
          ids.yo,
          ids[key],
        ]);
      }
      for (const key of ['rockRated1', 'rockRated2']) {
        await insertAlbum(key, ROCK, 4);
        await rate(ids.yo, ids[key], 5);
      }
      // Un 3 no cuenta para sus gustos, pero ya está valorado: no se le recomienda.
      await insertAlbum('popRated3', POP, 5);
      await rate(ids.yo, ids.popRated3, 3);
      // Candidatos: 7 de pop y 5 de rock con distintas medias.
      for (let n = 1; n <= 7; n += 1) await insertAlbum(`pop${n}`, POP, 5 - n * 0.3);
      for (let n = 1; n <= 5; n += 1) await insertAlbum(`rock${n}`, ROCK, 5 - n * 0.3);
      // Un artista favorito (sin género, no cambia el perfil): su disco va primero en su género.
      const artist = await query(
        "INSERT INTO artists (name, external_id) VALUES ('Fav HU12', 'test-hu12-artist') RETURNING id",
      );
      await query('INSERT INTO album_artists (album_id, artist_id) VALUES ($1, $2)', [
        ids.pop7,
        artist.rows[0].id,
      ]);
      await query('INSERT INTO favorites (user_id, artist_id) VALUES ($1, $2)', [
        ids.yo,
        artist.rows[0].id,
      ]);
    });

    test('test_PA_12_01_keepsTheProportion_bestFirst_withoutWhatIAlreadyRatedOrLike', async () => {
      const response = await recommendations(ids.yo);

      expect(response.status).toBe(200);
      expect(response.body.mode).toBe('recommendations');
      expect(response.body.taste).toEqual([
        { genre: POP, percent: 60 },
        { genre: ROCK, percent: 40 },
      ]);
      const titles = (genre) =>
        response.body.items.filter((entry) => entry.genre === genre).map((entry) => entry.title);
      // De su artista favorito primero; después, de mejor a peor media.
      expect(titles(POP)).toEqual(['pop7', 'pop1', 'pop2', 'pop3', 'pop4', 'pop5']);
      expect(titles(ROCK)).toEqual(['rock1', 'rock2', 'rock3', 'rock4']);
      const all = response.body.items.map((entry) => entry.title);
      for (const mine of ['popFav1', 'rockRated1', 'popRated3']) expect(all).not.toContain(mine);
    });

    test('test_PA_12_02_onlyALowRating_showsTheWeeklyRanking', async () => {
      const ranked = await insertAlbum('ranked', null);
      const fewRatings = await insertAlbum('fewRatings', null);
      for (const user of ['otro1', 'otro2', 'otro3']) await rate(ids[user], ranked, 5);
      for (const user of ['otro1', 'otro2']) await rate(ids[user], fewRatings, 5);
      await rate(ids.tres, ids.pop1, 3);

      const response = await recommendations(ids.tres);

      expect(response.body.mode).toBe('ranking');
      const albumIds = response.body.ranking.albums.map((entry) => entry.id);
      // RN-19: con 3 valoraciones de los últimos 7 días entra; con 2, no.
      expect(albumIds).toContain(ranked);
      expect(albumIds).not.toContain(fewRatings);
      expect(response.body.ranking.albums.find((entry) => entry.id === ranked)).toMatchObject({
        averageRating: 5,
        ratingCount: 3,
      });
    });

    test('test_PA_12_03_withoutData_showsTheWeeklyRanking', async () => {
      const response = await recommendations(ids.nada);
      expect(response.body).toMatchObject({ mode: 'ranking', reason: 'noTaste' });
      expect(response.body.ranking).toEqual({
        albums: expect.any(Array),
        songs: expect.any(Array),
      });
    });

    test('test_withoutSession_needsLogin', async () => {
      expect((await recommendations()).status).toBe(401);
    });
  });

  describe('HU-28 · Actividad de mis seguidos y amigos', () => {
    const minutesAgo = (n) => new Date(Date.now() - n * 60_000);

    async function insertActivity(
      userId,
      type,
      privacy,
      at,
      { albumId = null, boardId = null } = {},
    ) {
      await query(
        `INSERT INTO activities (user_id, type, album_id, board_id, privacy, created_at)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [userId, type, albumId, boardId, privacy, at],
      );
    }

    beforeAll(async () => {
      // Sigo a «sigo» y a «bloquea»; «amiga» es mi amiga; a «ajena» ni la sigo ni es mi amiga.
      for (const other of ['sigo', 'bloquea']) {
        await query('INSERT INTO follows (follower_id, followed_id) VALUES ($1, $2)', [
          ids.yo,
          ids[other],
        ]);
      }
      await query(
        "INSERT INTO friendships (requester_id, recipient_id, status, responded_at) VALUES ($1, $2, 'accepted', now())",
        [ids.amiga, ids.yo],
      );
      const album = await insertAlbum('activityAlbum', null);
      const hidden = await insertAlbum('hiddenAlbum', null);
      const board = await query(
        "INSERT INTO boards (owner_id, name, privacy) VALUES ($1, 'Domingos', 'friends') RETURNING id::text AS id",
        [ids.amiga],
      );
      ids.board = board.rows[0].id;

      await rate(ids.sigo, album, 5);
      await insertActivity(ids.sigo, 'review', 'public', minutesAgo(30), { albumId: album });
      // De alguien a quien solo sigo, lo de solo amigos no se ve.
      await insertActivity(ids.sigo, 'favorite', 'friends', minutesAgo(5), { albumId: album });
      // Una reseña retirada por moderación tampoco.
      await rate(ids.sigo, hidden, 1, 'withdrawn');
      await insertActivity(ids.sigo, 'review', 'public', minutesAgo(4), { albumId: hidden });
      await insertActivity(ids.amiga, 'board_item_added', 'friends', minutesAgo(10), {
        albumId: album,
        boardId: ids.board,
      });
      await insertActivity(ids.amiga, 'board_item_added', 'private', minutesAgo(3), {
        albumId: album,
        boardId: ids.board,
      });
      await insertActivity(ids.ajena, 'favorite', 'public', minutesAgo(2), { albumId: album });
      await insertActivity(ids.bloquea, 'favorite', 'public', minutesAgo(1), { albumId: album });
      await query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [
        ids.bloquea,
        ids.yo,
      ]);
    });

    test('test_PA_28_01_02_03_onlyWhatICanSee_newestFirst', async () => {
      const response = await activity(ids.yo);

      expect(response.status).toBe(200);
      expect(response.body.total).toBe(2);
      expect(response.body.items.map((entry) => [entry.user.username, entry.type])).toEqual([
        ['hu12_amiga', 'board_item_added'],
        ['hu12_sigo', 'review'],
      ]);
      expect(response.body.items[0]).toMatchObject({
        item: { kind: 'album', id: ids.activityAlbum, title: 'activityAlbum' },
        board: { id: ids.board, name: 'Domingos' },
        rating: null,
      });
      expect(response.body.items[1]).toMatchObject({
        item: { kind: 'album', title: 'activityAlbum' },
        board: null,
        rating: 5,
      });
    });

    test('test_withoutFollowsOrFriends_isEmpty_andWithoutSessionNeedsLogin', async () => {
      expect((await activity(ids.nada)).body).toMatchObject({ total: 0, items: [] });
      expect((await activity()).status).toBe(401);
      expect((await as(request(app).get('/me/activity?offset=x'), ids.yo)).status).toBe(400);
    });
  });
});
