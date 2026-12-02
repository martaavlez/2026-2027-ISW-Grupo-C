// Pruebas unitarias de la HU-12 · Recomendaciones (RN-20), con el repositorio sustituido.
const {
  createRecommendationService,
  shareSlots,
} = require('../../src/home/recommendation-service');

const item = (genre, n, extra = {}) => ({
  kind: 'album',
  id: `${genre}-${n}`,
  title: `${genre} ${n}`,
  coverUrl: null,
  genre,
  averageRating: 5 - n / 10,
  ratingCount: 3,
  byFavoriteArtist: false,
  artists: [],
  ...extra,
});
const many = (genre, count) => Array.from({ length: count }, (_, n) => item(genre, n));

function serviceWith({ taste = [], candidates = {}, ranking = { albums: [], songs: [] } } = {}) {
  const recommendations = {
    findTaste: jest.fn().mockResolvedValue(taste),
    findCandidates: jest.fn(async (_userId, genre) => candidates[genre] ?? []),
    findWeeklyRanking: jest.fn().mockResolvedValue(ranking),
  };
  return { service: createRecommendationService({ recommendations }), recommendations };
}

test('test_RN_20_shareSlots_keepsTheProportion', () => {
  expect(
    shareSlots(
      [
        { genre: 'Pop', count: 3 },
        { genre: 'Rock', count: 2 },
      ],
      10,
    ),
  ).toEqual([
    { genre: 'Pop', slots: 6 },
    { genre: 'Rock', slots: 4 },
  ]);
  // Con restos, los huecos que sobran van a los que más se acercan al siguiente.
  expect(
    shareSlots(
      [
        { genre: 'A', count: 1 },
        { genre: 'B', count: 1 },
        { genre: 'C', count: 1 },
      ],
      10,
    ).map((share) => share.slots),
  ).toEqual([4, 3, 3]);
});

test('test_PA_12_01_recommendationsKeepTheTasteProportion', async () => {
  const { service, recommendations } = serviceWith({
    taste: [
      { genre: 'Pop', count: 3 },
      { genre: 'Rock', count: 2 },
    ],
    candidates: { Pop: many('Pop', 10), Rock: many('Rock', 10) },
  });

  const result = await service.forViewer('7');

  expect(result.mode).toBe('recommendations');
  expect(result.taste).toEqual([
    { genre: 'Pop', percent: 60 },
    { genre: 'Rock', percent: 40 },
  ]);
  expect(result.items.filter((entry) => entry.genre === 'Pop')).toHaveLength(6);
  expect(result.items.filter((entry) => entry.genre === 'Rock')).toHaveLength(4);
  // En el orden en que llegan (mejor media primero) y sin el dato interno.
  expect(result.items[0]).toEqual({
    kind: 'album',
    id: 'Pop-0',
    title: 'Pop 0',
    coverUrl: null,
    genre: 'Pop',
    averageRating: 5,
    ratingCount: 3,
    artists: [],
  });
  expect(recommendations.findCandidates).toHaveBeenCalledWith('7', 'Pop', 10);
});

test('test_RN_20_genreWithoutEnoughCandidates_isFilledWithTheOthers', async () => {
  const { service } = serviceWith({
    taste: [
      { genre: 'Pop', count: 1 },
      { genre: 'Rock', count: 1 },
    ],
    candidates: { Pop: many('Pop', 2), Rock: many('Rock', 10) },
  });

  const { items } = await service.forViewer('7');

  expect(items).toHaveLength(10);
  expect(items.filter((entry) => entry.genre === 'Pop')).toHaveLength(2);
});

test('test_PA_12_02_03_withoutTaste_showsTheWeeklyRanking', async () => {
  const ranking = {
    albums: [item('Pop', 1, { coverUrl: 'javascript:alert(1)' })],
    songs: [],
  };
  const { service, recommendations } = serviceWith({ ranking });

  const result = await service.forViewer('7');

  expect(result.mode).toBe('ranking');
  expect(result.reason).toBe('noTaste');
  expect(result.ranking.albums[0].coverUrl).toBeNull();
  expect(result.ranking.albums[0].byFavoriteArtist).toBeUndefined();
  expect(recommendations.findCandidates).not.toHaveBeenCalled();
});

test('test_tasteButNothingLeftToRecommend_showsTheRanking', async () => {
  const { service } = serviceWith({ taste: [{ genre: 'Pop', count: 1 }] });
  await expect(service.forViewer('7')).resolves.toMatchObject({
    mode: 'ranking',
    reason: 'nothingNew',
  });
});

test('test_withoutSession_needsLogin', async () => {
  await expect(serviceWith().service.forViewer(null)).rejects.toMatchObject({ status: 401 });
});
