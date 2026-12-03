// HU-15 y HU-44 · Reglas del servicio de rankings con los repositorios simulados.
const {
  createRankingService,
  parseRanking,
  MESSAGES,
} = require('../../src/rankings/ranking-service');

const ALBUM = ['11', '12', '13', '14'];

function serviceWith({ songs = ALBUM, saved, removed = true, weekly } = {}) {
  const personal = {
    findAlbumSongs: jest.fn().mockResolvedValue(songs),
    findForAlbum: jest.fn().mockResolvedValue({
      mine: { id: '1', photoUrl: 'javascript:alert(1)', songs: [] },
      items: [{ id: '2', photoUrl: 'https://img.test/a.jpg', songs: [] }],
    }),
    save: jest
      .fn()
      .mockResolvedValue(
        saved === undefined ? { created: true, ranking: { id: '1', photoUrl: null } } : saved,
      ),
    remove: jest.fn().mockResolvedValue(removed),
  };
  const weeklyRepo = {
    findToday: jest.fn().mockResolvedValue(
      weekly ?? {
        albums: [{ id: '1', coverUrl: 'ftp://x' }],
        songs: [{ id: '2', coverUrl: 'https://img.test/c.jpg' }],
      },
    ),
  };
  return { service: createRankingService({ weekly: weeklyRepo, personal }), personal };
}

const invalid = (input, songs = ALBUM) => {
  try {
    parseRanking(input, songs);
  } catch (error) {
    return error.errors;
  }
  return null;
};

describe('parseRanking (RN-25)', () => {
  test('test_PA_44_02_threeSongs_isValid_andKeepsTheOrder', () => {
    expect(parseRanking({ songIds: ['13', '11', '12'] }, ALBUM)).toEqual({
      songIds: ['13', '11', '12'],
      privacy: null,
    });
  });

  test('test_PA_44_04_allSongs_isValid', () => {
    expect(parseRanking({ songIds: [...ALBUM], privacy: 'friends' }, ALBUM).privacy).toBe(
      'friends',
    );
  });

  test('test_PA_44_03_twoSongs_asksForThree', () => {
    expect(invalid({ songIds: ['11', '12'] })).toEqual({ songIds: MESSAGES.tooFew });
  });

  test('test_repeatedOrForeignSongs_areRejected', () => {
    expect(invalid({ songIds: ['11', '11', '12'] })).toEqual({ songIds: MESSAGES.repeated });
    expect(invalid({ songIds: ['11', '12', '99'] })).toEqual({ songIds: MESSAGES.notInAlbum });
    expect(invalid({ songIds: ['11', 12, '13'] })).toEqual({ songIds: MESSAGES.notInAlbum });
    expect(invalid({ songIds: [] })).toEqual({ songIds: MESSAGES.songsMissing });
    expect(invalid({})).toEqual({ songIds: MESSAGES.songsMissing });
  });

  test('test_albumWithLessThanThreeSongs_cannotHaveARanking', () => {
    expect(invalid({ songIds: ['1', '2'] }, ['1', '2'])).toEqual({
      songIds: MESSAGES.albumTooShort,
    });
  });

  test('test_invalidPrivacy_isRejected', () => {
    expect(invalid({ songIds: ['11', '12', '13'], privacy: 'todos' })).toEqual({
      privacy: MESSAGES.privacyInvalid,
    });
  });
});

describe('createRankingService', () => {
  test('test_weeklyRanking_cleansCovers', async () => {
    const { service } = serviceWith();
    expect(await service.weeklyRanking()).toEqual({
      albums: [{ id: '1', coverUrl: null }],
      songs: [{ id: '2', coverUrl: 'https://img.test/c.jpg' }],
    });
  });

  test('test_forAlbum_returnsMineAndOthers_withSafePhotos', async () => {
    const { service, personal } = serviceWith();
    const result = await service.forAlbum(undefined, '5');
    expect(personal.findForAlbum).toHaveBeenCalledWith('5', null, 20);
    expect(result).toMatchObject({ canCreate: true, minSongs: 3 });
    expect(result.mine.photoUrl).toBeNull();
    expect(result.items[0].photoUrl).toBe('https://img.test/a.jpg');
  });

  test('test_forAlbum_shortAlbum_cannotCreate', async () => {
    const { service } = serviceWith({ songs: ['1'] });
    expect((await service.forAlbum('7', '5')).canCreate).toBe(false);
  });

  test('test_missingAlbum_isNotFound', async () => {
    const { service } = serviceWith({ songs: null });
    await expect(service.forAlbum('7', '5')).rejects.toMatchObject({ status: 404 });
    await expect(service.save('7', '5', { songIds: ['1'] })).rejects.toMatchObject({
      status: 404,
    });
  });

  test('test_invalidAlbumId_isRejected', async () => {
    const { service } = serviceWith();
    await expect(service.forAlbum('7', 'abc')).rejects.toMatchObject({ status: 400 });
  });

  test('test_save_needsSession_andSavesTheOrder', async () => {
    const { service, personal } = serviceWith();
    await expect(service.save(undefined, '5', {})).rejects.toMatchObject({ status: 401 });
    const result = await service.save('7', '5', { songIds: ['12', '11', '13'] });
    expect(personal.save).toHaveBeenCalledWith({
      userId: '7',
      albumId: '5',
      songIds: ['12', '11', '13'],
      privacy: null,
    });
    expect(result.created).toBe(true);
  });

  test('test_save_albumGoneMeanwhile_isNotFound', async () => {
    const { service } = serviceWith({ saved: null });
    await expect(service.save('7', '5', { songIds: ['11', '12', '13'] })).rejects.toMatchObject({
      status: 404,
    });
  });

  test('test_remove_needsSession_andAnExistingRanking', async () => {
    await expect(serviceWith().service.remove(undefined, '5')).rejects.toMatchObject({
      status: 401,
    });
    expect(await serviceWith().service.remove('7', '5')).toEqual({ removed: true });
    await expect(serviceWith({ removed: false }).service.remove('7', '5')).rejects.toMatchObject({
      status: 404,
      message: MESSAGES.noRanking,
    });
  });
});
