// HU-14 · Crear una comunidad, HU-29 · Editarla, HU-51 · Eliminarla y entrar y salir de ella
// (HU-30, HU-52, HU-54 y HU-53), desde la app.
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import CommunitiesScreen from '../app/comunidades';
import CommunityScreen from '../app/comunidad/[id]';
import NewCommunityScreen from '../app/comunidad/nueva';
import { pickPhoto } from '../features/profile/pickPhoto';
import {
  createCommunity,
  deleteCommunity,
  getCommunities,
  getCommunity,
  getMyCommunities,
  answerCommunityRequest,
  getCommunityRequests,
  joinCommunity,
  leaveCommunity,
  requestCommunityAccess,
  updateCommunity,
  uploadCommunityImage,
  type Community,
} from '../services/communities-api';
import { clearSession, saveSession } from '../services/session';

const mockRouter = { replace: jest.fn(), push: jest.fn(), back: jest.fn() };

jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => ({ id: '9' }),
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => {
    const { Text: MockText } = jest.requireActual('react-native');
    return <MockText accessibilityHint={href}>{children}</MockText>;
  },
}));
jest.mock('../services/communities-api', () => ({
  createCommunity: jest.fn(),
  uploadCommunityImage: jest.fn(),
  getCommunity: jest.fn(),
  getCommunities: jest.fn(),
  getMyCommunities: jest.fn(),
  updateCommunity: jest.fn(),
  deleteCommunity: jest.fn(),
  joinCommunity: jest.fn(),
  requestCommunityAccess: jest.fn(),
  getCommunityRequests: jest.fn(),
  answerCommunityRequest: jest.fn(),
  leaveCommunity: jest.fn(),
}));
jest.mock('../features/profile/pickPhoto', () => ({ pickPhoto: jest.fn() }));

const session = {
  token: 'tok',
  user: { id: 1, name: 'Lucía', username: 'lucia', email: 'l@c.es', role: 'user' },
};

const failure = (errors: Record<string, string>) => ({
  ok: false as const,
  errors,
  needsLogin: false,
  notFound: false,
});

beforeEach(() => {
  jest.clearAllMocks();
  clearSession();
  jest.mocked(getCommunityRequests).mockResolvedValue({ ok: true, data: { items: [] } });
});

