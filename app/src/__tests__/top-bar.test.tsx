// Barra superior: HERTZ e INICIO llevan a la página principal.
import { render, screen } from '@testing-library/react-native';
import { useWindowDimensions } from 'react-native';

import { TopBar } from '../components/TopBar';

jest.mock('expo-router', () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => {
    const { Text: MockText } = jest.requireActual('react-native');
    return <MockText accessibilityHint={href}>{children}</MockText>;
  },
}));
jest.mock('../services/notifications-api', () => ({
  getUnreadNotifications: jest.fn().mockResolvedValue({ ok: true, data: { unread: 0 } }),
}));
jest.mock('react-native-svg', () => ({ SvgXml: () => null }));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: jest.fn(() => ({ width: 1280, height: 800, scale: 1, fontScale: 1 })),
}));

const hrefOf = (element: { parent: { props: { accessibilityHint?: string } } | null }) =>
  element.parent?.props.accessibilityHint;

test('test_withSession_hertzAndInicio_goHome', async () => {
  await render(<TopBar userName="Lucía" />);

  expect(hrefOf(screen.getByLabelText('Ir al inicio') as never)).toBe('/inicio');
  expect(screen.getByText('INICIO')).toBeTruthy();
  expect(screen.getByText('COMUNIDAD')).toBeTruthy();
  expect(await screen.findByLabelText('Avisos')).toBeTruthy();
});

test('test_visitor_hertzGoesToTheVisitorHome_withoutInicio', async () => {
  await render(<TopBar />);

  expect(hrefOf(screen.getByLabelText('Ir al inicio') as never)).toBe('/inicio');
  expect(screen.queryByText('INICIO')).toBeNull();
  expect(screen.getByText('CREAR CUENTA')).toBeTruthy();
  expect(screen.queryByLabelText('Avisos')).toBeNull();
});

test('test_narrowScreen_hidesInicio_butHertzStillGoesHome', async () => {
  jest
    .mocked(useWindowDimensions)
    .mockReturnValue({ width: 375, height: 812, scale: 1, fontScale: 1 });
  await render(<TopBar userName="Lucía" />);

  expect(screen.queryByText('INICIO')).toBeNull();
  expect(screen.getByLabelText('Ir al inicio')).toBeTruthy();
});
