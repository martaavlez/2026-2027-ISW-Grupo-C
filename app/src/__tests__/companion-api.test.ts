// HU-60 · Llamada a la API para cambiar de compañero.
import { companionFrom } from '../components/worms';
import { updateCompanion } from '../services/companion-api';

test('test_updateCompanion_sendsTheChoiceWithToken', async () => {
  const fetchFn = jest
    .fn()
    .mockResolvedValue({ ok: true, status: 200, json: async () => ({ companion: 'disco' }) });

  await expect(updateCompanion('tok', 'disco', fetchFn)).resolves.toEqual({
    ok: true,
    data: { companion: 'disco' },
  });
  expect(fetchFn.mock.calls[0][0]).toMatch(/\/me\/companion$/);
  expect(fetchFn.mock.calls[0][1]).toEqual({
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok' },
    body: JSON.stringify({ companion: 'disco' }),
  });
});

test('test_updateCompanion_errors', async () => {
  const invalid = jest.fn().mockResolvedValue({
    ok: false,
    status: 400,
    json: async () => ({ errors: { companion: 'Elige uno de los compañeros de la lista.' } }),
  });
  await expect(updateCompanion('tok', 'hola', invalid)).resolves.toEqual({
    ok: false,
    error: 'Elige uno de los compañeros de la lista.',
    needsLogin: false,
  });
  const expired = jest
    .fn()
    .mockResolvedValue({ ok: false, status: 401, json: async () => ({ error: 'Inicia sesión.' }) });
  await expect(updateCompanion('tok', 'hola', expired)).resolves.toEqual({
    ok: false,
    error: 'Inicia sesión.',
    needsLogin: true,
  });
  const empty = jest.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) });
  await expect(updateCompanion('tok', 'hola', empty)).resolves.toMatchObject({
    error: 'No se ha podido guardar. Inténtalo de nuevo en un momento.',
  });
  const offline = jest.fn().mockRejectedValue(new Error('offline'));
  await expect(updateCompanion('tok', 'hola', offline)).resolves.toMatchObject({
    error: 'No se ha podido conectar con Hertz. Inténtalo de nuevo en un momento.',
  });
});

test('test_companionFrom_unknownValues_fallBackToTheUsualOne', () => {
  expect(companionFrom('patinando')).toBe('patinando');
  expect(companionFrom('none')).toBe('none');
  expect(companionFrom(undefined)).toBe('cascos');
  expect(companionFrom('<script>')).toBe('cascos');
});
