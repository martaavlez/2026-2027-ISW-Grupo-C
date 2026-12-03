// Pruebas unitarias de HU-14 · Crear una comunidad, con el repositorio sustituido.
const {
  parseCommunityChanges,
  parseNewCommunity,
} = require('../../src/communities/community-rules');
const { createCommunityService } = require('../../src/communities/community-service');

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(8),
]);
const VALID = {
  name: ' Indie de noche ',
  description: 'Para escuchar de madrugada',
  access: 'public',
};

function serviceWith(overrides = {}) {
  const communities = {
    create: jest.fn().mockResolvedValue('9'),
    find: jest.fn().mockResolvedValue({
      id: '9',
      name: 'Indie',
      imageUrl: 'javascript:alert(1)',
      creatorUsername: 'lucia',
      myRole: 'main_admin',
    }),
    list: jest
      .fn()
      .mockResolvedValue({ total: 1, items: [{ id: '9', imageUrl: '/communities/9/image?v=1' }] }),
    findMine: jest.fn().mockResolvedValue([]),
    isAdmin: jest.fn().mockResolvedValue(true),
    saveImage: jest.fn().mockResolvedValue('/communities/9/image?v=2'),
    findImage: jest.fn().mockResolvedValue({ data: PNG, type: 'image/png' }),
    update: jest.fn().mockResolvedValue('updated'),
    remove: jest.fn().mockResolvedValue(true),
    ...overrides,
  };
  return { service: createCommunityService({ communities }), communities };
}

describe('reglas de una comunidad', () => {
  const errorsOf = (body) => {
    try {
      parseNewCommunity(body);
    } catch (error) {
      return error.errors;
    }
    return null;
  };

  test('test_PA_14_01_valid_isTrimmed_andRulesAreOptional', () => {
    expect(parseNewCommunity({ ...VALID, rules: '  ' })).toEqual({
      name: 'Indie de noche',
      description: 'Para escuchar de madrugada',
      rules: null,
      access: 'public',
    });
  });

  test('test_requiredFields_lengths_controlCharacters_andAccess', () => {
    expect(errorsOf({})).toEqual({
      name: 'Ponle un nombre a la comunidad.',
      description: 'Cuenta de qué va la comunidad.',
      access: 'Elige si la comunidad es pública o privada.',
    });
    expect(errorsOf({ ...VALID, name: 'x'.repeat(81) })).toHaveProperty('name');
    expect(errorsOf({ ...VALID, name: 'a\nb' })).toHaveProperty('name');
    expect(errorsOf({ ...VALID, description: 'x'.repeat(501) })).toHaveProperty('description');
    expect(errorsOf({ ...VALID, rules: 'x'.repeat(2001) })).toHaveProperty('rules');
    expect(errorsOf({ ...VALID, rules: 'a\u0000b' })).toHaveProperty('rules');
    expect(errorsOf({ ...VALID, access: 'secret' })).toHaveProperty('access');
    expect(errorsOf({ ...VALID, description: ['x'] })).toHaveProperty('description');
    // Las normas pueden tener varias líneas.
    expect(parseNewCommunity({ ...VALID, rules: '1. Respeto\n2. Sin spam' }).rules).toBe(
      '1. Respeto\n2. Sin spam',
    );
  });
});

describe('servicio de comunidades', () => {
  test('test_PA_14_01_create_needsLogin_andUsesTheTokenUser', async () => {
    const { service, communities } = serviceWith();
    await expect(service.create(null, VALID)).rejects.toMatchObject({ status: 401 });
    await expect(service.create('1', { ...VALID, creatorId: '2' })).resolves.toEqual({ id: '9' });
    expect(communities.create).toHaveBeenCalledWith(
      '1',
      expect.objectContaining({ name: 'Indie de noche' }),
    );
  });

  test('test_PA_14_02_repeatedName_asksForAnother', async () => {
    const { service } = serviceWith({ create: jest.fn().mockResolvedValue(null) });
    await expect(service.create('1', VALID)).rejects.toMatchObject({
      status: 409,
      errors: { name: 'Ya existe una comunidad con ese nombre. Elige otro.' },
    });
  });

  test('test_get_makesImagesSafe_andHidesTheInternalCreatorField', async () => {
    const community = await serviceWith().service.get('1', '9');
    expect(community).toMatchObject({
      imageUrl: null,
      creator: { username: 'lucia' },
      myRole: 'main_admin',
    });
    expect(community).not.toHaveProperty('creatorUsername');
    await expect(
      serviceWith({ find: jest.fn().mockResolvedValue(null) }).service.get('1', '9'),
    ).rejects.toMatchObject({
      status: 404,
    });
    await expect(serviceWith().service.get('1', '9 OR 1=1')).rejects.toMatchObject({ status: 404 });
  });

  test('test_list_keepsOwnImageUrls_andPages', async () => {
    const page = await serviceWith().service.list(null, '24');
    expect(page).toMatchObject({ total: 1, offset: 24, pageSize: 24 });
    expect(page.items[0].imageUrl).toBe('/communities/9/image?v=1');
    await expect(serviceWith().service.listMine(null)).rejects.toMatchObject({ status: 401 });
  });

  test('test_image_onlyAdmins_validImage_upTo1MB', async () => {
    const { service, communities } = serviceWith();
    await expect(service.updateImage('1', '9', PNG)).resolves.toEqual({
      imageUrl: '/communities/9/image?v=2',
    });
    expect(communities.saveImage).toHaveBeenCalledWith('9', { data: PNG, type: 'image/png' });
    await expect(
      service.updateImage('1', '9', Buffer.from('<svg onload=alert(1)>')),
    ).rejects.toMatchObject({
      status: 400,
      errors: { image: 'Elige una imagen JPEG, PNG o WebP.' },
    });
    await expect(
      service.updateImage('1', '9', Buffer.alloc(1024 * 1024 + 1)),
    ).rejects.toMatchObject({
      errors: { image: 'La imagen puede ocupar como máximo 1 MB.' },
    });
    const notAdmin = serviceWith({ isAdmin: jest.fn().mockResolvedValue(false) });
    await expect(notAdmin.service.updateImage('2', '9', PNG)).rejects.toMatchObject({
      status: 400,
    });
    expect(notAdmin.communities.saveImage).not.toHaveBeenCalled();
    const missing = serviceWith({
      isAdmin: jest.fn().mockResolvedValue(false),
      find: jest.fn().mockResolvedValue(null),
    });
    await expect(missing.service.updateImage('2', '9', PNG)).rejects.toMatchObject({ status: 404 });
    await expect(service.updateImage(null, '9', PNG)).rejects.toMatchObject({ status: 401 });
  });
});

