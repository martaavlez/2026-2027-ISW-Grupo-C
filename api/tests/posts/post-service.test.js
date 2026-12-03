// Pruebas unitarias de HU-33, HU-38 y HU-39 (publicaciones de una comunidad), con el repositorio
// sustituido.
const { createPostService, parsePost } = require('../../src/posts/post-service');

const MEMBER = { access: 'private', role: 'member' };

function serviceWith(overrides = {}, access = MEMBER) {
  const posts = {
    findAccess: jest.fn().mockResolvedValue(access),
    findPosts: jest.fn().mockResolvedValue({
      total: 1,
      items: [
        {
          id: '3',
          body: 'Escuchad esto',
          author: { username: 'ana', photoUrl: 'javascript:x' },
          item: { kind: 'song', id: '5', coverUrl: 'javascript:y' },
        },
      ],
    }),
    itemExists: jest.fn().mockResolvedValue(true),
    create: jest.fn().mockResolvedValue('3'),
    findPost: jest.fn().mockResolvedValue({ authorId: '8' }),
    remove: jest.fn().mockResolvedValue(true),
    report: jest.fn().mockResolvedValue(true),
    findPendingReports: jest.fn().mockResolvedValue([]),
    resolve: jest.fn().mockResolvedValue(true),
    ...overrides,
  };
  return { service: createPostService({ posts }), posts };
}

describe('HU-33 · Publicar en una comunidad', () => {
  test('test_parsePost_messageItemOrBoth', () => {
    expect(parsePost({ body: ' Hola ' })).toEqual({ body: 'Hola', kind: null, itemId: null });
    expect(parsePost({ kind: 'album', itemId: '4' })).toEqual({
      body: null,
      kind: 'album',
      itemId: '4',
    });
    expect(() => parsePost({ body: '  ' })).toThrow(
      expect.objectContaining({
        errors: { body: 'Escribe un mensaje o elige una canción o un álbum.' },
      }),
    );
    expect(() => parsePost({ body: 'x'.repeat(1001) })).toThrow(
      expect.objectContaining({ status: 400 }),
    );
    expect(() => parsePost({ body: 'a\u0000b' })).toThrow(expect.objectContaining({ status: 400 }));
    expect(() => parsePost({ body: 3 })).toThrow(expect.objectContaining({ status: 400 }));
    expect(() => parsePost({ kind: 'artist', itemId: '4' })).toThrow(
      expect.objectContaining({ errors: { item: 'Esa canción o ese álbum no existe.' } }),
    );
    expect(() => parsePost({ kind: 'song', itemId: 'x' })).toThrow(
      expect.objectContaining({ status: 404 }),
    );
  });

  test('test_PA_33_01_member_publishesWithASong', async () => {
    const { service, posts } = serviceWith();
    await expect(
      service.create('7', '9', { body: 'Mirad', kind: 'song', itemId: '5', authorId: '1' }),
    ).resolves.toEqual({ id: '3' });
    expect(posts.create).toHaveBeenCalledWith('9', '7', {
      body: 'Mirad',
      kind: 'song',
      itemId: '5',
    });
  });

  test('test_create_notMember_missingItem_orWithoutSession_isRejected', async () => {
    const outsider = serviceWith({}, { access: 'public', role: null });
    await expect(outsider.service.create('7', '9', { body: 'x' })).rejects.toMatchObject({
      status: 400,
      errors: { form: 'Únete a la comunidad para publicar.' },
    });
    const missing = serviceWith({ itemExists: jest.fn().mockResolvedValue(false) });
    await expect(
      missing.service.create('7', '9', { kind: 'song', itemId: '5' }),
    ).rejects.toMatchObject({
      status: 404,
    });
    await expect(serviceWith().service.create(null, '9', { body: 'x' })).rejects.toMatchObject({
      status: 401,
    });
    await expect(
      serviceWith({ findAccess: jest.fn().mockResolvedValue(null) }).service.create('7', '9', {
        body: 'x',
      }),
    ).rejects.toMatchObject({ status: 404 });
  });

  test('test_PA_33_01_03_list_membersOrPublic_cleansImages', async () => {
    const { service } = serviceWith();
    const page = await service.list('7', '9', '20');
    expect(page).toMatchObject({
      total: 1,
      offset: 20,
      pageSize: 20,
      canPost: true,
      canModerate: false,
    });
    expect(page.items[0].author.photoUrl).toBeNull();
    expect(page.items[0].item.coverUrl).toBeNull();

    const outsider = serviceWith({}, { access: 'private', role: null });
    await expect(outsider.service.list('7', '9')).rejects.toMatchObject({
      status: 400,
      errors: { form: 'Solo sus miembros ven las publicaciones de una comunidad privada.' },
    });
    const visitor = serviceWith({}, { access: 'public', role: null });
    await expect(visitor.service.list(null, '9')).resolves.toMatchObject({ canPost: false });
  });

  test('test_PA_33_02_author_deletes_othersCannot_adminCanAndNotifies', async () => {
    const mine = serviceWith({ findPost: jest.fn().mockResolvedValue({ authorId: '7' }) });
    await expect(mine.service.remove('7', '9', '3')).resolves.toEqual({ deleted: true });
    expect(mine.posts.remove).toHaveBeenCalledWith('9', '3', { notifyAuthorId: null });

    const other = serviceWith();
    await expect(other.service.remove('7', '9', '3')).rejects.toMatchObject({
      errors: { form: 'Solo puedes eliminar tus publicaciones.' },
    });
    const admin = serviceWith({}, { access: 'private', role: 'admin' });
    await admin.service.remove('7', '9', '3');
    expect(admin.posts.remove).toHaveBeenCalledWith('9', '3', { notifyAuthorId: '8' });
    const gone = serviceWith({ findPost: jest.fn().mockResolvedValue(null) });
    await expect(gone.service.remove('7', '9', '3')).rejects.toMatchObject({ status: 404 });
  });
});

