// Llamadas del panel del administrador.
import {
  getAdminReports,
  getAdminSummary,
  getAdminUsers,
  getExclusions,
  getImports,
  getItemImpact,
  liftSuspension,
  removeCatalogItem,
  resolveAdminReport,
  suspendUser,
  updateCatalogItem,
} from '../services/admin-api';

const response = (status: number, body: unknown) =>
  ({ ok: status < 300, status, json: async () => body }) as Response;

test('test_calls_useTheRightPaths_methods_andToken', async () => {
  const fetchFn = jest.fn().mockResolvedValue(response(200, {}));
  await getAdminSummary('t', fetchFn);
  await getAdminReports('t', 'resolved', fetchFn);
  await resolveAdminReport('t', '5', 'accept', fetchFn);
  await getAdminUsers('t', 'ana lu', true, fetchFn);
  await getAdminUsers('t', '', false, fetchFn);
  await suspendUser('t', 'ana', 'Spam', fetchFn);
  await liftSuspension('t', 'ana', fetchFn);
  await getItemImpact('t', 'album', '2', fetchFn);
  await updateCatalogItem('t', 'song', '3', { title: 'X' }, fetchFn);
  await removeCatalogItem('t', 'artist', '4', fetchFn);
  await getExclusions('t', fetchFn);
  await getImports('t', fetchFn);
  const calls = fetchFn.mock.calls.map(([url, init]) => [
    init.method,
    url.replace(/^https?:\/\/[^/]+/, ''),
    init.headers.Authorization,
  ]);
  expect(calls).toEqual([
    ['GET', '/admin/summary', 'Bearer t'],
    ['GET', '/admin/reports?state=resolved', 'Bearer t'],
    ['POST', '/admin/reports/5/accept', 'Bearer t'],
    ['GET', '/admin/users?q=ana%20lu&suspended=true', 'Bearer t'],
    ['GET', '/admin/users?q=', 'Bearer t'],
    ['POST', '/admin/users/ana/suspend', 'Bearer t'],
    ['DELETE', '/admin/users/ana/suspend', 'Bearer t'],
    ['GET', '/admin/catalog/album/2/impact', 'Bearer t'],
    ['PATCH', '/admin/catalog/song/3', 'Bearer t'],
    ['DELETE', '/admin/catalog/artist/4', 'Bearer t'],
    ['GET', '/admin/exclusions', 'Bearer t'],
    ['GET', '/admin/imports', 'Bearer t'],
  ]);
  expect(JSON.parse(fetchFn.mock.calls[5][1].body)).toEqual({ reason: 'Spam' });
});

test('test_errors_areExplained', async () => {
  const fail = (status: number, body: unknown) =>
    jest.fn().mockResolvedValue(response(status, body));
  expect(await getAdminSummary('t', fail(403, { error: 'Solo admin' }))).toEqual({
    ok: false,
    errors: { form: 'Solo admin' },
    needsLogin: false,
    forbidden: true,
    notFound: false,
  });
  expect(
    await suspendUser('t', 'a', '', fail(400, { errors: { reason: 'Motivo' } })),
  ).toMatchObject({
    errors: { reason: 'Motivo' },
  });
  expect(await getImports('t', fail(401, {}))).toMatchObject({ needsLogin: true });
  expect(await getImports('t', jest.fn().mockRejectedValue(new Error()))).toMatchObject({
    ok: false,
    errors: { form: expect.stringMatching(/conectar/) },
  });
});
