// Publicada detrás de un servidor intermedio, los límites cuentan por la IP de cada usuario.
const request = require('supertest');

function appWithTrustProxy(value) {
  const previous = process.env.TRUST_PROXY;
  process.env.TRUST_PROXY = value;
  let createApp;
  jest.isolateModules(() => {
    ({ createApp } = require('../src/app'));
  });
  process.env.TRUST_PROXY = previous;
  return createApp({
    db: { pool: {} },
    services: {
      reportService: { reportReview: jest.fn().mockResolvedValue({ status: 'pending' }) },
      resolveViewer: jest.fn().mockResolvedValue('7'),
    },
    readRateLimit: { windowMs: 60_000, limit: 100 },
    reportLimit: { windowMs: 60_000, limit: 1 },
  });
}

const report = (app, ip) =>
  request(app).post('/reviews/1/report').set('X-Forwarded-For', ip).send({ reason: 'spam' });

test('test_behindAProxy_eachUserHasTheirOwnLimit', async () => {
  const app = appWithTrustProxy('1');
  expect((await report(app, '203.0.113.1')).status).toBe(201);
  expect((await report(app, '203.0.113.1')).status).toBe(429);
  expect((await report(app, '203.0.113.2')).status).toBe(201);
});
