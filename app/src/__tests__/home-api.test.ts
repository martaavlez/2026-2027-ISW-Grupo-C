// HU-12 y HU-28 · Llamadas a la API de la página principal.
import { activityHref, itemHref } from '../features/home/format';
import { getActivity, getRecommendations } from '../services/home-api';

test('test_getRecommendationsAndActivity_sendTheToken', async () => {
  const fetchFn = jest
    .fn()
    .mockResolvedValue({ ok: true, status: 200, json: async () => ({ mode: 'ranking' }) });

  await expect(getRecommendations('tok', fetchFn)).resolves.toEqual({
    ok: true,
    data: { mode: 'ranking' },
  });
  await getActivity('tok', 20, fetchFn);

  expect(fetchFn.mock.calls[0][0]).toMatch(/\/me\/recommendations$/);
  expect(fetchFn.mock.calls[0][1]).toEqual({ headers: { Authorization: 'Bearer tok' } });
  expect(fetchFn.mock.calls[1][0]).toMatch(/\/me\/activity\?offset=20$/);
});

test('test_errors_expiredSessionAndNoConnection', async () => {
  const expired = jest
    .fn()
    .mockResolvedValue({ ok: false, status: 401, json: async () => ({ error: 'Inicia sesión.' }) });
  await expect(getActivity('tok', 0, expired)).resolves.toEqual({
    ok: false,
    error: 'Inicia sesión.',
    needsLogin: true,
  });
  const empty = jest.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) });
  await expect(getRecommendations('tok', empty)).resolves.toMatchObject({
    error: 'No se ha podido cargar. Inténtalo de nuevo en un momento.',
  });
  const offline = jest.fn().mockRejectedValue(new Error('offline'));
  await expect(getRecommendations('tok', offline)).resolves.toMatchObject({
    error: 'No se ha podido conectar con Hertz. Inténtalo de nuevo en un momento.',
  });
});

test('test_links_goToTheItemOrTheBoard', () => {
  expect(itemHref({ kind: 'artist', id: '4' })).toBe('/artista/4');
  const base = {
    id: '1',
    createdAt: '',
    user: { username: 'a', name: 'A', photoUrl: null },
    rating: null,
  };
  expect(
    activityHref({ ...base, type: 'board_created', item: null, board: { id: '7', name: 'X' } }),
  ).toBe('/tablero/7');
  expect(activityHref({ ...base, type: 'favorite', item: null, board: null })).toBeUndefined();
});
