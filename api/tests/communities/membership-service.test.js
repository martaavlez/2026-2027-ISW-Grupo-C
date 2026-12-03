// Pruebas unitarias de HU-30, HU-52, HU-54 y HU-53 (entrar y salir de una comunidad), con el
// repositorio sustituido.
const { createMembershipService, entryOf } = require('../../src/communities/membership-service');

const PUBLIC = { access: 'public', role: null, requestPending: false, expulsions: 0 };
const PRIVATE = { ...PUBLIC, access: 'private' };

function serviceWith(overrides = {}, entry = PUBLIC) {
  const memberships = {
    findEntry: jest.fn().mockResolvedValue(entry),
    join: jest.fn().mockResolvedValue(),
    request: jest.fn().mockResolvedValue(true),
    isAdmin: jest.fn().mockResolvedValue(true),
    findPending: jest.fn().mockResolvedValue([]),
    answer: jest.fn().mockResolvedValue(true),
    leave: jest.fn().mockResolvedValue(true),
    ...overrides,
  };
  return { service: createMembershipService({ memberships }), memberships };
}

test('test_RN_17_entryOf_saysHowYouCanGetIn', () => {
  expect(entryOf(PUBLIC)).toBe('join');
  expect(entryOf(PRIVATE)).toBe('request');
  expect(entryOf({ ...PRIVATE, requestPending: true })).toBe('pending');
  expect(entryOf({ ...PUBLIC, role: 'member' })).toBeNull();
  // Tras una expulsión, también en una pública hay que pedirlo; tras dos, ya no se puede.
  expect(entryOf({ ...PUBLIC, expulsions: 1 })).toBe('request');
  expect(entryOf({ ...PUBLIC, expulsions: 2 })).toBe('banned');
});

describe('HU-30 · Unirse a una comunidad pública', () => {
  test('test_PA_30_01_public_joinsAtOnce', async () => {
    const { service, memberships } = serviceWith();
    await expect(service.join('7', '9')).resolves.toEqual({ role: 'member' });
    expect(memberships.join).toHaveBeenCalledWith('9', '7');
  });

  test('test_RN_17_private_alreadyMember_expelled_orWithoutSession_cannotJoin', async () => {
    const cases = [
      [PRIVATE, 400, 'Esta comunidad es privada: solicita el acceso a sus administradores.'],
      [{ ...PUBLIC, role: 'member' }, 409, 'Ya eres miembro de esta comunidad.'],
      [
        { ...PUBLIC, expulsions: 1 },
        400,
        'Te expulsaron de esta comunidad: para volver, solicita el acceso.',
      ],
      [{ ...PUBLIC, expulsions: 2 }, 400, 'Ya no puedes solicitar el acceso a esta comunidad.'],
    ];
    for (const [entry, status, form] of cases) {
      const { service, memberships } = serviceWith({}, entry);
      await expect(service.join('7', '9')).rejects.toMatchObject({ status, errors: { form } });
      expect(memberships.join).not.toHaveBeenCalled();
    }
    await expect(serviceWith().service.join(null, '9')).rejects.toMatchObject({ status: 401 });
    await expect(serviceWith({}, null).service.join('7', '9')).rejects.toMatchObject({
      status: 404,
    });
    await expect(serviceWith().service.join('7', 'x')).rejects.toMatchObject({ status: 404 });
  });
});

