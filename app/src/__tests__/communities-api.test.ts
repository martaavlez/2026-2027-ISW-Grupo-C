// HU-14 · Llamadas a la API de comunidades.
import {
  answerCommunityInvitation,
  answerCommunityRequest,
  expelFromCommunity,
  getCommunityMembers,
  getMyCommunityInvitations,
  inviteToCommunity,
  setCommunityAdmin,
  createCommunity,
  deleteCommunity,
  getCommunityRequests,
  joinCommunity,
  leaveCommunity,
  requestCommunityAccess,
  getCommunities,
  getCommunity,
  getMyCommunities,
  updateCommunity,
  uploadCommunityImage,
} from '../services/communities-api';

const response = (status: number, body: unknown) =>
  ({ ok: status < 300, status, json: async () => body }) as Response;

test('test_createCommunity_postsTheForm_withTheToken_andWithoutCreator', async () => {
  const fetchFn = jest.fn().mockResolvedValue(response(201, { id: '9' }));
  const form = { name: 'Indie', description: 'De noche', rules: '', access: 'public' as const };
  await expect(createCommunity('tok', form, fetchFn)).resolves.toEqual({
    ok: true,
    data: { id: '9' },
  });
  const [url, init] = fetchFn.mock.calls[0];
  expect(url).toBe('http://localhost:3000/communities');
  expect(init.method).toBe('POST');
  expect(init.headers).toEqual({ 'Content-Type': 'application/json', Authorization: 'Bearer tok' });
  expect(JSON.parse(init.body)).toEqual(form);
});

test('test_otherCalls_useTheRightPaths', async () => {
  const fetchFn = jest.fn().mockResolvedValue(response(200, {}));
  const image = new Blob(['x'], { type: 'image/png' });
  await uploadCommunityImage('tok', '9', image, fetchFn);
  await getCommunity('../9', undefined, fetchFn);
  await getCommunities(undefined, 24, fetchFn);
  await getMyCommunities('tok', fetchFn);
  expect(
    fetchFn.mock.calls.map(([url, init]) => [
      init.method,
      url.replace('http://localhost:3000', ''),
    ]),
  ).toEqual([
    ['PUT', '/communities/9/image'],
    ['GET', '/communities/..%2F9'],
    ['GET', '/communities?offset=24'],
    ['GET', '/me/communities'],
  ]);
  expect(fetchFn.mock.calls[0][1].headers).toEqual({
    'Content-Type': 'image/png',
    Authorization: 'Bearer tok',
  });
  expect(fetchFn.mock.calls[1][1].headers).toEqual({});
});

test('test_errors', async () => {
  const taken = jest.fn().mockResolvedValue(
    response(409, {
      error: 'x',
      errors: { name: 'Ya existe una comunidad con ese nombre. Elige otro.' },
    }),
  );
  await expect(
    createCommunity('tok', { name: 'a', description: 'b', rules: '', access: 'public' }, taken),
  ).resolves.toEqual({
    ok: false,
    errors: { name: 'Ya existe una comunidad con ese nombre. Elige otro.' },
    needsLogin: false,
    notFound: false,
  });
  const missing = jest
    .fn()
    .mockResolvedValue(response(404, { error: 'Esta comunidad no existe.' }));
  await expect(getCommunity('9', undefined, missing)).resolves.toMatchObject({ notFound: true });
  const offline = jest.fn().mockRejectedValue(new Error('offline'));
  await expect(getMyCommunities('tok', offline)).resolves.toMatchObject({ ok: false });
});

test('test_HU_29_51_updateAndDelete_sendTheTokenAndOnlyTheChanges', async () => {
  const fetchFn = jest.fn().mockResolvedValue(response(200, {}));
  await updateCommunity('tok', '9', { access: 'private' }, fetchFn);
  await deleteCommunity('tok', '9', fetchFn);

  const [url, init] = fetchFn.mock.calls[0];
  expect(url).toBe('http://localhost:3000/communities/9');
  expect(init.method).toBe('PATCH');
  expect(init.headers).toEqual({ 'Content-Type': 'application/json', Authorization: 'Bearer tok' });
  expect(JSON.parse(init.body)).toEqual({ access: 'private' });
  expect(fetchFn.mock.calls[1][1]).toEqual({
    method: 'DELETE',
    headers: { Authorization: 'Bearer tok' },
  });
});

test('test_membershipCalls_useTheRightPaths_withTheToken', async () => {
  const fetchFn = jest.fn().mockResolvedValue(response(200, {}));
  await joinCommunity('tok', '9', fetchFn);
  await requestCommunityAccess('tok', '9', fetchFn);
  await getCommunityRequests('tok', '9', fetchFn);
  await answerCommunityRequest('tok', '9', '3', true, fetchFn);
  await answerCommunityRequest('tok', '9', '4/x', false, fetchFn);
  await leaveCommunity('tok', '9', fetchFn);
  expect(
    fetchFn.mock.calls.map(([url, init]) => [
      init.method,
      url.replace('http://localhost:3000', ''),
    ]),
  ).toEqual([
    ['POST', '/communities/9/join'],
    ['POST', '/communities/9/requests'],
    ['GET', '/communities/9/requests'],
    ['POST', '/communities/9/requests/3/accept'],
    ['POST', '/communities/9/requests/4%2Fx/reject'],
    ['POST', '/communities/9/leave'],
  ]);
  expect(fetchFn.mock.calls.every(([, init]) => init.headers.Authorization === 'Bearer tok')).toBe(
    true,
  );
});

test('test_memberManagementCalls_useTheRightPaths', async () => {
  const fetchFn = jest.fn().mockResolvedValue(response(200, {}));
  await getCommunityMembers('9', undefined, fetchFn);
  await inviteToCommunity('tok', '9', 'bea', fetchFn);
  await getMyCommunityInvitations('tok', fetchFn);
  await answerCommunityInvitation('tok', '5', true, fetchFn);
  await answerCommunityInvitation('tok', '6', false, fetchFn);
  await setCommunityAdmin('tok', '9', 'bea', true, fetchFn);
  await setCommunityAdmin('tok', '9', 'a/b', false, fetchFn);
  await expelFromCommunity('tok', '9', 'carla', 'Spam', fetchFn);
  expect(
    fetchFn.mock.calls.map(([url, init]) => [
      init.method,
      url.replace('http://localhost:3000', ''),
    ]),
  ).toEqual([
    ['GET', '/communities/9/members'],
    ['POST', '/communities/9/invitations'],
    ['GET', '/me/community-invitations'],
    ['POST', '/me/community-invitations/5/accept'],
    ['POST', '/me/community-invitations/6/reject'],
    ['PUT', '/communities/9/members/bea/admin'],
    ['DELETE', '/communities/9/members/a%2Fb/admin'],
    ['POST', '/communities/9/members/carla/expel'],
  ]);
  expect(JSON.parse(fetchFn.mock.calls[1][1].body)).toEqual({ username: 'bea' });
  expect(JSON.parse(fetchFn.mock.calls[7][1].body)).toEqual({ reason: 'Spam' });
  expect(fetchFn.mock.calls[0][1].headers).toEqual({});
});
