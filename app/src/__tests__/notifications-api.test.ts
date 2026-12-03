// HU-11 · Llamadas a la API de avisos.
import {
  getNotifications,
  getUnreadNotifications,
  markNotificationsRead,
} from '../services/notifications-api';

const response = (status: number, body: unknown) =>
  ({ ok: status < 300, status, json: async () => body }) as Response;

test('test_calls_useTheRightPaths_withTheToken', async () => {
  const fetchFn = jest.fn().mockResolvedValue(response(200, { unread: 0 }));
  await getNotifications('tok', 20, fetchFn);
  await getUnreadNotifications('tok', fetchFn);
  await expect(markNotificationsRead('tok', fetchFn)).resolves.toEqual({
    ok: true,
    data: { unread: 0 },
  });
  expect(
    fetchFn.mock.calls.map(([url, init]) => [
      init.method,
      url.replace('http://localhost:3000', ''),
    ]),
  ).toEqual([
    ['GET', '/me/notifications?offset=20'],
    ['GET', '/me/notifications/unread'],
    ['POST', '/me/notifications/read'],
  ]);
  expect(fetchFn.mock.calls[0][1].headers).toEqual({ Authorization: 'Bearer tok' });
});

test('test_errors_expiredSessionAndNoConnection', async () => {
  await expect(
    getUnreadNotifications(
      'tok',
      jest.fn().mockResolvedValue(response(401, { error: 'Inicia sesión.' })),
    ),
  ).resolves.toEqual({ ok: false, error: 'Inicia sesión.', needsLogin: true });
  await expect(
    getNotifications('tok', 0, jest.fn().mockResolvedValue(response(500, {}))),
  ).resolves.toMatchObject({ error: 'No se ha podido cargar. Inténtalo de nuevo en un momento.' });
  await expect(
    markNotificationsRead('tok', jest.fn().mockRejectedValue(new Error('offline'))),
  ).resolves.toMatchObject({
    error: 'No se ha podido conectar con Hertz. Inténtalo de nuevo en un momento.',
  });
});