describe('HU-14 · Nueva comunidad', () => {
  async function fill() {
    await fireEvent.changeText(screen.getByLabelText('Nombre'), 'Indie de madrugada');
    await fireEvent.changeText(screen.getByLabelText('Descripción'), 'Para escuchar de noche');
    await fireEvent.changeText(screen.getByLabelText('Normas (opcional)'), 'Respeto');
    await fireEvent.press(screen.getByRole('radio', { name: 'PRIVADA' }));
  }

  test('test_PA_14_01_create_withImage_opensTheCommunity', async () => {
    saveSession(session);
    const blob = new Blob(['x'], { type: 'image/png' });
    jest.mocked(pickPhoto).mockResolvedValue({ ok: true, blob, preview: 'blob:1' });
    jest.mocked(createCommunity).mockResolvedValue({ ok: true, data: { id: '9' } });
    jest
      .mocked(uploadCommunityImage)
      .mockResolvedValue({ ok: true, data: { imageUrl: '/communities/9/image?v=1' } });
    await render(<NewCommunityScreen />);

    await fill();
    await fireEvent.press(screen.getByLabelText('Elegir imagen'));
    expect(await screen.findByLabelText('Cambiar imagen')).toBeTruthy();
    expect(screen.getByText('Al crearla pasarás a ser su administrador.')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Crear comunidad'));

    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith('/comunidad/9'));
    expect(createCommunity).toHaveBeenCalledWith('tok', {
      name: 'Indie de madrugada',
      description: 'Para escuchar de noche',
      rules: 'Respeto',
      access: 'private',
    });
    expect(uploadCommunityImage).toHaveBeenCalledWith('tok', '9', blob);
  });

  test('test_PA_14_02_repeatedName_asksForAnother', async () => {
    saveSession(session);
    jest
      .mocked(createCommunity)
      .mockResolvedValue(failure({ name: 'Ya existe una comunidad con ese nombre. Elige otro.' }));
    await render(<NewCommunityScreen />);
    await fill();
    await fireEvent.press(screen.getByLabelText('Crear comunidad'));
    expect(
      await screen.findByText('Ya existe una comunidad con ese nombre. Elige otro.'),
    ).toBeTruthy();
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  test('test_requiredFields_areCheckedBeforeSending', async () => {
    saveSession(session);
    await render(<NewCommunityScreen />);
    await fireEvent.press(screen.getByLabelText('Crear comunidad'));
    expect(screen.getByText('Ponle un nombre a la comunidad.')).toBeTruthy();
    expect(screen.getByText('Cuenta de qué va la comunidad.')).toBeTruthy();
    expect(screen.getByText('Elige si la comunidad es pública o privada.')).toBeTruthy();
    expect(createCommunity).not.toHaveBeenCalled();
  });

  test('test_invalidImage_isRejected_andVisitorIsAskedToLogIn', async () => {
    saveSession(session);
    jest
      .mocked(pickPhoto)
      .mockResolvedValue({ ok: false, error: 'La foto puede ocupar como máximo 1 MB.' });
    await render(<NewCommunityScreen />);
    await fireEvent.press(screen.getByLabelText('Elegir imagen'));
    expect(await screen.findByText('La foto puede ocupar como máximo 1 MB.')).toBeTruthy();

    clearSession();
    await render(<NewCommunityScreen />);
    expect(screen.getByText('Inicia sesión para crear una comunidad.')).toBeTruthy();
  });
});

test('test_communityPage_showsItsDataAndMyRole', async () => {
  saveSession(session);
  jest.mocked(getCommunity).mockResolvedValue({
    ok: true,
    data: {
      id: '9',
      name: 'Indie de madrugada',
      description: 'Para escuchar de noche',
      rules: '<b>Respeto</b>',
      access: 'private',
      imageUrl: null,
      membersCount: 1,
      myRole: 'main_admin',
      createdAt: '2026-11-30',
      creator: { username: 'lucia' },
    },
  });
  await render(<CommunityScreen />);
  expect(await screen.findByText('INDIE DE MADRUGADA')).toBeTruthy();
  expect(getCommunity).toHaveBeenCalledWith('9', 'tok');
  expect(screen.getByText('COMUNIDAD PRIVADA · 1 MIEMBRO · CREADA POR @LUCIA')).toBeTruthy();
  expect(screen.getByText('ERES ADMINISTRADOR PRINCIPAL')).toBeTruthy();
  // Las normas se muestran como texto, nunca como HTML.
  expect(screen.getByText('<b>Respeto</b>')).toBeTruthy();
});

test('test_communityPage_missing', async () => {
  jest.mocked(getCommunity).mockResolvedValue({ ...failure({ form: 'x' }), notFound: true });
  await render(<CommunityScreen />);
  expect(await screen.findByText('Esta comunidad no existe.')).toBeTruthy();
});

test('test_communitiesList_mineAndAll_withCreateButton', async () => {
  saveSession(session);
  const summary = {
    id: '9',
    name: 'Indie de madrugada',
    description: 'x',
    access: 'public' as const,
    imageUrl: null,
    membersCount: 3,
    myRole: 'member' as const,
  };
  jest.mocked(getMyCommunities).mockResolvedValue({ ok: true, data: { items: [summary] } });
  jest.mocked(getCommunities).mockResolvedValue({
    ok: true,
    data: { total: 1, offset: 0, pageSize: 24, items: [summary] },
  });
  await render(<CommunitiesScreen />);
  expect(await screen.findByText(/TUS COMUNIDADES/)).toBeTruthy();
  expect(screen.getByText(/TODAS LAS COMUNIDADES/)).toBeTruthy();
  expect(screen.getByText('+ Crear comunidad')).toBeTruthy();
  expect(screen.getAllByText('PÚBLICA · 3 MIEMBROS · MIEMBRO')).toHaveLength(2);
  expect(
    screen.getByText(
      'Únete a las comunidades existentes o crea la tuya propia para compartir música.',
    ),
  ).toBeTruthy();
});

describe('HU-29 · Editar una comunidad y HU-51 · Eliminarla', () => {
  const community: Community = {
    id: '9',
    name: 'Indie de madrugada',
    description: 'Para escuchar de noche',
    rules: 'Respeto',
    access: 'public',
    imageUrl: null,
    membersCount: 3,
    myRole: 'admin',
    createdAt: '2026-11-30',
    creator: { username: 'ana' },
  };

  async function openAs(myRole: Community['myRole']) {
    saveSession(session);
    jest.mocked(getCommunity).mockResolvedValue({ ok: true, data: { ...community, myRole } });
    await render(<CommunityScreen />);
    await screen.findByText('INDIE DE MADRUGADA');
  }

  test('test_PA_29_02_memberOrVisitor_hasNoOptionToEditOrDelete', async () => {
    await openAs('member');
    expect(screen.queryByLabelText('Editar')).toBeNull();
    expect(screen.queryByLabelText('Eliminar comunidad')).toBeNull();
  });

  test('test_PA_29_01_admin_editsAndSeesItUpdated', async () => {
    jest.mocked(updateCommunity).mockResolvedValue({
      ok: true,
      data: { ...community, description: 'Solo vinilos', access: 'private' },
    });
    await openAs('admin');

    await fireEvent.press(screen.getByLabelText('Editar'));
    expect(screen.getByLabelText('Nombre').props.value).toBe('Indie de madrugada');
    await fireEvent.changeText(screen.getByLabelText('Descripción'), 'Solo vinilos');
    await fireEvent.press(screen.getByRole('radio', { name: 'PRIVADA' }));
    await fireEvent.press(screen.getByLabelText('Guardar cambios'));

    expect(updateCommunity).toHaveBeenCalledWith('tok', '9', {
      name: 'Indie de madrugada',
      description: 'Solo vinilos',
      rules: 'Respeto',
      access: 'private',
    });
    expect(await screen.findByText('Solo vinilos')).toBeTruthy();
    expect(screen.getByText('COMUNIDAD PRIVADA · 3 MIEMBROS · CREADA POR @ANA')).toBeTruthy();
    expect(screen.queryByText('EDITAR COMUNIDAD')).toBeNull();
  });

  test('test_PA_29_01_editImage_isUploadedAfterSaving', async () => {
    const blob = new Blob(['x'], { type: 'image/png' });
    jest.mocked(pickPhoto).mockResolvedValue({ ok: true, blob, preview: 'blob:2' });
    jest.mocked(updateCommunity).mockResolvedValue({ ok: true, data: community });
    jest
      .mocked(uploadCommunityImage)
      .mockResolvedValue({ ok: true, data: { imageUrl: '/communities/9/image?v=2' } });
    await openAs('main_admin');

    await fireEvent.press(screen.getByLabelText('Editar'));
    await fireEvent.press(screen.getByLabelText('Cambiar imagen'));
    await fireEvent.press(screen.getByLabelText('Guardar cambios'));

    await waitFor(() => expect(uploadCommunityImage).toHaveBeenCalledWith('tok', '9', blob));
    await waitFor(() => expect(screen.queryByText('EDITAR COMUNIDAD')).toBeNull());
  });

  test('test_RN_16_repeatedName_andEmptyFields_areShown', async () => {
    jest
      .mocked(updateCommunity)
      .mockResolvedValue(failure({ name: 'Ya existe una comunidad con ese nombre. Elige otro.' }));
    await openAs('admin');

    await fireEvent.press(screen.getByLabelText('Editar'));
    await fireEvent.changeText(screen.getByLabelText('Descripción'), '   ');
    await fireEvent.press(screen.getByLabelText('Guardar cambios'));
    expect(screen.getByText('Cuenta de qué va la comunidad.')).toBeTruthy();
    expect(updateCommunity).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByLabelText('Descripción'), 'Otra');
    await fireEvent.press(screen.getByLabelText('Guardar cambios'));
    expect(
      await screen.findByText('Ya existe una comunidad con ese nombre. Elige otro.'),
    ).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('Cancelar'));
    expect(screen.queryByText('EDITAR COMUNIDAD')).toBeNull();
  });

  test('test_PA_51_01_delete_asksFirst_andGoesBackToCommunities', async () => {
    jest.mocked(deleteCommunity).mockResolvedValue({ ok: true, data: { deleted: true } });
    await openAs('admin');

    await fireEvent.press(screen.getByLabelText('Eliminar comunidad'));
    expect(screen.getByText('¿ELIMINAR LA COMUNIDAD?')).toBeTruthy();
    expect(deleteCommunity).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText('Cancelar'));
    expect(screen.queryByText('¿ELIMINAR LA COMUNIDAD?')).toBeNull();

    await fireEvent.press(screen.getByLabelText('Eliminar comunidad'));
    await fireEvent.press(screen.getByLabelText('Sí, eliminar'));

    expect(deleteCommunity).toHaveBeenCalledWith('tok', '9');
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith('/comunidades'));
  });

  test('test_delete_whenItFails_showsWhy_andExpiredSessionGoesToLogin', async () => {
    jest
      .mocked(deleteCommunity)
      .mockResolvedValueOnce(
        failure({ form: 'Solo los administradores de la comunidad pueden hacerlo.' }),
      )
      .mockResolvedValueOnce({ ...failure({ form: 'x' }), needsLogin: true });
    await openAs('admin');

    await fireEvent.press(screen.getByLabelText('Eliminar comunidad'));
    await fireEvent.press(screen.getByLabelText('Sí, eliminar'));
    expect(
      await screen.findByText('Solo los administradores de la comunidad pueden hacerlo.'),
    ).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('Sí, eliminar'));
    await waitFor(() =>
      expect(mockRouter.replace).toHaveBeenCalledWith({
        pathname: '/acceso',
        params: { aviso: 'caducada' },
      }),
    );
  });
});