describe('HU-52 · Solicitar acceso a una comunidad privada', () => {
  test('test_PA_52_01_private_sendsTheRequest', async () => {
    const { service, memberships } = serviceWith({}, PRIVATE);
    await expect(service.requestAccess('7', '9')).resolves.toEqual({ entry: 'pending' });
    expect(memberships.request).toHaveBeenCalledWith('9', '7');
  });

  test('test_requestTwice_publicMemberOrBanned_isRejected', async () => {
    const cases = [
      [
        { ...PRIVATE, requestPending: true },
        409,
        'Ya has enviado una solicitud. Espera a que te respondan.',
      ],
      [PUBLIC, 400, 'Esta comunidad es pública: puedes unirte directamente.'],
      [{ ...PRIVATE, role: 'admin' }, 409, 'Ya eres miembro de esta comunidad.'],
      [{ ...PRIVATE, expulsions: 2 }, 400, 'Ya no puedes solicitar el acceso a esta comunidad.'],
    ];
    for (const [entry, status, form] of cases) {
      const { service } = serviceWith({}, entry);
      await expect(service.requestAccess('7', '9')).rejects.toMatchObject({
        status,
        errors: { form },
      });
    }
    const raced = serviceWith({ request: jest.fn().mockResolvedValue(false) }, PRIVATE);
    await expect(raced.service.requestAccess('7', '9')).rejects.toMatchObject({ status: 409 });
  });

  test('test_PA_32_02_expelledOnce_canRequestAgain', async () => {
    const { service } = serviceWith({}, { ...PUBLIC, expulsions: 1 });
    await expect(service.requestAccess('7', '9')).resolves.toEqual({ entry: 'pending' });
  });
});

describe('HU-54 · Responder solicitudes de acceso', () => {
  test('test_PA_54_01_02_adminAcceptsOrRejects', async () => {
    const { service, memberships } = serviceWith();
    await expect(service.answer('7', '9', '3', true)).resolves.toEqual({ status: 'accepted' });
    await expect(service.answer('7', '9', '3', false)).resolves.toEqual({ status: 'rejected' });
    expect(memberships.answer).toHaveBeenCalledWith('9', '3', true);
    expect(memberships.answer).toHaveBeenCalledWith('9', '3', false);
  });

  test('test_onlyAdmins_seeAndAnswer_andAnsweredRequestIsGone', async () => {
    const notAdmin = serviceWith({ isAdmin: jest.fn().mockResolvedValue(false) });
    await expect(notAdmin.service.listRequests('7', '9')).rejects.toMatchObject({
      status: 400,
      errors: { form: 'Solo los administradores de la comunidad pueden hacerlo.' },
    });
    await expect(notAdmin.service.answer('7', '9', '3', true)).rejects.toMatchObject({
      status: 400,
    });
    const gone = serviceWith({ answer: jest.fn().mockResolvedValue(false) });
    await expect(gone.service.answer('7', '9', '3', true)).rejects.toMatchObject({ status: 404 });
    await expect(serviceWith().service.answer('7', '9', 'x', true)).rejects.toMatchObject({
      status: 404,
    });
  });

  test('test_listRequests_cleansPhotos', async () => {
    const { service } = serviceWith({
      findPending: jest
        .fn()
        .mockResolvedValue([{ id: '3', username: 'bea', photoUrl: 'javascript:x', expulsions: 1 }]),
    });
    await expect(service.listRequests('7', '9')).resolves.toEqual({
      items: [{ id: '3', username: 'bea', photoUrl: null, expulsions: 1 }],
    });
  });
});

describe('HU-53 · Abandonar una comunidad', () => {
  test('test_PA_53_01_member_leaves', async () => {
    const { service, memberships } = serviceWith();
    await expect(service.leave('7', '9')).resolves.toEqual({ left: true });
    expect(memberships.leave).toHaveBeenCalledWith('9', '7');
  });

  test('test_PA_53_03_lastAdmin_mustNameAnotherFirst_andNotMemberIsRejected', async () => {
    const last = serviceWith({ leave: jest.fn().mockResolvedValue('lastAdmin') });
    await expect(last.service.leave('7', '9')).rejects.toMatchObject({
      status: 409,
      errors: {
        form: 'Eres el único administrador: antes de irte, nombra a otro administrador o elimina la comunidad.',
      },
    });
    const outsider = serviceWith({ leave: jest.fn().mockResolvedValue(false) });
    await expect(outsider.service.leave('7', '9')).rejects.toMatchObject({ status: 400 });
    await expect(serviceWith().service.leave(null, '9')).rejects.toMatchObject({ status: 401 });
  });
});
