// HU-19 · Llamada para eliminar la cuenta.
import { deleteMyAccount } from '../services/account-api';

const response = (status: number, body: unknown) =>
  ({ ok: status < 300, status, json: async () => body }) as Response;

test('test_deleteMyAccount_sendsThePasswordWithTheToken_andExplainsErrors', async () => {
  const fetchFn = jest.fn().mockResolvedValue(response(200, { deleted: true }));
  expect(await deleteMyAccount('tok', 'clave', fetchFn)).toEqual({ ok: true });
  const [url, init] = fetchFn.mock.calls[0];
  expect(url).toMatch(/\/me$/);
  expect(init).toMatchObject({ method: 'DELETE', body: JSON.stringify({ password: 'clave' }) });
  expect(init.headers.Authorization).toBe('Bearer tok');

  expect(
    await deleteMyAccount('tok', 'x', jest.fn().mockResolvedValue(response(401, { error: 'S' }))),
  ).toEqual({ ok: false, errors: { form: 'S' }, needsLogin: true });
  expect(
    await deleteMyAccount(
      'tok',
      'x',
      jest.fn().mockResolvedValue(response(400, { errors: { password: 'Mal' } })),
    ),
  ).toEqual({ ok: false, errors: { password: 'Mal' }, needsLogin: false });
  expect(await deleteMyAccount('tok', 'x', jest.fn().mockRejectedValue(new Error()))).toMatchObject(
    { ok: false, needsLogin: false },
  );
});
