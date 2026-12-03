// Pruebas unitarias de HU-30, HU-52, HU-54 y HU-53 (entrar y salir de una comunidad), con el
// repositorio sustituido.
const {
  createMembershipService,
  entryOf,
  parseReason,
} = require('../../src/communities/membership-service');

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
    findMembers: jest.fn().mockResolvedValue([]),
    findUserId: jest.fn().mockResolvedValue('8'),
    invite: jest.fn().mockResolvedValue('invited'),
    findMyInvitations: jest.fn().mockResolvedValue([]),
    answerInvitation: jest.fn().mockResolvedValue('9'),
    setRole: jest.fn().mockResolvedValue('done'),
    findRole: jest.fn(async (_communityId, userId) => (userId === '7' ? 'main_admin' : 'member')),
    expel: jest.fn().mockResolvedValue('done'),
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
  // Con una invitación pendiente, se acepta o se rechaza.
  expect(entryOf({ ...PRIVATE, invitationId: '5' })).toBe('invited');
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

describe('HU-31 · Invitar a una comunidad', () => {
  test('test_PA_31_01_adminInvites_andTheInviteeAcceptsOrRejects', async () => {
    const { service, memberships } = serviceWith();
    await expect(service.invite('7', '9', { username: 'bea' })).resolves.toEqual({ invited: true });
    expect(memberships.findUserId).toHaveBeenCalledWith('bea', '7');
    expect(memberships.invite).toHaveBeenCalledWith('9', '8');

    await expect(service.answerInvitation('8', '5', true)).resolves.toEqual({
      role: 'member',
      communityId: '9',
    });
    await expect(service.answerInvitation('8', '5', false)).resolves.toEqual({
      status: 'rejected',
      communityId: '9',
    });
    expect(memberships.answerInvitation).toHaveBeenCalledWith('5', '8', true);
  });

  test('test_invite_memberPendingUnknownOrNotAdmin_isRejected', async () => {
    const member = serviceWith({ invite: jest.fn().mockResolvedValue('member') });
    await expect(member.service.invite('7', '9', { username: 'bea' })).rejects.toMatchObject({
      status: 409,
      errors: { username: 'Ya es miembro de la comunidad.' },
    });
    const pending = serviceWith({ invite: jest.fn().mockResolvedValue('pending') });
    await expect(pending.service.invite('7', '9', { username: 'bea' })).rejects.toMatchObject({
      status: 409,
    });
    const unknown = serviceWith({ findUserId: jest.fn().mockResolvedValue(null) });
    await expect(unknown.service.invite('7', '9', { username: 'nadie' })).rejects.toMatchObject({
      status: 404,
    });
    await expect(serviceWith().service.invite('7', '9', { username: '<b>' })).rejects.toMatchObject(
      { status: 404 },
    );
    const notAdmin = serviceWith({ isAdmin: jest.fn().mockResolvedValue(false) });
    await expect(notAdmin.service.invite('7', '9', { username: 'bea' })).rejects.toMatchObject({
      status: 400,
    });
  });

  test('test_invited_joiningOrRequesting_acceptsTheInvitation', async () => {
    const entry = { ...PRIVATE, invitationId: '5' };
    const { service, memberships } = serviceWith({}, entry);
    await expect(service.join('8', '9')).resolves.toMatchObject({ role: 'member' });
    await expect(service.requestAccess('8', '9')).resolves.toMatchObject({ role: 'member' });
    expect(memberships.answerInvitation).toHaveBeenCalledWith('5', '8', true);
  });

  test('test_answeredInvitation_isGone_andListCleansImages', async () => {
    const gone = serviceWith({ answerInvitation: jest.fn().mockResolvedValue(null) });
    await expect(gone.service.answerInvitation('8', '5', true)).rejects.toMatchObject({
      status: 404,
    });
    const { service } = serviceWith({
      findMyInvitations: jest.fn().mockResolvedValue([{ id: '5', imageUrl: 'javascript:x' }]),
    });
    await expect(service.listMyInvitations('8')).resolves.toEqual({
      items: [{ id: '5', imageUrl: null }],
    });
    await expect(service.listMyInvitations(null)).rejects.toMatchObject({ status: 401 });
  });
});

