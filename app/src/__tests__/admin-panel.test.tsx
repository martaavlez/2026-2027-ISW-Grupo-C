// Panel del administrador: navegación lateral, HU-13, HU-37, HU-40, HU-57 e importaciones.
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import AdminScreen from '../app/admin';
import * as adminApi from '../services/admin-api';
import { getAlbum, search } from '../services/api';
import { clearSession, saveSession } from '../services/session';

const mockRouter = { replace: jest.fn(), setParams: jest.fn() };
let mockParams: { seccion?: string } = {};
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
  Redirect: ({ href }: { href: string }) => {
    const { Text: MockText } = jest.requireActual('react-native');
    return <MockText>Redirige a {href}</MockText>;
  },
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => {
    const { Text: MockText } = jest.requireActual('react-native');
    return <MockText accessibilityHint={href}>{children}</MockText>;
  },
}));
jest.mock('react-native-svg', () => ({ SvgXml: () => null }));
jest.mock('../services/admin-api');
jest.mock('../services/api', () => ({
  ...jest.requireActual('../services/api'),
  search: jest.fn(),
  getAlbum: jest.fn(),
  getSong: jest.fn(),
  getArtist: jest.fn(),
}));

const api = jest.mocked(adminApi);
const admin = {
  token: 'tok',
  user: { id: 1, name: 'Admin', username: 'admin', email: 'a@r.es', role: 'admin' },
};
const SUMMARY = {
  pendingReports: 2,
  suspendedUsers: 1,
  withdrawnReviews: 3,
  excludedItems: 1,
  albums: 120,
  songs: 1400,
  artists: 80,
  recent: [
    {
      action: 'report_accepted',
      at: '2026-12-03T10:00:00Z',
      admin: 'admin',
      subject: 'Faro Apagado',
      subjectUser: 'marco',
    },
    {
      action: 'excluded_album',
      at: '2026-12-02T10:00:00Z',
      admin: null,
      subject: 'mbid-1',
      subjectUser: null,
    },
  ],
  lastImport: {
    id: '1',
    kind: 'daily' as const,
    status: 'failed' as const,
    startedAt: '2026-12-01T03:00:00Z',
    finishedAt: '2026-12-01T03:05:00Z',
    added: 0,
    updated: 0,
    skipped: 0,
    error: 'MusicBrainz no responde',
  },
};
const REPORT = {
  id: '9',
  reason: 'offensive' as const,
  comment: 'Insulta',
  status: 'pending' as const,
  createdAt: '2026-12-01T10:00:00Z',
  resolvedAt: null,
  reporter: 'lucia',
  resolvedBy: null,
  reviewId: '4',
  rating: 1,
  body: 'Texto feo',
  reviewStatus: 'visible' as const,
  author: 'marco',
  authorStatus: 'active' as const,
  kind: 'album' as const,
  itemId: '2',
  itemTitle: 'Faro Apagado',
  reportsOnReview: 2,
};
const USER = {
  username: 'marco',
  name: 'Marco',
  photoUrl: null,
  status: 'active' as const,
  suspensionReason: null,
  createdAt: '2026-11-01T10:00:00Z',
  withdrawnReviews: 2,
  reportsReceived: 3,
};
const ok = <T,>(data: T) => ({ ok: true as const, data });
const fail = (form: string, extra = {}) => ({
  ok: false as const,
  errors: { form },
  needsLogin: false,
  forbidden: false,
  notFound: false,
  ...extra,
});

beforeEach(() => {
  jest.clearAllMocks();
  clearSession();
  saveSession(admin);
  mockParams = {};
  api.getAdminSummary.mockResolvedValue(ok(SUMMARY));
});

test('test_onlyAdmins_seeThePanel', async () => {
  clearSession();
  await render(<AdminScreen />);
  expect(screen.getByText('Redirige a /acceso')).toBeTruthy();
  saveSession({ ...admin, user: { ...admin.user, role: 'user' } });
  await render(<AdminScreen />);
  expect(screen.getByText('Redirige a /inicio')).toBeTruthy();
});

test('test_summary_showsPendingCounts_recentActions_andNavigates', async () => {
  await render(<AdminScreen />);

  expect(await screen.findByText('DENUNCIAS PENDIENTES')).toBeTruthy();
  expect(screen.getByRole('tab', { name: 'Denuncias, 2' })).toBeTruthy();
  expect(screen.getByRole('tab', { name: 'Importaciones, 1' })).toBeTruthy();
  expect(screen.getByText('FALLIDA')).toBeTruthy();
  expect(screen.getByText(/@admin retiró la reseña de @marco sobre «Faro Apagado»/)).toBeTruthy();
  expect(screen.getByText(/Un administrador eliminó un álbum del catálogo/)).toBeTruthy();

  await fireEvent.press(screen.getByRole('button', { name: /DENUNCIAS PENDIENTES: 2/ }));
  expect(mockRouter.setParams).toHaveBeenCalledWith({ seccion: 'denuncias' });
  await fireEvent.press(screen.getByRole('tab', { name: 'Usuarios, 1' }));
  expect(mockRouter.setParams).toHaveBeenCalledWith({ seccion: 'usuarios' });
  await fireEvent.press(screen.getByRole('button', { name: 'Cerrar sesión' }));
  expect(mockRouter.replace).toHaveBeenCalledWith({
    pathname: '/acceso',
    params: { aviso: 'cerrada' },
  });
});

