// Página principal: HU-12 · Recomendaciones, HU-15 · Ranking semanal y HU-28 · Actividad.
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import HomeScreen from '../app/inicio';
import { activityText } from '../features/home/format';
import {
  getActivity,
  getRecommendations,
  type ActivityEntry,
  type HomeItem,
} from '../services/home-api';
import { getWeeklyRanking } from '../services/rankings-api';
import { clearSession, saveSession } from '../services/session';

const mockRouter = { push: jest.fn(), replace: jest.fn() };

jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => {
    const { Text: MockText } = jest.requireActual('react-native');
    return <MockText accessibilityHint={href}>{children}</MockText>;
  },
  Redirect: ({ href }: { href: string }) => {
    const { Text: MockText } = jest.requireActual('react-native');
    return <MockText>Redirige a {href}</MockText>;
  },
}));
jest.mock('../services/home-api', () => ({
  getRecommendations: jest.fn(),
  getActivity: jest.fn(),
}));
jest.mock('../services/rankings-api', () => ({ getWeeklyRanking: jest.fn() }));
jest.mock('react-native-svg', () => ({ SvgXml: () => null }));

const session = {
  token: 'tok',
  user: { id: 1, name: 'Lucía', username: 'lucia', email: 'l@c.es', role: 'user' },
};

const item = (overrides: Partial<HomeItem>): HomeItem => ({
  kind: 'album',
  id: '1',
  title: 'Velvet Hours',
  coverUrl: null,
  albumType: 'album',
  averageRating: 4.8,
  ratingCount: 1204,
  artists: [{ id: '9', name: 'Odd Harbor' }],
  ...overrides,
});

const entry = (overrides: Partial<ActivityEntry>): ActivityEntry => ({
  id: '1',
  type: 'review',
  createdAt: new Date().toISOString(),
  user: { username: 'marcos', name: 'Marcos', photoUrl: null },
  item: { kind: 'album', id: '3', title: 'Neon Tides' },
  board: null,
  rating: 5,
  ...overrides,
});

const emptyActivity = { ok: true as const, data: { total: 0, items: [], offset: 0, pageSize: 20 } };

beforeEach(() => {
  jest.clearAllMocks();
  clearSession();
  saveSession(session);
  jest.mocked(getWeeklyRanking).mockResolvedValue({ ok: true, data: { albums: [], songs: [] } });
});

