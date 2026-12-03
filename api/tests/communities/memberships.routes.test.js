const request = require('supertest');

const { createApp } = require('../../src/app');

test('test_membershipRoutes_passViewerFromToken_andAreLimited', async () => {
  const membershipService = {
    join: jest.fn().mockResolvedValue({ role: 'member' }),
    requestAccess: jest.fn().mockResolvedValue({ entry: 'pending' }),
    listRequests: jest.fn().mockResolvedValue({ items: [] }),
    answer: jest.fn().mockResolvedValue({ status: 'accepted' }),
    leave: jest.fn().mockResolvedValue({ left: true }),
  };
  const app = createApp({
    db: { pool: {} },
    services: { membershipService, resolveViewer: jest.fn().mockResolvedValue('7') },
    readRateLimit: { windowMs: 60_000, limit: 100 },
    communityChangesLimit: { windowMs: 60_000, limit: 5 },
  });
  const auth = (call) => call.set('Authorization', 'Bearer t');

  expect((await auth(request(app).post('/communities/9/join').send({ userId: '1' }))).body).toEqual(
    { role: 'member' },
  );
  expect((await auth(request(app).post('/communities/9/requests'))).status).toBe(201);
  await auth(request(app).get('/communities/9/requests'));
  await auth(request(app).post('/communities/9/requests/3/accept'));
  await auth(request(app).post('/communities/9/requests/4/reject'));
  await auth(request(app).post('/communities/9/leave'));

  expect(membershipService.join).toHaveBeenCalledWith('7', '9');
  expect(membershipService.requestAccess).toHaveBeenCalledWith('7', '9');
  expect(membershipService.listRequests).toHaveBeenCalledWith('7', '9');
  expect(membershipService.answer).toHaveBeenCalledWith('7', '9', '3', true);
  expect(membershipService.answer).toHaveBeenCalledWith('7', '9', '4', false);
  expect(membershipService.leave).toHaveBeenCalledWith('7', '9');
  expect((await auth(request(app).post('/communities/9/join'))).status).toBe(429);
});
