// HU-27 · Llamadas a la API para seguir tableros.
import { followBoard, getFollowedBoards, unfollowBoard } from '../services/board-follows-api';

const ok = (body: unknown) =>
  jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => body });

test('test_followAndUnfollow_sendTokenAndEncodeTheId', async () => {
  const fetchFn = ok({ following: true, followersCount: 2 });

  await expect(followBoard('5/x', 'tok', fetchFn)).resolves.toEqual({
    ok: true,
    data: { following: true, followersCount: 2 },
  });
  await unfollowBoard('5', 'tok', fetchFn);

  expect(fetchFn.mock.calls[0][0]).toMatch(/\/boards\/5%2Fx\/follow$/);
  expect(fetchFn.mock.calls[0][1]).toEqual({
    method: 'PUT',
    headers: { Authorization: 'Bearer tok' },
  });
  expect(fetchFn.mock.calls[1][1].method).toBe('DELETE');
});

test('test_getFollowedBoards_asksForTheRightPart', async () => {
  const fetchFn = ok({ total: 0, items: [], offset: 24, pageSize: 24 });
  await getFollowedBoards('tok', 24, fetchFn);
  expect(fetchFn.mock.calls[0][0]).toMatch(/\/me\/followed-boards\?offset=24$/);
});

test('test_errors_showTheApiReason_expiredSession_andNoConnection', async () => {
  const refused = jest.fn().mockResolvedValue({
    ok: false,
    status: 409,
    json: async () => ({ errors: { form: 'Solo se pueden seguir los tableros públicos.' } }),
  });
  await expect(followBoard('5', 'tok', refused)).resolves.toEqual({
    ok: false,
    error: 'Solo se pueden seguir los tableros públicos.',
    needsLogin: false,
  });

  const expired = jest.fn().mockResolvedValue({
    ok: false,
    status: 401,
    json: async () => ({ error: 'Inicia sesión para seguir tableros.' }),
  });
  await expect(followBoard('5', 'tok', expired)).resolves.toMatchObject({ needsLogin: true });

  const empty = jest.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) });
  await expect(getFollowedBoards('tok', 0, empty)).resolves.toMatchObject({
    error: 'No se ha podido cargar. Inténtalo de nuevo en un momento.',
  });

  const offline = jest.fn().mockRejectedValue(new Error('offline'));
  await expect(unfollowBoard('5', 'tok', offline)).resolves.toEqual({
    ok: false,
    error: 'No se ha podido conectar con Hertz. Inténtalo de nuevo en un momento.',
    needsLogin: false,
  });
});
