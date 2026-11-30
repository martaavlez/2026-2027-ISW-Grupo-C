// HU-36 · Llamada a la API para denunciar una reseña.
import { reportReview } from '../services/reports-api';

const response = (status: number, body: unknown) =>
  ({ ok: status < 300, status, json: async () => body }) as Response;

test('test_reportReview_postsReasonAndComment_withToken', async () => {
  const fetchFn = jest.fn().mockResolvedValue(response(201, { status: 'pending' }));
  await expect(reportReview('tok', '5', { reason: 'spam', comment: '' }, fetchFn)).resolves.toEqual(
    { ok: true },
  );
  const [url, init] = fetchFn.mock.calls[0];
  expect(url).toBe('http://localhost:3000/reviews/5/report');
  expect(init.method).toBe('POST');
  expect(init.headers).toEqual({ 'Content-Type': 'application/json', Authorization: 'Bearer tok' });
  expect(JSON.parse(init.body)).toEqual({ reason: 'spam', comment: '' });
  await reportReview('tok', '../x', { reason: 'spam', comment: '' }, fetchFn);
  expect(fetchFn.mock.calls[1][0]).toBe('http://localhost:3000/reviews/..%2Fx/report');
});

test('test_reportReview_errors', async () => {
  const already = jest.fn().mockResolvedValue(
    response(409, {
      error: 'x',
      errors: { form: 'Ya has denunciado esta reseña. Está en revisión.' },
    }),
  );
  await expect(
    reportReview('tok', '5', { reason: 'spam', comment: '' }, already),
  ).resolves.toMatchObject({
    ok: false,
    alreadyReported: true,
  });
  const expired = jest.fn().mockResolvedValue(response(401, { error: 'Inicia sesión' }));
  await expect(
    reportReview('tok', '5', { reason: 'spam', comment: '' }, expired),
  ).resolves.toMatchObject({
    needsLogin: true,
  });
  const offline = jest.fn().mockRejectedValue(new Error('offline'));
  await expect(
    reportReview('tok', '5', { reason: 'spam', comment: '' }, offline),
  ).resolves.toMatchObject({
    ok: false,
    errors: { form: expect.stringContaining('No se ha podido conectar') },
  });
});