describe('Entrar y salir: HU-30, HU-52, HU-54 y HU-53', () => {
  const base: Community = {
    id: '9',
    name: 'Indie de madrugada',
    description: 'Para escuchar de noche',
    rules: null,
    access: 'public',
    imageUrl: null,
    membersCount: 3,
    myRole: null,
    createdAt: '2026-11-30',
    creator: { username: 'ana' },
    entry: 'join',
    pendingRequests: null,
  };

  async function open(data: Partial<Community>, withSession = true) {
    if (withSession) saveSession(session);
    jest.mocked(getCommunity).mockResolvedValue({ ok: true, data: { ...base, ...data } });
    await render(<CommunityScreen />);
    await screen.findByText('INDIE DE MADRUGADA');
  }

  test('test_PA_30_01_public_join_reloadsAsMember', async () => {
    jest.mocked(joinCommunity).mockResolvedValue({ ok: true, data: { role: 'member' } });
    await open({});

    jest.mocked(getCommunity).mockResolvedValue({
      ok: true,
      data: { ...base, myRole: 'member', entry: null, membersCount: 4 },
    });
    await fireEvent.press(screen.getByLabelText('Unirme'));

    expect(joinCommunity).toHaveBeenCalledWith('tok', '9');
    expect(await screen.findByText('ERES MIEMBRO')).toBeTruthy();
    expect(screen.getByLabelText('Abandonar comunidad')).toBeTruthy();
    expect(screen.queryByLabelText('Editar')).toBeNull();
  });

  test('test_PA_52_01_private_requestAccess_thenSaysItIsPending', async () => {
    jest.mocked(requestCommunityAccess).mockResolvedValue({ ok: true, data: { entry: 'pending' } });
    await open({ access: 'private', entry: 'request' });
    expect(screen.queryByLabelText('Unirme')).toBeNull();

    jest.mocked(getCommunity).mockResolvedValue({
      ok: true,
      data: { ...base, access: 'private', entry: 'pending' },
    });
    await fireEvent.press(screen.getByLabelText('Solicitar acceso'));

    expect(requestCommunityAccess).toHaveBeenCalledWith('tok', '9');
    expect(await screen.findByText('SOLICITUD ENVIADA · ESPERANDO RESPUESTA')).toBeTruthy();
  });

  test('test_RN_17_banned_orVisitor_cannotJoin_andErrorsAreShown', async () => {
    await open({ entry: 'banned' });
    expect(screen.getByText(/ya no puedes volver a solicitar el acceso/)).toBeTruthy();
    expect(screen.queryByLabelText('Unirme')).toBeNull();
    await screen.unmount();

    clearSession();
    await open({ entry: null }, false);
    expect(screen.getByText('INICIA SESIÓN PARA UNIRTE →').props.accessibilityHint).toBe('/acceso');
    await screen.unmount();

    jest
      .mocked(joinCommunity)
      .mockResolvedValue(
        failure({ form: 'Te expulsaron de esta comunidad: para volver, solicita el acceso.' }),
      );
    await open({});
    await fireEvent.press(screen.getByLabelText('Unirme'));
    expect(await screen.findByText(/Te expulsaron de esta comunidad/)).toBeTruthy();
  });

  test('test_PA_54_01_02_admin_seesRequests_acceptsAndRejects', async () => {
    jest.mocked(getCommunityRequests).mockResolvedValue({
      ok: true,
      data: {
        items: [
          { id: '3', createdAt: '', username: 'bea', name: 'Bea', photoUrl: null, expulsions: 0 },
          { id: '4', createdAt: '', username: 'dani', name: 'Dani', photoUrl: null, expulsions: 1 },
        ],
      },
    });
    jest
      .mocked(answerCommunityRequest)
      .mockResolvedValue({ ok: true, data: { status: 'accepted' } });
    await open({ myRole: 'admin', entry: null, pendingRequests: 2 });

    expect(await screen.findByText('SOLICITUDES DE ACCESO · 2')).toBeTruthy();
    expect(screen.getByText('Dani · Ya le expulsaron una vez')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Aceptar la solicitud de @bea'));
    await waitFor(() => expect(answerCommunityRequest).toHaveBeenCalledWith('tok', '9', '3', true));
    await fireEvent.press(screen.getByLabelText('Rechazar la solicitud de @dani'));
    await waitFor(() =>
      expect(answerCommunityRequest).toHaveBeenCalledWith('tok', '9', '4', false),
    );
    expect(getCommunityRequests).toHaveBeenCalledTimes(3);
  });

  test('test_HU_54_withoutRequests_saysSo_andMembersDoNotSeeTheList', async () => {
    await open({ myRole: 'main_admin', entry: null, pendingRequests: 0 });
    expect(await screen.findByText('No hay solicitudes pendientes.')).toBeTruthy();
    await screen.unmount();

    await open({ myRole: 'member', entry: null });
    expect(screen.queryByText(/SOLICITUDES DE ACCESO/)).toBeNull();
    expect(getCommunityRequests).toHaveBeenCalledTimes(1);
  });

  test('test_PA_53_01_leave_asksFirst_andReloads', async () => {
    jest.mocked(leaveCommunity).mockResolvedValue({ ok: true, data: { left: true } });
    await open({ myRole: 'member', entry: null, access: 'private' });

    await fireEvent.press(screen.getByLabelText('Abandonar comunidad'));
    expect(screen.getByText('¿ABANDONAR LA COMUNIDAD?')).toBeTruthy();
    expect(screen.getByText(/tendrás que solicitar el acceso otra vez/)).toBeTruthy();
    jest.mocked(getCommunity).mockResolvedValue({
      ok: true,
      data: { ...base, access: 'private', entry: 'request' },
    });
    await fireEvent.press(screen.getByLabelText('Sí, abandonar'));

    expect(leaveCommunity).toHaveBeenCalledWith('tok', '9');
    expect(await screen.findByLabelText('Solicitar acceso')).toBeTruthy();
  });

  test('test_PA_53_03_lastAdmin_isToldToNameAnotherFirst', async () => {
    jest.mocked(leaveCommunity).mockResolvedValue(
      failure({
        form: 'Eres el único administrador: antes de irte, nombra a otro administrador o elimina la comunidad.',
      }),
    );
    await open({ myRole: 'main_admin', entry: null });

    await fireEvent.press(screen.getByLabelText('Abandonar comunidad'));
    await fireEvent.press(screen.getByLabelText('Sí, abandonar'));

    expect(await screen.findByText(/Eres el único administrador/)).toBeTruthy();
  });
});
