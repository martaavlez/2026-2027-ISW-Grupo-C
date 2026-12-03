// HU-11 · Avisos en la web: la campana de la barra y la página de avisos.
import { act, render, screen, waitFor } from '@testing-library/react-native';

import NotificationsScreen from '../app/avisos';
import { NotificationBell } from '../components/NotificationBell';
import { notificationHref, notificationText } from '../features/notifications/format';
import { setUnread } from '../features/notifications/unread';
import {
  getNotifications,
  getUnreadNotifications,
  markNotificationsRead,
  type AppNotification,
} from '../services/notifications-api';
import { clearSession, saveSession } from '../services/session';

const mockRouter = { replace: jest.fn(), push: jest.fn() };

jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => {
    const { Text: MockText } = jest.requireActual('react-native');
    return <MockText accessibilityHint={href}>{children}</MockText>;
  },
  Redirect: ({ href }: { href: string }) => {
    const { Text: MockText } = jest.requireActual('react-native');
    return <MockText>Redirige a {href}</MockText>;
  },
}));
jest.mock('../services/notifications-api', () => ({
  getNotifications: jest.fn(),
  getUnreadNotifications: jest.fn(),
  markNotificationsRead: jest.fn(),
}));
jest.mock('react-native-svg', () => ({ SvgXml: () => null }));

const session = {
  token: 'tok',
  user: { id: 1, name: 'Lucía', username: 'lucia', email: 'l@c.es', role: 'user' },
};

const notice = (overrides: Partial<AppNotification>): AppNotification => ({
  id: '1',
  type: 'new_follower',
  createdAt: new Date().toISOString(),
  read: false,
  user: { username: 'ana', name: 'Ana', photoUrl: null },
  board: null,
  community: null,
  requestStatus: null,
  invitationId: null,
  reason: null,
  ...overrides,
});

beforeEach(() => {
  jest.clearAllMocks();
  clearSession();
  saveSession(session);
  jest.mocked(getUnreadNotifications).mockResolvedValue({ ok: true, data: { unread: 0 } });
  jest.mocked(markNotificationsRead).mockResolvedValue({ ok: true, data: { unread: 0 } });
});

test('test_bell_showsHowManyAreUnseen_andLinksToNotices', async () => {
  jest.mocked(getUnreadNotifications).mockResolvedValue({ ok: true, data: { unread: 12 } });
  await render(<NotificationBell />);

  expect(await screen.findByLabelText('Avisos, 12 sin ver')).toBeTruthy();
  expect(screen.getByText('9+')).toBeTruthy();
  expect(getUnreadNotifications).toHaveBeenCalledWith('tok');
});

test('test_bell_goesToZero_whenTheNoticesAreSeen', async () => {
  jest.mocked(getUnreadNotifications).mockResolvedValue({ ok: true, data: { unread: 3 } });
  await render(<NotificationBell />);
  expect(await screen.findByLabelText('Avisos, 3 sin ver')).toBeTruthy();

  await act(() => setUnread(0));

  expect(screen.getByLabelText('Avisos')).toBeTruthy();
  expect(screen.queryByText('3')).toBeNull();
});

test('test_bell_withoutUnseen_hasNoBadge_andWithoutSessionAsksNothing', async () => {
  await render(<NotificationBell />);
  expect(screen.getByLabelText('Avisos')).toBeTruthy();
  await screen.unmount();

  clearSession();
  jest.mocked(getUnreadNotifications).mockClear();
  await render(<NotificationBell />);
  expect(getUnreadNotifications).not.toHaveBeenCalled();
});

test('test_HU_11_noticesPage_showsThemNewestFirst_andMarksThemSeen', async () => {
  jest.mocked(getNotifications).mockResolvedValue({
    ok: true,
    data: {
      total: 2,
      offset: 0,
      pageSize: 20,
      unread: 1,
      items: [
        notice({}),
        notice({
          id: '2',
          type: 'board_updated',
          read: true,
          user: null,
          board: { id: '7', name: 'Carretera', owner: 'ana' },
        }),
      ],
    },
  });
  await render(<NotificationsScreen />);

  expect(await screen.findByText('@ana ha empezado a seguirte.')).toBeTruthy();
  expect(screen.getByText('@ana ha empezado a seguirte.').props.accessibilityHint).toBe(
    '/usuario/ana',
  );
  expect(
    screen.getByText('Hay música nueva en «Carretera», de @ana.').props.accessibilityHint,
  ).toBe('/tablero/7');
  expect(screen.getByText(/^NUEVO · /)).toBeTruthy();
  await waitFor(() => expect(markNotificationsRead).toHaveBeenCalledWith('tok'));
});