describe('HU-12 · Ver recomendaciones personalizadas', () => {
  test('test_PA_12_01_showsRecommendationsAndTheTaste', async () => {
    jest.mocked(getRecommendations).mockResolvedValue({
      ok: true,
      data: {
        mode: 'recommendations',
        taste: [
          { genre: 'Pop', percent: 60 },
          { genre: 'Rock', percent: 40 },
        ],
        items: [
          item({}),
          item({
            kind: 'song',
            id: '2',
            title: 'Slow Bloom',
            artists: [{ id: '8', name: 'Luma Vale' }],
          }),
        ],
      },
    });
    jest.mocked(getActivity).mockResolvedValue(emptyActivity);

    await render(<HomeScreen />);

    expect(
      await screen.findByText('PARA TI · SEGÚN TUS GUSTOS: 60 % POP · 40 % ROCK'),
    ).toBeTruthy();
    expect(screen.getByText('Velvet Hours').props.accessibilityHint).toBe('/album/1');
    expect(screen.getByText('ÁLBUM · ODD HARBOR')).toBeTruthy();
    expect(screen.getByText('Slow Bloom').props.accessibilityHint).toBe('/cancion/2');
    expect(screen.getByText('CANCIÓN · LUMA VALE')).toBeTruthy();
    // HU-15: el ranking semanal sale también con recomendaciones.
    expect(screen.getByText('RANKING SEMANAL')).toBeTruthy();
    expect(getRecommendations).toHaveBeenCalledWith('tok');
  });

  test('test_PA_12_02_03_withoutData_showsTheWeeklyRanking_withTabs', async () => {
    jest.mocked(getRecommendations).mockResolvedValue({
      ok: true,
      data: {
        mode: 'ranking',
        reason: 'noTaste',
        ranking: { albums: [], songs: [] },
      },
    });
    jest.mocked(getWeeklyRanking).mockResolvedValue({
      ok: true,
      data: {
        albums: [item({ title: 'Neon Tides', averageRating: 4.9, ratingCount: 212 })],
        songs: [],
      },
    });
    jest.mocked(getActivity).mockResolvedValue(emptyActivity);

    await render(<HomeScreen />);

    expect(await screen.findByText('RANKING SEMANAL')).toBeTruthy();
    expect(screen.getByText(/Valora con 4 o 5 estrellas/)).toBeTruthy();
    expect(screen.getByText('01')).toBeTruthy();
    expect(screen.getByText('Neon Tides')).toBeTruthy();
    expect(screen.getByText('★ 4,9 · 212')).toBeTruthy();
    expect(screen.queryByText(/PARA TI/)).toBeNull();

    await fireEvent.press(screen.getByRole('tab', { name: 'CANCIONES' }));
    expect(screen.getByText(/todavía no hay suficientes valoraciones/)).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'CANCIONES' }).props.accessibilityState.selected).toBe(
      true,
    );
  });

  test('test_nothingNewToRecommend_saysSoAboveTheRanking', async () => {
    jest.mocked(getRecommendations).mockResolvedValue({
      ok: true,
      data: { mode: 'ranking', reason: 'nothingNew', ranking: { albums: [], songs: [] } },
    });
    jest.mocked(getActivity).mockResolvedValue(emptyActivity);

    await render(<HomeScreen />);

    expect(await screen.findByText(/Ya has valorado o guardado todo/)).toBeTruthy();
    expect(screen.queryByText(/Valora con 4 o 5 estrellas/)).toBeNull();
  });

  test('test_errors_areShown_andExpiredSessionGoesToLogin', async () => {
    jest
      .mocked(getRecommendations)
      .mockResolvedValue({ ok: false, error: 'Sin conexión.', needsLogin: false });
    jest
      .mocked(getActivity)
      .mockResolvedValue({ ok: false, error: 'No se ha podido cargar.', needsLogin: false });

    const { unmount } = await render(<HomeScreen />);

    expect(await screen.findByText('Sin conexión.')).toBeTruthy();
    expect(screen.getByText('No se ha podido cargar.')).toBeTruthy();
    await unmount();

    jest.mocked(getActivity).mockResolvedValue({ ok: false, error: 'x', needsLogin: true });
    await render(<HomeScreen />);
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalled());
    expect(mockRouter.replace).toHaveBeenCalledWith({
      pathname: '/acceso',
      params: { aviso: 'caducada' },
    });
  });
});

describe('HU-15 · Consultar el ranking semanal', () => {
  test('test_PA_15_01_tenAlbumsAndTenSongs_inOrder', async () => {
    jest.mocked(getRecommendations).mockResolvedValue({
      ok: true,
      data: { mode: 'recommendations', taste: [{ genre: 'Pop', percent: 100 }], items: [] },
    });
    const many = (kind: 'album' | 'song') =>
      Array.from({ length: 10 }, (_, index) =>
        item({ kind, id: `${kind}${index}`, title: `${kind} ${index + 1}` }),
      );
    jest
      .mocked(getWeeklyRanking)
      .mockResolvedValue({ ok: true, data: { albums: many('album'), songs: many('song') } });
    jest.mocked(getActivity).mockResolvedValue(emptyActivity);

    await render(<HomeScreen />);

    expect(await screen.findByText('album 1')).toBeTruthy();
    expect(screen.getByText('10')).toBeTruthy();
    expect(screen.getByText('album 10')).toBeTruthy();
    await fireEvent.press(screen.getByRole('tab', { name: 'CANCIONES' }));
    expect(screen.getByText('song 1').props.accessibilityHint).toBe('/cancion/song0');
    expect(screen.getByText('song 10')).toBeTruthy();
  });

  test('test_weeklyRankingError_isShown', async () => {
    jest.mocked(getRecommendations).mockResolvedValue({
      ok: true,
      data: { mode: 'ranking', reason: 'noTaste', ranking: { albums: [], songs: [] } },
    });
    jest.mocked(getWeeklyRanking).mockResolvedValue({
      ok: false,
      errors: { form: 'Ranking caído.' },
      needsLogin: false,
      notFound: false,
    });
    jest.mocked(getActivity).mockResolvedValue(emptyActivity);

    await render(<HomeScreen />);

    expect(await screen.findByText('Ranking caído.')).toBeTruthy();
  });
});