describe('HU-29 · Editar una comunidad y HU-51 · Eliminarla', () => {
  test('test_PA_29_01_changes_onlyWhatArrives_withTheSameRules', () => {
    expect(parseCommunityChanges({ description: ' Nueva ', access: 'private', rules: '' })).toEqual(
      {
        description: 'Nueva',
        access: 'private',
        rules: null,
      },
    );
    expect(parseCommunityChanges({ name: ' Indie ' })).toEqual({ name: 'Indie' });
    expect(() => parseCommunityChanges({ name: '', description: '', access: 'all' })).toThrow(
      expect.objectContaining({
        errors: {
          name: 'Ponle un nombre a la comunidad.',
          description: 'Cuenta de qué va la comunidad.',
          access: 'Elige si la comunidad es pública o privada.',
        },
      }),
    );
    expect(() => parseCommunityChanges({ creatorId: '1' })).toThrow(
      expect.objectContaining({ errors: { form: 'No hay nada que cambiar.' } }),
    );
  });

  test('test_PA_29_01_admin_updates_andGetsTheCommunityBack', async () => {
    const { service, communities } = serviceWith();

    await expect(
      service.update('7', '9', { access: 'private', userId: '1' }),
    ).resolves.toMatchObject({ id: '9', name: 'Indie' });
    expect(communities.update).toHaveBeenCalledWith('9', '7', { access: 'private' });
  });

  test('test_PA_29_02_RN_13_notAdmin_isRejected_andMissingIsNotFound', async () => {
    const notAdmin = serviceWith({ update: jest.fn().mockResolvedValue(null) });
    await expect(notAdmin.service.update('7', '9', { name: 'X' })).rejects.toMatchObject({
      status: 400,
      errors: { form: 'Solo los administradores de la comunidad pueden hacerlo.' },
    });
    const missing = serviceWith({
      update: jest.fn().mockResolvedValue(null),
      find: jest.fn().mockResolvedValue(null),
    });
    await expect(missing.service.update('7', '9', { name: 'X' })).rejects.toMatchObject({
      status: 404,
    });
    await expect(serviceWith().service.update(null, '9', { name: 'X' })).rejects.toMatchObject({
      status: 401,
    });
    await expect(serviceWith().service.update('7', 'x', { name: 'X' })).rejects.toMatchObject({
      status: 404,
    });
  });

  test('test_RN_16_repeatedName_whenEditing_asksForAnother', async () => {
    const { service } = serviceWith({ update: jest.fn().mockResolvedValue('nameTaken') });
    await expect(service.update('7', '9', { name: 'Otra' })).rejects.toMatchObject({
      status: 409,
      errors: { name: 'Ya existe una comunidad con ese nombre. Elige otro.' },
    });
  });

  test('test_PA_51_01_admin_deletes_othersCannot', async () => {
    const { service, communities } = serviceWith();
    await expect(service.remove('7', '9')).resolves.toEqual({ deleted: true });
    expect(communities.remove).toHaveBeenCalledWith('9', '7');

    const notAdmin = serviceWith({ remove: jest.fn().mockResolvedValue(false) });
    await expect(notAdmin.service.remove('7', '9')).rejects.toMatchObject({ status: 400 });
    await expect(serviceWith().service.remove(null, '9')).rejects.toMatchObject({ status: 401 });
  });
});
