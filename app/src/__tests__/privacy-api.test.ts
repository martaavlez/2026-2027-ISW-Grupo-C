// HU-43 · Llamadas a la API de la privacidad de la cuenta.
import { getMyPrivacy, updateMyPrivacy } from '../services/privacy-api';

const response = (status: number, body: unknown) =>
  ({ ok: status < 300, status, json: async () => body }) as Response;

test('test_privacyCalls_useTheToken_andSendOnlyTheChanges', async () => {
  const data = { defaultContentPrivacy: 'friends', favoritesVisibility: 'public' };
  const fetchFn = jest.fn().mockResolvedValue(response(200, data));
  await expect(getMyPrivacy('tok', fetchFn)).resolves.toEqual({ ok: true, data });
  await updateMyPrivacy('tok', { defaultContentPrivacy: 'friends' }, fetchFn);
  expect(fetchFn.mock.calls[0]).toEqual([
    'http://localhost:3000/me/privacy',
    { method: 'GET', headers: { Authorization: 'Bearer tok' } },
  ]);
  const [, patch] = fetchFn.mock.calls[1];
  expect(patch.method).toBe('PATCH');
  expect(patch.headers).toEqual({
    'Content-Type': 'application/json',
    Authorization: 'Bearer tok',
  });
  expect(JSON.parse(patch.body)).toEqual({ defaultContentPrivacy: 'friends' });
});

test('test_privacyCalls_errors', async () => {
  const invalid = jest.fn().mockResolvedValue(
    response(400, {
      error: 'x',
      errors: { favoritesVisibility: 'Elige público, solo amigos o privado.' },
    }),
  );
  await expect(updateMyPrivacy('tok', { favoritesVisibility: 'public' }, invalid)).resolves.toEqual(
    {
      ok: false,
      error: 'Elige público, solo amigos o privado.',
      needsLogin: false,
    },
  );
  const expired = jest.fn().mockResolvedValue(response(401, { error: 'Inicia sesión' }));
  await expect(getMyPrivacy('tok', expired)).resolves.toMatchObject({ needsLogin: true });
  const offline = jest.fn().mockRejectedValue(new Error('offline'));
  await expect(getMyPrivacy('tok', offline)).resolves.toMatchObject({
    ok: false,
    needsLogin: false,
  });
});
