// HU-44 · Crear mi ranking personal de un álbum, desde la ficha del álbum.
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { PersonalRankings } from '../components/PersonalRankings';
import { ProfileRankings } from '../components/ProfileRankings';
import type { AlbumSong } from '../services/api';
import {
  deleteRanking,
  getAlbumRankings,
  saveRanking,
  type AlbumRankings,
  type PersonalRanking,
} from '../services/rankings-api';
import { clearSession, getSession, saveSession } from '../services/session';

const mockRouter = { replace: jest.fn() };
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => {
    const { Text: MockText } = jest.requireActual('react-native');
    return <MockText accessibilityHint={href}>{children}</MockText>;
  },
}));
jest.mock('../services/rankings-api', () => ({
  getAlbumRankings: jest.fn(),
  saveRanking: jest.fn(),
  deleteRanking: jest.fn(),
}));

const session = {
  token: 'tok',
  user: { id: 1, name: 'Ana', username: 'ana', email: 'a@c.es', role: 'user' },
};
const song = (n: number): AlbumSong => ({
  id: String(n),
  title: `Tema ${n}`,
  trackNumber: n,
  durationSeconds: 200,
  averageRating: null,
});
const SONGS = [1, 2, 3, 4].map(song);
const ranking = (overrides: Partial<PersonalRanking> = {}): PersonalRanking => ({
  id: '8',
  privacy: 'public',
  createdAt: new Date().toISOString(),
  updatedAt: null,
  username: 'ana',
  name: 'Ana',
  photoUrl: null,
  songs: [
    { id: '3', title: 'Tema 3' },
    { id: '1', title: 'Tema 1' },
    { id: '2', title: 'Tema 2' },
  ],
  ...overrides,
});
const data = (overrides: Partial<AlbumRankings> = {}) => ({
  ok: true as const,
  data: { canCreate: true, minSongs: 3, mine: null, items: [], ...overrides },
});

const renderRankings = (songs = SONGS) =>
  render(<PersonalRankings albumId="5" songs={songs} defaultPrivacy="friends" />);

beforeEach(() => {
  jest.clearAllMocks();
  clearSession();
  saveSession(session);
});

test('test_PA_44_01_createsARanking_inTheChosenOrder_withDefaultPrivacy', async () => {
  jest.mocked(getAlbumRankings).mockResolvedValue(data());
  jest.mocked(saveRanking).mockResolvedValue({
    ok: true,
    data: { created: true, ranking: ranking({ privacy: 'friends' }) },
  });
  await renderRankings();

  await fireEvent.press(await screen.findByRole('button', { name: 'Crear mi ranking' }));
  for (const n of [3, 1, 2]) {
    await fireEvent.press(screen.getByRole('button', { name: `Añadir Tema ${n}` }));
  }
  // La privacidad por defecto ya viene marcada.
  expect(screen.getByRole('radio', { name: 'SOLO AMIGOS' }).props.accessibilityState.checked).toBe(
    true,
  );
  await fireEvent.press(screen.getByRole('button', { name: 'Guardar ranking' }));

  expect(saveRanking).toHaveBeenCalledWith('tok', '5', { songIds: ['3', '1', '2'] });
  expect(await screen.findByText('TU RANKING · SOLO AMIGOS')).toBeTruthy();
  expect(getAlbumRankings).toHaveBeenCalledWith('5', 'tok');
});

test('test_PA_44_03_twoSongs_asksForThree_withoutCallingTheApi', async () => {
  jest.mocked(getAlbumRankings).mockResolvedValue(data());
  await renderRankings();
  await fireEvent.press(await screen.findByRole('button', { name: 'Crear mi ranking' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Añadir Tema 1' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Añadir Tema 2' }));

  await fireEvent.press(screen.getByRole('button', { name: 'Guardar ranking' }));

  expect(screen.getByRole('alert')).toHaveTextContent(
    'Elige al menos 3 canciones para tu ranking.',
  );
  expect(saveRanking).not.toHaveBeenCalled();
});