describe('HU-28 · Actividad de mis seguidos y amigos', () => {
  test('test_PA_28_01_showsTheActivityWithLinks', async () => {
    jest.mocked(getRecommendations).mockReturnValue(new Promise(() => {}));
    jest.mocked(getActivity).mockResolvedValue({
      ok: true,
      data: {
        total: 2,
        offset: 0,
        pageSize: 20,
        items: [
          entry({}),
          entry({
            id: '2',
            type: 'board_item_added',
            user: { username: 'sofia', name: 'Sofía', photoUrl: null },
            item: { kind: 'song', id: '5', title: 'Soft Static' },
            board: { id: '7', name: 'Domingos lentos' },
            rating: null,
          }),
        ],
      },
    });

    await render(<HomeScreen />);

    expect(await screen.findByText('SIGUIENDO Y AMIGOS')).toBeTruthy();
    expect(screen.getByText('MARCOS').props.accessibilityHint).toBe('/usuario/marcos');
    expect(screen.getByText('reseñó Neon Tides ★★★★★').props.accessibilityHint).toBe('/album/3');
    expect(screen.getByText('añadió Soft Static a «Domingos lentos»').props.accessibilityHint).toBe(
      '/cancion/5',
    );
    expect(getActivity).toHaveBeenCalledWith('tok');
  });

  test('test_withoutActivity_explainsIt', async () => {
    jest.mocked(getRecommendations).mockReturnValue(new Promise(() => {}));
    jest.mocked(getActivity).mockResolvedValue(emptyActivity);

    await render(<HomeScreen />);

    expect(await screen.findByText(/Cuando sigas a alguien o tengas amigos/)).toBeTruthy();
  });

  test('test_activityText_coversEveryType', () => {
    expect(activityText(entry({ type: 'favorite' }))).toBe('marcó como favorito Neon Tides');
    expect(
      activityText(entry({ type: 'board_created', item: null, board: { id: '1', name: 'X' } })),
    ).toBe('creó el tablero «X»');
    expect(activityText(entry({ rating: null }))).toBe('reseñó Neon Tides');
    expect(activityText(entry({ type: 'personal_ranking' }))).toBe('creó su ranking de Neon Tides');
  });
});

describe('Visitante', () => {
  test('test_withoutSession_seesTheWeeklyRanking_andTheWayToSignUp', async () => {
    clearSession();
    jest.mocked(getWeeklyRanking).mockResolvedValue({
      ok: true,
      data: { albums: [item({ title: 'Neon Tides' })], songs: [] },
    });

    await render(<HomeScreen />);

    expect(await screen.findByText('Neon Tides')).toBeTruthy();
    expect(screen.getByText('¡HOLA!')).toBeTruthy();
    expect(screen.getByText(/Estás como visitante/)).toBeTruthy();
    expect(screen.getByText('CREAR CUENTA →').props.accessibilityHint).toBe('/registro');
    expect(screen.getByText('INICIAR SESIÓN →').props.accessibilityHint).toBe('/acceso');
    expect(screen.getByText('CREAR CUENTA')).toBeTruthy();
    expect(getRecommendations).not.toHaveBeenCalled();
    expect(getActivity).not.toHaveBeenCalled();
  });
});
