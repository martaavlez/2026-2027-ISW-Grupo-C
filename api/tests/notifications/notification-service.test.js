// Pruebas unitarias de HU-11 · Avisos en la web, con el repositorio sustituido.
const { createNotificationService } = require('../../src/notifications/notification-service');

function serviceWith(overrides = {}) {
  const notifications = {
    findFeed: jest.fn().mockResolvedValue({
      total: 2,
      items: [
        { id: '1', type: 'new_follower', user: { username: 'ana', photoUrl: 'javascript:x' } },
        { id: '2', type: 'board_updated', user: null },
      ],
    }),
    countUnread: jest.fn().mockResolvedValue(2),
    markAllRead: jest.fn().mockResolvedValue(),
    ...overrides,
  };
  return { service: createNotificationService({ notifications }), notifications };
}

test('test_list_pagesCountsUnread_andCleansPhotos', async () => {
  const { service, notifications } = serviceWith();

  await expect(service.list('7', '20')).resolves.toEqual({
    total: 2,
    offset: 20,
    pageSize: 20,
    unread: 2,
    items: [
      { id: '1', type: 'new_follower', user: { username: 'ana', photoUrl: null } },
      { id: '2', type: 'board_updated', user: null },
    ],
  });
  expect(notifications.findFeed).toHaveBeenCalledWith('7', { limit: 20, offset: 20 });
});

test('test_unreadCount_andMarkAllRead_useTheTokenUser', async () => {
  const { service, notifications } = serviceWith();
  await expect(service.unreadCount('7')).resolves.toEqual({ unread: 2 });
  await expect(service.markAllRead('7')).resolves.toEqual({ unread: 0 });
  expect(notifications.markAllRead).toHaveBeenCalledWith('7');
});

test('test_withoutSessionOrBadOffset_isRejected', async () => {
  const { service } = serviceWith();
  await expect(service.list(null)).rejects.toMatchObject({ status: 401 });
  await expect(service.unreadCount(null)).rejects.toMatchObject({ status: 401 });
  await expect(service.markAllRead(null)).rejects.toMatchObject({ status: 401 });
  await expect(service.list('7', 'x')).rejects.toMatchObject({ status: 400 });
});
