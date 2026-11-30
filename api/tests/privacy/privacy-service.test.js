// Pruebas unitarias de HU-43 · Configurar la privacidad de mi cuenta, con el repositorio sustituido.
const { createPrivacyService, parseSettings } = require('../../src/privacy/privacy-service');

const SETTINGS = { defaultContentPrivacy: 'public', favoritesVisibility: 'public' };

function serviceWith(found = SETTINGS) {
  const privacy = { find: jest.fn().mockResolvedValue(found), save: jest.fn().mockResolvedValue() };
  return { service: createPrivacyService({ privacy }), privacy };
}

test('test_parseSettings_onlyKnownFields_withValidLevels', () => {
  expect(parseSettings({ defaultContentPrivacy: 'friends', userId: '9', role: 'admin' })).toEqual({
    defaultContentPrivacy: 'friends',
  });
  expect(() => parseSettings({ favoritesVisibility: 'nobody' })).toThrow(
    expect.objectContaining({
      errors: { favoritesVisibility: 'Elige público, solo amigos o privado.' },
    }),
  );
  expect(() => parseSettings({ defaultContentPrivacy: ['public'] })).toThrow(
    expect.objectContaining({ status: 400 }),
  );
  expect(() => parseSettings({})).toThrow(expect.objectContaining({ status: 400 }));
});

test('test_get_needsLogin_andAnActiveAccount', async () => {
  await expect(serviceWith().service.get(null)).rejects.toMatchObject({ status: 401 });
  await expect(serviceWith(null).service.get('1')).rejects.toMatchObject({ status: 404 });
  await expect(serviceWith().service.get('1')).resolves.toEqual(SETTINGS);
});

test('test_PA_43_01_update_savesForTheTokenUser', async () => {
  const { service, privacy } = serviceWith();
  await service.update('1', { defaultContentPrivacy: 'friends' });
  expect(privacy.save).toHaveBeenCalledWith('1', { defaultContentPrivacy: 'friends' });
  await expect(
    serviceWith().service.update(null, { favoritesVisibility: 'private' }),
  ).rejects.toMatchObject({
    status: 401,
  });
  const invalid = serviceWith();
  await expect(invalid.service.update('1', { favoritesVisibility: 'x' })).rejects.toMatchObject({
    status: 400,
  });
  expect(invalid.privacy.save).not.toHaveBeenCalled();
});
