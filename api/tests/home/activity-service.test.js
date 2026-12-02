// Pruebas unitarias de la HU-28 · Actividad, con el repositorio sustituido.
const { createActivityService } = require('../../src/home/activity-service');

test('test_PA_28_01_feed_paginatesAndCleansPhotos', async () => {
  const activity = {
    findFeed: jest.fn().mockResolvedValue({
      total: 1,
      items: [{ id: '1', user: { username: 'ana', photoUrl: 'javascript:x' } }],
    }),
  };
  const service = createActivityService({ activity });

  await expect(service.feed('7', '20')).resolves.toEqual({
    total: 1,
    offset: 20,
    pageSize: 20,
    items: [{ id: '1', user: { username: 'ana', photoUrl: null } }],
  });
  expect(activity.findFeed).toHaveBeenCalledWith('7', { limit: 20, offset: 20 });
});

test('test_feed_withoutSessionOrBadOffset_isRejected', async () => {
  const service = createActivityService({ activity: { findFeed: jest.fn() } });
  await expect(service.feed(null)).rejects.toMatchObject({ status: 401 });
  await expect(service.feed('7', '-1')).rejects.toMatchObject({ status: 400 });
});