describe('HU-55 · Nombrar administrador y HU-32 · Expulsar a un miembro', () => {
  test('test_PA_55_01_adminNamesAnAdmin_onlyMainAdminRemovesIt', async () => {
    const { service, memberships } = serviceWith();
    await expect(service.setAdmin('7', '9', 'bea', true)).resolves.toEqual({ role: 'admin' });
    await expect(service.setAdmin('7', '9', 'bea', false)).resolves.toEqual({ role: 'member' });
    expect(memberships.setRole).toHaveBeenCalledWith('9', '8', 'admin');

    const plainAdmin = serviceWith({ findRole: jest.fn().mockResolvedValue('admin') });
    await expect(plainAdmin.service.setAdmin('7', '9', 'bea', false)).rejects.toMatchObject({
      status: 400,
      errors: {
        form: 'Solo el administrador principal puede quitar el rol o expulsar a otro administrador.',
      },
    });
  });

  test('test_PA_32_04_RN_24_nobodyTouchesTheCreator_norThemselves', async () => {
    const creator = serviceWith({
      findRole: jest.fn(async (_c, userId) => (userId === '7' ? 'admin' : 'main_admin')),
    });
    const form =
      'Nadie puede expulsar al creador de la comunidad ni quitarle el rol de administrador.';
    await expect(creator.service.setAdmin('7', '9', 'ana', false)).rejects.toMatchObject({
      errors: { form },
    });
    await expect(creator.service.expel('7', '9', 'ana', { reason: 'Spam' })).rejects.toMatchObject({
      errors: { form },
    });
    const self = serviceWith({ findUserId: jest.fn().mockResolvedValue('7') });
    await expect(self.service.expel('7', '9', 'yo_mismo', { reason: 'x' })).rejects.toMatchObject({
      errors: { form: 'No puedes hacerlo contigo.' },
    });
  });

  test('test_PA_32_01_expelWithReason_andOnlyMainAdminExpelsAdmins', async () => {
    const { service, memberships } = serviceWith();
    await expect(service.expel('7', '9', 'bea', { reason: ' Spam repetido ' })).resolves.toEqual({
      expelled: true,
    });
    expect(memberships.expel).toHaveBeenCalledWith('9', '8', {
      expelledBy: '7',
      reason: 'Spam repetido',
    });

    const adminVsAdmin = serviceWith({ findRole: jest.fn().mockResolvedValue('admin') });
    await expect(
      adminVsAdmin.service.expel('7', '9', 'bea', { reason: 'x' }),
    ).rejects.toMatchObject({ status: 400 });
    const notMember = serviceWith({
      findRole: jest.fn(async (_c, userId) => (userId === '7' ? 'main_admin' : null)),
    });
    await expect(notMember.service.expel('7', '9', 'bea', { reason: 'x' })).rejects.toMatchObject({
      status: 404,
    });
  });

  test('test_PA_32_01_reason_isRequiredShortAndPlainText', () => {
    expect(parseReason('  Insultos  ')).toBe('Insultos');
    expect(() => parseReason('  ')).toThrow(
      expect.objectContaining({ errors: { reason: 'Indica el motivo de la expulsión.' } }),
    );
    expect(() => parseReason('x'.repeat(301))).toThrow(expect.objectContaining({ status: 400 }));
    expect(() => parseReason('a\u0000b')).toThrow(expect.objectContaining({ status: 400 }));
    expect(() => parseReason(42)).toThrow(expect.objectContaining({ status: 400 }));
  });

  test('test_members_privateOnlyForMembers', async () => {
    const outsider = serviceWith({}, PRIVATE);
    await expect(outsider.service.listMembers('8', '9')).rejects.toMatchObject({ status: 400 });
    const visitor = serviceWith({
      findMembers: jest.fn().mockResolvedValue([{ username: 'ana', photoUrl: 'javascript:x' }]),
    });
    await expect(visitor.service.listMembers(null, '9')).resolves.toEqual({
      items: [{ username: 'ana', photoUrl: null }],
    });
  });
});
