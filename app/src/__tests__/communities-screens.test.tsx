// HU-14 · Crear una comunidad, desde la app.
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import CommunitiesScreen from '../app/comunidades';
import CommunityScreen from '../app/comunidad/[id]';
import NewCommunityScreen from '../app/comunidad/nueva';
import { pickPhoto } from '../features/profile/pickPhoto';
import {
  createCommunity,
  getCommunities,
  getCommunity,
  getMyCommunities,
  uploadCommunityImage,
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
