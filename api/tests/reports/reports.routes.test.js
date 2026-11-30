const request = require('supertest');

const { createApp } = require('../../src/app');

function appWith(reportService, limit = 100) {
  return createApp({
    db: { pool: {} },
    services: { reportService, resolveViewer: jest.fn().mockResolvedValue('7') },
    readRateLimit: { windowMs: 60_000, limit: 100 },
    reportLimit: { windowMs: 60_000, limit },
  });
}

const service = () => ({ reportReview: jest.fn().mockResolvedValue({ status: 'pending' }) });

test('test_route_passesViewerFromToken', async () => {
  const reports = service();
  const response = await request(appWith(reports))
    .post('/reviews/5/report')
    .set('Authorization', 'Bearer t')
    .send({ reason: 'spam' });
  expect(response.status).toBe(201);
  expect(response.body).toEqual({ status: 'pending' });
  expect(reports.reportReview).toHaveBeenCalledWith('7', '5', { reason: 'spam' });
});

test('test_RNF_12_tooManyReports_areLimited', async () => {
  const app = appWith(service(), 2);
  await request(app).post('/reviews/1/report').send({ reason: 'spam' });
  await request(app).post('/reviews/2/report').send({ reason: 'spam' });
  const blocked = await request(app).post('/reviews/3/report').send({ reason: 'spam' });
  expect(blocked.status).toBe(429);
  expect(blocked.body).toEqual({
    error: 'Has enviado muchas denuncias seguidas. Espera unos minutos.',
  });
});
