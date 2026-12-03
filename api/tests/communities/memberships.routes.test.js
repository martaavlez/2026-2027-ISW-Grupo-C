const request = require('supertest');

const { createApp } = require('../../src/app');

test('test_membershipRoutes_passViewerFromToken_andAreLimited', async () => {
  const membershipService = {
    join: jest.fn().mockResolvedValue({ role: 'member' }),
    requestAccess: jest.fn().mockResolvedValue({ entry: 'pending' }),
    listRequests: jest.fn().mockResolvedValue({ items: [] }),
    answer: jest.fn().mockResolvedValue({ status: 'accepted' }),
    leave: jest.fn().mockResolvedValue({ left: true }),
    listMembers: jest.fn().mockResolvedValue({ items: [] }),
    invite: jest.fn().mockResolvedValue({ invited: true }),
    listMyInvitations: jest.fn().mockResolvedValue({ items: [] }),
    answerInvitation: jest.fn().mockResolvedValue({ role: 'member' }),
    setAdmin: jest.fn().mockResolvedValue({ role: 'admin' }),
    expel: jest.fn().mockResolvedValue({ expelled: true }),
  };
  const app = createApp({
    db: { pool: {} },
    services: { membershipService, resolveViewer: jest.fn().mockResolvedValue('7') },
    readRateLimit: { windowMs: 60_000, limit: 100 },
    communityChangesLimit: { windowMs: 60_000, limit: 11 },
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
  await auth(request(app).get('/communities/9/members'));
  expect(
    (await auth(request(app).post('/communities/9/invitations').send({ username: 'bea' }))).status,
  ).toBe(201);
  await auth(request(app).get('/me/community-invitations'));
  await auth(request(app).post('/me/community-invitations/5/accept'));
  await auth(request(app).post('/me/community-invitations/6/reject'));
  await auth(request(app).put('/communities/9/members/bea/admin'));
  await auth(request(app).delete('/communities/9/members/bea/admin'));
  await auth(request(app).post('/communities/9/members/bea/expel').send({ reason: 'Spam' }));

  expect(membershipService.join).toHaveBeenCalledWith('7', '9');
  expect(membershipService.requestAccess).toHaveBeenCalledWith('7', '9');
  expect(membershipService.listRequests).toHaveBeenCalledWith('7', '9');
  expect(membershipService.answer).toHaveBeenCalledWith('7', '9', '3', true);
  expect(membershipService.answer).toHaveBeenCalledWith('7', '9', '4', false);
  expect(membershipService.leave).toHaveBeenCalledWith('7', '9');
  expect(membershipService.listMembers).toHaveBeenCalledWith('7', '9');
  expect(membershipService.invite).toHaveBeenCalledWith('7', '9', { username: 'bea' });
  expect(membershipService.listMyInvitations).toHaveBeenCalledWith('7');
  expect(membershipService.answerInvitation).toHaveBeenCalledWith('7', '5', true);
  expect(membershipService.answerInvitation).toHaveBeenCalledWith('7', '6', false);
  expect(membershipService.setAdmin).toHaveBeenCalledWith('7', '9', 'bea', true);
  expect(membershipService.setAdmin).toHaveBeenCalledWith('7', '9', 'bea', false);
  expect(membershipService.expel).toHaveBeenCalledWith('7', '9', 'bea', { reason: 'Spam' });
  expect((await auth(request(app).post('/communities/9/join'))).status).toBe(429);
});
