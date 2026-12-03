// Reglas del panel del administrador con el repositorio simulado.
const { createAdminService, parseItemChanges, MESSAGES } = require('../../src/admin/admin-service');

function serviceWith(overrides = {}) {
  const admin = {
    isAdmin: jest.fn().mockResolvedValue(true),
    findSummary: jest.fn().mockResolvedValue({ pendingReports: 2 }),
    findReports: jest.fn().mockResolvedValue([]),
    acceptReport: jest.fn().mockResolvedValue({ resolved: 2 }),
    rejectReport: jest.fn().mockResolvedValue({ resolved: 1 }),
    findUsers: jest.fn().mockResolvedValue([]),
    suspend: jest.fn().mockResolvedValue({ username: 'ana', status: 'suspended' }),
    lift: jest.fn().mockResolvedValue({ username: 'ana', status: 'active' }),
    updateItem: jest.fn().mockResolvedValue({ id: '1' }),
    findImpact: jest.fn().mockResolvedValue({ name: 'X' }),
    removeItem: jest.fn().mockResolvedValue(true),
    findExclusions: jest.fn().mockResolvedValue([]),
    findImports: jest.fn().mockResolvedValue([]),
    ...overrides,
  };
  return { service: createAdminService({ admin }), admin };
}

const errorsOf = (fn) => {
  try {
    fn();
  } catch (error) {
    return error.errors;
  }
  return null;
};

describe('parseItemChanges (HU-40)', () => {
  const now = new Date('2026-12-03T12:00:00Z');

  test('test_album_validValues_areTrimmed_andEmptyBecomeNull', () => {
    expect(
      parseItemChanges(
        'album',
        { title: '  Mareas ', type: 'ep', releaseYear: '2020', genre: '' },
        now,
      ),
    ).toEqual(['Mareas', 'ep', 2020, null]);
  });

  test('test_album_invalidValues_explainEachField', () => {
    expect(
      errorsOf(() =>
        parseItemChanges(
          'album',
          { title: '', type: 'lp', releaseYear: 2030, genre: 'x'.repeat(51) },
          now,
        ),
      ),
    ).toEqual({
      title: MESSAGES.titleMissing,
      type: MESSAGES.typeInvalid,
      releaseYear: MESSAGES.yearInvalid,
      genre: MESSAGES.genreTooLong,
    });
  });

  test('test_song_needsADuration_andAValidTrack', () => {
    expect(parseItemChanges('song', { title: 'Tema', durationSeconds: 200 })).toEqual([
      'Tema',
      null,
      200,
      null,
    ]);
    expect(
      errorsOf(() => parseItemChanges('song', { title: 'x'.repeat(201), trackNumber: 0 })),
    ).toEqual({
      title: MESSAGES.titleTooLong,
      trackNumber: MESSAGES.trackInvalid,
      durationSeconds: MESSAGES.durationInvalid,
    });
  });

  test('test_artist_descriptionKeepsNewLines_butNotOtherControlCharacters', () => {
    expect(parseItemChanges('artist', { name: 'Queen', description: 'Uno\nDos' })).toEqual([
      'Queen',
      'Uno\nDos',
      null,
    ]);
    expect(
      errorsOf(() => parseItemChanges('artist', { name: ' ', description: 'a\u0007' })),
    ).toEqual({
      name: MESSAGES.nameMissing,
      description: MESSAGES.descriptionTooLong,
    });
    expect(errorsOf(() => parseItemChanges('artist', { name: 'x'.repeat(151), genre: 5 }))).toEqual(
      {
        name: MESSAGES.nameTooLong,
        genre: MESSAGES.genreTooLong,
      },
    );
  });
});