test('test_PA_44_04_allSongsAdded_offersNoMore', async () => {
  jest.mocked(getAlbumRankings).mockResolvedValue(data());
  await renderRankings();
  await fireEvent.press(await screen.findByRole('button', { name: 'Crear mi ranking' }));
  for (const n of [1, 2, 3, 4]) {
    await fireEvent.press(screen.getByRole('button', { name: `Añadir Tema ${n}` }));
  }
  expect(screen.getByText('Ya están todas las canciones del álbum.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /^Añadir/ })).toBeNull();
});

test('test_PA_44_07_editsOrderAndPrivacy_removesASong_andDeletes', async () => {
  const mine = ranking({
    songs: [
      { id: '3', title: 'Tema 3' },
      { id: '1', title: 'Tema 1' },
      { id: '2', title: 'Tema 2' },
      { id: '4', title: 'Tema 4' },
    ],
  });
  jest.mocked(getAlbumRankings).mockResolvedValue(data({ mine }));
  jest.mocked(saveRanking).mockResolvedValue({
    ok: true,
    data: { created: false, ranking: ranking({ privacy: 'private' }) },
  });
  jest.mocked(deleteRanking).mockResolvedValue({ ok: true, data: { removed: true } });
  await renderRankings();

  await fireEvent.press(await screen.findByRole('button', { name: 'Editar' }));
  expect(
    screen.getByRole('button', { name: 'Subir Tema 3' }).props.accessibilityState.disabled,
  ).toBe(true);
  await fireEvent.press(screen.getByRole('button', { name: 'Bajar Tema 3' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Subir Tema 2' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Quitar Tema 4' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'PRIVADO' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Guardar ranking' }));

  expect(saveRanking).toHaveBeenCalledWith('tok', '5', {
    songIds: ['1', '2', '3'],
    privacy: 'private',
  });
  expect(await screen.findByText('TU RANKING · PRIVADO')).toBeTruthy();

  await fireEvent.press(screen.getByRole('button', { name: 'Eliminar mi ranking' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Sí, eliminar' }));
  expect(deleteRanking).toHaveBeenCalledWith('tok', '5');
  expect(await screen.findByRole('button', { name: 'Crear mi ranking' })).toBeTruthy();
});

test('test_cancelAndApiErrors_areHandled', async () => {
  jest.mocked(getAlbumRankings).mockResolvedValue(data({ mine: ranking() }));
  jest.mocked(saveRanking).mockResolvedValue({
    ok: false,
    errors: { songIds: 'Solo puedes elegir canciones de este álbum.' },
    needsLogin: false,
    notFound: false,
  });
  jest.mocked(deleteRanking).mockResolvedValue({
    ok: false,
    errors: { form: 'No tienes un ranking de este álbum.' },
    needsLogin: false,
    notFound: true,
  });
  await renderRankings();
  await fireEvent.press(await screen.findByRole('button', { name: 'Editar' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Guardar ranking' }));
  expect(await screen.findByText('Solo puedes elegir canciones de este álbum.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Eliminar mi ranking' }));
  await fireEvent.press(screen.getByRole('button', { name: 'No' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Eliminar mi ranking' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Sí, eliminar' }));
  expect(await screen.findByText('No tienes un ranking de este álbum.')).toBeTruthy();
});

test('test_PA_44_06_othersRankings_areListed_withTheirAuthor', async () => {
  jest
    .mocked(getAlbumRankings)
    .mockResolvedValue(data({ items: [ranking({ id: '9', username: 'bea', name: 'Bea' })] }));
  await renderRankings();
  expect(await screen.findByText('@bea')).toBeTruthy();
  expect(screen.getByText('@bea').props.accessibilityHint).toBe('/usuario/bea');
  expect(screen.getByText('RANKINGS PERSONALES · 1')).toBeTruthy();
  expect(screen.getByText('Tema 3')).toBeTruthy();
});

test('test_withoutSession_invitesToLogIn', async () => {
  clearSession();
  jest.mocked(getAlbumRankings).mockResolvedValue(data());
  await renderRankings();
  expect(await screen.findByText('INICIA SESIÓN PARA CREAR TU RANKING →')).toBeTruthy();
  expect(screen.getByText(/Nadie ha compartido/)).toBeTruthy();
  expect(getAlbumRankings).toHaveBeenCalledWith('5', undefined);
});

test('test_RN_25_shortAlbum_cannotHaveRankings', async () => {
  jest.mocked(getAlbumRankings).mockResolvedValue(data({ canCreate: false }));
  await renderRankings(SONGS.slice(0, 2));
  expect(await screen.findByText(/menos de 3 canciones/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Crear mi ranking' })).toBeNull();
});

test('test_loadError_andExpiredSession', async () => {
  jest.mocked(getAlbumRankings).mockResolvedValue({
    ok: false,
    errors: { form: 'Sin conexión.' },
    needsLogin: false,
    notFound: false,
  });
  const { unmount } = await renderRankings();
  expect(await screen.findByText('Sin conexión.')).toBeTruthy();
  await unmount();

  jest.mocked(getAlbumRankings).mockResolvedValue({
    ok: false,
    errors: { form: 'Sesión caducada' },
    needsLogin: true,
    notFound: false,
  });
  await renderRankings();
  await waitFor(() =>
    expect(mockRouter.replace).toHaveBeenCalledWith({
      pathname: '/acceso',
      params: { aviso: 'caducada' },
    }),
  );
  expect(getSession()).toBeNull();
});

test('test_profileRankings_showAlbumAndOrder_privacyOnlyOnYourOwn', async () => {
  const item = {
    id: '1',
    privacy: 'friends' as const,
    createdAt: new Date().toISOString(),
    albumId: '5',
    albumTitle: 'Soft Static',
    coverUrl: null,
    songs: [
      { id: '3', title: 'Tema 3' },
      { id: '1', title: 'Tema 1' },
      { id: '2', title: 'Tema 2' },
    ],
  };
  const { unmount } = await render(<ProfileRankings rankings={[item]} own />);
  expect(screen.getByText('Soft Static').props.accessibilityHint).toBe('/album/5');
  expect(screen.getByText('TOP 3 · SOLO AMIGOS')).toBeTruthy();
  expect(screen.getByText('03')).toBeTruthy();
  await unmount();

  const other = await render(<ProfileRankings rankings={[item]} own={false} />);
  expect(screen.getByText('TOP 3')).toBeTruthy();
  await other.unmount();
  const empty = await render(<ProfileRankings rankings={[]} own />);
  expect(empty.toJSON()).toBeNull();
});