test('test_summaryErrors_andExpiredSession', async () => {
  api.getAdminSummary.mockResolvedValueOnce(fail('Sin conexión.'));
  await render(<AdminScreen />);
  expect(await screen.findByText('Sin conexión.')).toBeTruthy();
  api.getAdminSummary.mockResolvedValueOnce(fail('x', { needsLogin: true }));
  await render(<AdminScreen />);
  await waitFor(() =>
    expect(mockRouter.replace).toHaveBeenCalledWith({
      pathname: '/acceso',
      params: { aviso: 'caducada' },
    }),
  );
});

describe('HU-13 · Denuncias', () => {
  beforeEach(() => {
    mockParams = { seccion: 'denuncias' };
  });

  test('test_PA_13_01_and_02_pendingReport_isWithdrawn', async () => {
    api.getAdminReports.mockResolvedValueOnce(ok({ items: [REPORT] }));
    api.getAdminReports.mockResolvedValue(ok({ items: [] }));
    api.resolveAdminReport.mockResolvedValue(ok({ status: 'accepted', resolved: 2 }));
    await render(<AdminScreen />);

    expect(await screen.findByText('Texto feo')).toBeTruthy();
    expect(screen.getByText('PENDIENTE')).toBeTruthy();
    expect(screen.getByText('2 DENUNCIAS')).toBeTruthy();
    expect(screen.getByText(/Motivo: Ofensiva/)).toBeTruthy();
    expect(screen.getByText('FARO APAGADO →').props.accessibilityHint).toBe('/album/2');

    await fireEvent.press(screen.getByRole('button', { name: 'Retirar la reseña de @marco' }));

    expect(api.resolveAdminReport).toHaveBeenCalledWith('tok', '9', 'accept');
    expect(
      await screen.findByText(/Reseña de @marco retirada. Se han resuelto sus 2/),
    ).toBeTruthy();
    expect(
      await screen.findByText('No hay denuncias pendientes. Todo está revisado.'),
    ).toBeTruthy();
  });

  test('test_PA_13_03_reject_andResolvedTab', async () => {
    api.getAdminReports.mockImplementation(async (_t, state) =>
      state === 'pending'
        ? ok({ items: [{ ...REPORT, reportsOnReview: 1, authorStatus: 'suspended' as const }] })
        : ok({
            items: [
              {
                ...REPORT,
                status: 'rejected' as const,
                resolvedAt: '2026-12-02T10:00:00Z',
                resolvedBy: 'admin',
              },
            ],
          }),
    );
    api.resolveAdminReport
      .mockResolvedValueOnce(fail('Esa denuncia ya no está pendiente.'))
      .mockResolvedValueOnce(ok({ status: 'rejected', resolved: 1 }));
    await render(<AdminScreen />);
    expect(await screen.findByText('AUTOR SUSPENDIDO')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Rechazar la denuncia de @lucia' }));
    expect(await screen.findByText('Esa denuncia ya no está pendiente.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Rechazar la denuncia de @lucia' }));
    expect(await screen.findByText(/la reseña de @marco se mantiene/)).toBeTruthy();

    await fireEvent.press(screen.getByRole('tab', { name: 'RESUELTAS' }));
    expect(await screen.findByText('DENUNCIA RECHAZADA')).toBeTruthy();
    expect(screen.getByText(/POR @admin/)).toBeTruthy();
  });
});

describe('HU-37 · Usuarios', () => {
  beforeEach(() => {
    mockParams = { seccion: 'usuarios' };
  });

  test('test_PA_37_01_suspend_needsAReason', async () => {
    api.getAdminUsers.mockResolvedValue(ok({ items: [USER] }));
    api.suspendUser
      .mockResolvedValueOnce({
        ok: false,
        errors: { reason: 'Motivo demasiado largo.' },
        needsLogin: false,
        forbidden: false,
        notFound: false,
      })
      .mockResolvedValueOnce(
        ok({ username: 'marco', status: 'suspended' as const, suspensionReason: 'Insultos' }),
      );
    await render(<AdminScreen />);
    expect(await screen.findByText('2 RESEÑAS RETIRADAS')).toBeTruthy();
    expect(screen.getByText('ACTIVO')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Suspender a @marco' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Confirmar suspensión' }));
    expect(screen.getByText('Escribe el motivo de la suspensión.')).toBeTruthy();
    expect(api.suspendUser).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText('Motivo de la suspensión'), 'Insultos');
    await fireEvent.press(screen.getByRole('button', { name: 'Confirmar suspensión' }));
    expect(await screen.findByText('Motivo demasiado largo.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Confirmar suspensión' }));

    expect(api.suspendUser).toHaveBeenLastCalledWith('tok', 'marco', 'Insultos');
    expect(await screen.findByText(/@marco está suspendido/)).toBeTruthy();
  });

  test('test_PA_37_02_lift_andFilters', async () => {
    api.getAdminUsers.mockResolvedValue(
      ok({ items: [{ ...USER, status: 'suspended' as const, suspensionReason: 'Spam' }] }),
    );
    api.liftSuspension.mockResolvedValue(
      ok({ username: 'marco', status: 'active' as const, suspensionReason: null }),
    );
    await render(<AdminScreen />);
    expect(await screen.findByText('SUSPENDIDO')).toBeTruthy();
    expect(screen.getByText(/Spam/)).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Levantar la suspensión de @marco' }));
    expect(await screen.findByText(/Suspensión levantada/)).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Buscar usuario'), ' mar ');
    await fireEvent.press(screen.getByRole('button', { name: 'Buscar' }));
    await fireEvent.press(screen.getByRole('checkbox'));
    await waitFor(() => expect(api.getAdminUsers).toHaveBeenLastCalledWith('tok', 'mar', true));
  });
});