describe('HU-38 · Denunciar una publicación y HU-39 · Moderar', () => {
  test('test_PA_38_01_02_report_onceWithAReason', async () => {
    const { service, posts } = serviceWith();
    await expect(service.report('7', '9', '3', { reason: 'spam' })).resolves.toEqual({
      status: 'pending',
    });
    expect(posts.report).toHaveBeenCalledWith('9', '3', '7', { reason: 'spam', comment: null });

    const again = serviceWith({ report: jest.fn().mockResolvedValue(false) });
    await expect(again.service.report('7', '9', '3', { reason: 'spam' })).rejects.toMatchObject({
      status: 409,
      errors: { form: 'Ya has denunciado esta publicación. Está en revisión.' },
    });
  });

  test('test_report_own_invisible_orWithoutReason_isRejected', async () => {
    const own = serviceWith({ findPost: jest.fn().mockResolvedValue({ authorId: '7' }) });
    await expect(own.service.report('7', '9', '3', { reason: 'spam' })).rejects.toMatchObject({
      errors: { form: 'No puedes denunciar tu propia publicación.' },
    });
    const outsider = serviceWith({}, { access: 'private', role: null });
    await expect(outsider.service.report('7', '9', '3', { reason: 'spam' })).rejects.toMatchObject({
      status: 404,
    });
    await expect(serviceWith().service.report('7', '9', '3', {})).rejects.toMatchObject({
      status: 400,
    });
  });

  test('test_PA_39_01_02_03_onlyAdmins_listAndResolve', async () => {
    const admin = serviceWith({}, { access: 'private', role: 'main_admin' });
    await expect(admin.service.listReports('7', '9')).resolves.toEqual({ items: [] });
    await expect(admin.service.resolve('7', '9', '4', true)).resolves.toEqual({
      status: 'accepted',
    });
    await expect(admin.service.resolve('7', '9', '4', false)).resolves.toEqual({
      status: 'rejected',
    });
    expect(admin.posts.resolve).toHaveBeenCalledWith('9', '4', '7', true);

    const member = serviceWith();
    await expect(member.service.listReports('7', '9')).rejects.toMatchObject({
      errors: { form: 'Solo los administradores de la comunidad pueden hacerlo.' },
    });
    const gone = serviceWith(
      { resolve: jest.fn().mockResolvedValue(false) },
      { access: 'public', role: 'admin' },
    );
    await expect(gone.service.resolve('7', '9', '4', true)).rejects.toMatchObject({ status: 404 });
  });
});