test('test_noticesPage_empty_error_andWithoutSession', async () => {
  jest.mocked(getNotifications).mockResolvedValue({
    ok: true,
    data: { total: 0, offset: 0, pageSize: 20, unread: 0, items: [] },
  });
  const { unmount } = await render(<NotificationsScreen />);
  expect(await screen.findByText('Todavía no tienes avisos.')).toBeTruthy();
  expect(markNotificationsRead).not.toHaveBeenCalled();
  await unmount();

  jest
    .mocked(getNotifications)
    .mockResolvedValue({ ok: false, error: 'Sin conexión.', needsLogin: false });
  const second = await render(<NotificationsScreen />);
  expect(await screen.findByText('Sin conexión.')).toBeTruthy();
  await second.unmount();

  clearSession();
  await render(<NotificationsScreen />);
  expect(screen.getByText('Redirige a /acceso')).toBeTruthy();
});

test('test_noticesPage_expiredSession_goesToLogin', async () => {
  jest.mocked(getNotifications).mockResolvedValue({ ok: false, error: 'x', needsLogin: true });
  await render(<NotificationsScreen />);
  await waitFor(() =>
    expect(mockRouter.replace).toHaveBeenCalledWith({
      pathname: '/acceso',
      params: { aviso: 'caducada' },
    }),
  );
});

test('test_texts_andLinks_forEveryKindOfNotice', () => {
  const indie = { id: '9', name: 'Indie' };
  const cases: [Partial<AppNotification>, string, string | undefined][] = [
    [
      { type: 'friend_request' },
      '@ana te ha enviado una solicitud de amistad.',
      '/perfil?carpeta=amigos',
    ],
    [{ type: 'friend_accepted' }, '@ana ha aceptado tu solicitud de amistad.', '/usuario/ana'],
    [
      { type: 'board_updated', user: null },
      'Hay música nueva en un tablero que sigues.',
      undefined,
    ],
    [
      { type: 'community_invitation', user: null, community: indie },
      'Te han invitado a la comunidad «Indie».',
      '/comunidad/9',
    ],
    [{ type: 'access_request', community: indie }, '@ana quiere unirse a «Indie».', '/comunidad/9'],
    [
      { type: 'access_response', user: null, community: indie, requestStatus: 'accepted' },
      'Te han aceptado en «Indie».',
      '/comunidad/9',
    ],
    [
      { type: 'access_response', user: null, community: indie, requestStatus: 'rejected' },
      'Han rechazado tu solicitud para entrar en «Indie».',
      '/comunidad/9',
    ],
    [
      { type: 'community_expulsion', user: null, community: indie, reason: 'Spam' },
      'Te han expulsado de «Indie». Motivo: Spam',
      '/comunidad/9',
    ],
    [
      { type: 'community_expulsion', user: null, community: null },
      'Te han expulsado de una comunidad.',
      undefined,
    ],
    [
      { type: 'community_deleted', user: null },
      'Se ha eliminado una comunidad de la que eras miembro.',
      undefined,
    ],
    [
      { type: 'community_report', user: null, community: indie },
      'Hay una denuncia nueva en «Indie».',
      '/comunidad/9',
    ],
    [
      { type: 'report_resolved', user: null },
      'Se ha resuelto una denuncia que hiciste.',
      undefined,
    ],
    [{ type: 'new_follower', user: null }, 'Alguien ha empezado a seguirte.', undefined],
  ];
  for (const [overrides, text, href] of cases) {
    expect(notificationText(notice(overrides))).toBe(text);
    expect(notificationHref(notice(overrides))).toBe(href);
  }
});