describe('HU-40 y HU-57 · Catálogo', () => {
  beforeEach(() => {
    mockParams = { seccion: 'catalogo' };
    api.getExclusions.mockResolvedValue(
      ok({
        items: [
          {
            kind: 'album' as const,
            externalId: 'mbid-9',
            excludedAt: '2026-12-01T10:00:00Z',
            admin: 'admin',
          },
        ],
      }),
    );
    jest.mocked(search).mockResolvedValue({
      ok: true,
      data: {
        query: 'faro',
        songs: [],
        albums: [
          {
            id: '2',
            title: 'Faro Apagado',
            type: 'album',
            releaseYear: 2020,
            coverUrl: null,
            artists: [{ id: '1', name: 'Las Polillas' }],
          },
        ],
        artists: [],
        users: [],
        communities: [],
      },
    });
    jest.mocked(getAlbum).mockResolvedValue({
      ok: true,
      data: { title: 'Faro Apagado', type: 'album', releaseYear: 2020, genre: null } as never,
    });
    api.getItemImpact.mockResolvedValue(
      ok({ name: 'Faro Apagado', songs: 10, reviews: 4, favorites: 2, boardItems: 1 }),
    );
  });

  test('test_PA_40_01_correctsTheData', async () => {
    api.updateCatalogItem
      .mockResolvedValueOnce({
        ok: false,
        errors: { title: 'El título no puede quedar vacío.' },
        needsLogin: false,
        forbidden: false,
        notFound: false,
      })
      .mockResolvedValueOnce(ok({ updated: true as const }));
    await render(<AdminScreen />);
    expect(await screen.findByText('mbid-9')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Buscar' }));
    expect(screen.getByText('Escribe al menos 2 letras para buscar.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Buscar en el catálogo'), 'faro');
    await fireEvent.press(screen.getByRole('button', { name: 'Buscar' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Álbum Faro Apagado' }));
    expect(await screen.findByDisplayValue('2020')).toBeTruthy();

    await fireEvent.press(screen.getByRole('radio', { name: 'EP' }));
    await fireEvent.changeText(screen.getByLabelText('Título'), '');
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByText('El título no puede quedar vacío.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Título'), 'Faro Encendido');
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(api.updateCatalogItem).toHaveBeenLastCalledWith('tok', 'album', '2', {
      title: 'Faro Encendido',
      type: 'ep',
      releaseYear: 2020,
      genre: '',
    });
    expect(await screen.findByText(/Cambios guardados/)).toBeTruthy();
  });

  test('test_PA_57_01_warnsWhatIsLost_thenRemoves', async () => {
    api.removeCatalogItem.mockResolvedValue(ok({ removed: true as const }));
    await render(<AdminScreen />);
    await fireEvent.changeText(screen.getByLabelText('Buscar en el catálogo'), 'faro');
    await fireEvent.press(screen.getByRole('button', { name: 'Buscar' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Álbum Faro Apagado' }));
    await screen.findByDisplayValue('2020');

    await fireEvent.press(screen.getByRole('button', { name: 'Eliminar del catálogo' }));
    expect(
      screen.getByText(/con sus 10 canciones, junto con 4 reseñas, 2 favoritos y 1/),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Sí, eliminar' }));

    expect(api.removeCatalogItem).toHaveBeenCalledWith('tok', 'album', '2');
    expect(
      await screen.findByText(/eliminado del catálogo. No se volverá a importar/),
    ).toBeTruthy();
  });
});

test('test_imports_showStatusAndErrors', async () => {
  mockParams = { seccion: 'importaciones' };
  api.getImports.mockResolvedValue(
    ok({
      items: [
        SUMMARY.lastImport,
        {
          ...SUMMARY.lastImport,
          id: '2',
          status: 'success' as const,
          kind: 'initial' as const,
          error: null,
          added: 500,
        },
      ],
    }),
  );
  await render(<AdminScreen />);
  expect(await screen.findByText('Error: MusicBrainz no responde')).toBeTruthy();
  expect(screen.getByText('CORRECTA')).toBeTruthy();
  expect(screen.getByText('Importación inicial')).toBeTruthy();
  expect(screen.getByText(/500 añadidos/)).toBeTruthy();
});
