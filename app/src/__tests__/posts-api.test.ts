// HU-33, HU-38 y HU-39 · Llamadas a la API de publicaciones.
import {
  createPost,
  deletePost,
  getPostReports,
  getPosts,
  reportPost,
  resolvePostReport,
} from '../services/posts-api';

const response = (status: number, body: unknown) =>
  ({ ok: status < 300, status, json: async () => body }) as Response;

test('test_calls_useTheRightPaths_andBodies', async () => {
  const fetchFn = jest.fn().mockResolvedValue(response(200, {}));
  await getPosts('9', undefined, 20, fetchFn);
  await createPost('tok', '9', { body: 'Hola', item: { kind: 'album', id: '4' } }, fetchFn);
  await createPost('tok', '9', { body: 'Solo texto' }, fetchFn);
  await deletePost('tok', '9', '3', fetchFn);
  await reportPost('tok', '9', '3', { reason: 'spam', comment: '' }, fetchFn);
  await getPostReports('tok', '9', fetchFn);
  await resolvePostReport('tok', '9', '4', true, fetchFn);
  await resolvePostReport('tok', '9', '5/x', false, fetchFn);
  expect(
    fetchFn.mock.calls.map(([url, init]) => [
      init.method,
      url.replace('http://localhost:3000', ''),
    ]),
  ).toEqual([
    ['GET', '/communities/9/posts?offset=20'],
    ['POST', '/communities/9/posts'],
    ['POST', '/communities/9/posts'],
    ['DELETE', '/communities/9/posts/3'],
    ['POST', '/communities/9/posts/3/report'],
    ['GET', '/communities/9/reports'],
    ['POST', '/communities/9/reports/4/accept'],
    ['POST', '/communities/9/reports/5%2Fx/reject'],
  ]);
  expect(JSON.parse(fetchFn.mock.calls[1][1].body)).toEqual({
    body: 'Hola',
    kind: 'album',
    itemId: '4',
  });
  expect(JSON.parse(fetchFn.mock.calls[2][1].body)).toEqual({ body: 'Solo texto' });
  expect(fetchFn.mock.calls[0][1].headers).toEqual({});
  expect(fetchFn.mock.calls[3][1].headers).toEqual({ Authorization: 'Bearer tok' });
});

test('test_errors', async () => {
  await expect(
    getPosts(
      '9',
      'tok',
      0,
      jest.fn().mockResolvedValue(response(401, { error: 'Inicia sesión.' })),
    ),
  ).resolves.toEqual({
    ok: false,
    errors: { form: 'Inicia sesión.' },
    needsLogin: true,
    notFound: false,
  });
  await expect(
    deletePost('tok', '9', '3', jest.fn().mockResolvedValue(response(404, {}))),
  ).resolves.toMatchObject({ notFound: true });
  await expect(
    getPostReports('tok', '9', jest.fn().mockRejectedValue(new Error('offline'))),
  ).resolves.toMatchObject({
    errors: { form: 'No se ha podido conectar con Hertz. Inténtalo de nuevo en un momento.' },
  });
});
