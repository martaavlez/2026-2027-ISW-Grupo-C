// HU-15 y HU-44 · Llamadas a la API de rankings.
import {
  deleteRanking,
  getAlbumRankings,
  getWeeklyRanking,
  saveRanking,
} from '../services/rankings-api';

const response = (status: number, body: unknown) =>
  ({ ok: status < 300, status, json: async () => body }) as Response;

test('test_calls_useTheRightPaths_andBodies', async () => {
  const fetchFn = jest.fn().mockResolvedValue(response(200, {}));
  await getWeeklyRanking(fetchFn);
  await getAlbumRankings('4', undefined, fetchFn);
  await getAlbumRankings('4', 'tok', fetchFn);
  await saveRanking('tok', '4', { songIds: ['3', '1', '2'], privacy: 'friends' }, fetchFn);
  await deleteRanking('tok', '4/x', fetchFn);
  expect(
    fetchFn.mock.calls.map(([url, init]) => [
      init.method,
      url.replace('http://localhost:3000', ''),
      init.headers.Authorization ?? null,
    ]),
  ).toEqual([
    ['GET', '/rankings/weekly', null],
    ['GET', '/albums/4/rankings', null],
    ['GET', '/albums/4/rankings', 'Bearer tok'],
    ['PUT', '/albums/4/ranking', 'Bearer tok'],
    ['DELETE', '/albums/4%2Fx/ranking', 'Bearer tok'],
  ]);
  expect(JSON.parse(fetchFn.mock.calls[3][1].body)).toEqual({
    songIds: ['3', '1', '2'],
    privacy: 'friends',
  });
});

test('test_errors_areExplained', async () => {
  const fail = (status: number, body: unknown) =>
    jest.fn().mockResolvedValue(response(status, body));
  expect(
    await saveRanking('tok', '4', { songIds: [] }, fail(400, { errors: { songIds: 'Pocas' } })),
  ).toEqual({ ok: false, errors: { songIds: 'Pocas' }, needsLogin: false, notFound: false });
  expect(await deleteRanking('tok', '4', fail(401, { error: 'Sesión' }))).toMatchObject({
    errors: { form: 'Sesión' },
    needsLogin: true,
  });
  expect(await getAlbumRankings('4', undefined, fail(404, {}))).toMatchObject({ notFound: true });
  const offline = jest.fn().mockRejectedValue(new Error('offline'));
  expect(await getWeeklyRanking(offline)).toMatchObject({
    ok: false,
    errors: { form: expect.stringMatching(/conectar/) },
  });
});