describe('createAdminService', () => {
  test('test_withoutSession_401_andWithoutRole_403', async () => {
    const { service } = serviceWith({ isAdmin: jest.fn().mockResolvedValue(false) });
    await expect(service.summary(undefined)).rejects.toMatchObject({ status: 401 });
    await expect(service.summary('7')).rejects.toMatchObject({ status: 403 });
  });

  test('test_reports_defaultToPending_andResolutionsGoToTheRepository', async () => {
    const { service, admin } = serviceWith();
    await service.reports('1', 'otra');
    expect(admin.findReports).toHaveBeenCalledWith('pending');
    await service.reports('1', 'resolved');
    expect(admin.findReports).toHaveBeenCalledWith('resolved');
    expect(await service.resolveReport('1', '5', 'accept')).toEqual({
      status: 'accepted',
      resolved: 2,
    });
    expect(await service.resolveReport('1', '5', 'reject')).toEqual({
      status: 'rejected',
      resolved: 1,
    });
    expect(admin.acceptReport).toHaveBeenCalledWith('5', '1');
  });

  test('test_reportAlreadyResolved_isNotFound', async () => {
    const { service } = serviceWith({ acceptReport: jest.fn().mockResolvedValue(null) });
    await expect(service.resolveReport('1', '5', 'accept')).rejects.toMatchObject({
      status: 404,
      message: MESSAGES.reportGone,
    });
  });

  test('test_users_searchIsTrimmed_andSuspensionNeedsAReason', async () => {
    const { service, admin } = serviceWith();
    await service.users('1', { q: '  ana ', suspended: 'true' });
    expect(admin.findUsers).toHaveBeenCalledWith('ana', true);
    await service.users('1', {});
    expect(admin.findUsers).toHaveBeenCalledWith('', false);
    await expect(service.suspend('1', 'ana', {})).rejects.toMatchObject({
      errors: { reason: MESSAGES.reasonMissing },
    });
    await expect(service.suspend('1', 'ana', { reason: 'x'.repeat(301) })).rejects.toMatchObject({
      errors: { reason: MESSAGES.reasonTooLong },
    });
    expect(await service.suspend('1', 'ana', { reason: ' Spam ' })).toMatchObject({
      status: 'suspended',
    });
    expect(admin.suspend).toHaveBeenCalledWith('ana', 'Spam');
    expect(await service.lift('1', 'ana')).toMatchObject({ status: 'active' });
  });

  test('test_unknownUser_isNotFound', async () => {
    const { service } = serviceWith({
      suspend: jest.fn().mockResolvedValue(null),
      lift: jest.fn().mockResolvedValue(null),
    });
    await expect(service.suspend('1', 'x', { reason: 'r' })).rejects.toMatchObject({ status: 404 });
    await expect(service.lift('1', 'x')).rejects.toMatchObject({ status: 404 });
  });

  test('test_catalog_kindAndIdAreChecked_andMissingItemsAreNotFound', async () => {
    const { service, admin } = serviceWith();
    await expect(service.removeItem('1', 'disco', '1')).rejects.toMatchObject({ status: 400 });
    await expect(service.impact('1', 'album', 'abc')).rejects.toMatchObject({ status: 400 });
    expect(await service.updateItem('1', 'artist', '3', { name: 'Queen' })).toEqual({
      updated: true,
    });
    expect(admin.updateItem).toHaveBeenCalledWith('artist', '3', ['Queen', null, null]);
    expect(await service.removeItem('1', 'song', '4')).toEqual({ removed: true });
    expect(admin.removeItem).toHaveBeenCalledWith('song', '4', '1');
    expect(await service.impact('1', 'album', '2')).toEqual({ name: 'X' });
    expect(await service.exclusions('1')).toEqual({ items: [] });
    expect(await service.imports('1')).toEqual({ items: [] });
    expect(await service.summary('1')).toEqual({ pendingReports: 2 });

    const gone = serviceWith({
      updateItem: jest.fn().mockResolvedValue(null),
      findImpact: jest.fn().mockResolvedValue(null),
      removeItem: jest.fn().mockResolvedValue(false),
    }).service;
    await expect(gone.updateItem('1', 'artist', '3', { name: 'Q' })).rejects.toMatchObject({
      status: 404,
    });
    await expect(gone.impact('1', 'album', '3')).rejects.toMatchObject({ status: 404 });
    await expect(gone.removeItem('1', 'album', '3')).rejects.toMatchObject({ status: 404 });
  });
});
