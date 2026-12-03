// HU-36 · Denunciar una reseña, desde la app.
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { ReportReview } from '../components/ReportReview';
import { ReviewList } from '../components/ReviewList';
import { reportReview } from '../services/reports-api';
import { clearSession, saveSession } from '../services/session';

jest.mock('expo-router', () => ({
  Link: ({ children }: { children: React.ReactNode }) => {
    const { Text: MockText } = jest.requireActual('react-native');
    return <MockText>{children}</MockText>;
  },
}));
jest.mock('../services/reports-api', () => ({ reportReview: jest.fn() }));

const session = {
  token: 'tok',
  user: { id: 1, name: 'Lucía', username: 'lucia', email: 'l@c.es', role: 'user' },
};

const review = (id: string, username: string, body: string | null) => ({
  id,
  rating: 3,
  body,
  createdAt: new Date().toISOString(),
  updatedAt: null,
  username,
  name: username,
  photoUrl: null,
});

beforeEach(() => {
  jest.clearAllMocks();
  clearSession();
});

test('test_onlyOthersReviewsWithText_canBeReported', async () => {
  saveSession(session);
  await render(
    <ReviewList
      reviews={[review('1', 'lucia', 'Mía'), review('2', 'bea', 'Suya'), review('3', 'teo', null)]}
      total={3}
      loadingMore={false}
      loadMoreError={null}
      onLoadMore={jest.fn()}
    />,
  );
  expect(screen.getByLabelText('Denunciar la reseña de @bea')).toBeTruthy();
  expect(screen.queryByLabelText('Denunciar la reseña de @lucia')).toBeNull();
  expect(screen.queryByLabelText('Denunciar la reseña de @teo')).toBeNull();
});

test('test_PA_36_01_report_withAReason_isPending', async () => {
  saveSession(session);
  jest.mocked(reportReview).mockResolvedValue({ ok: true });
  await render(<ReportReview reviewId="2" username="bea" />);

  await fireEvent.press(screen.getByLabelText('Denunciar la reseña de @bea'));
  await fireEvent.press(screen.getByLabelText('Enviar denuncia'));
  expect(screen.getByText('Elige el motivo de la denuncia.')).toBeTruthy();
  expect(reportReview).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByRole('radio', { name: 'Ofensiva' }));
  await fireEvent.changeText(screen.getByLabelText('Comentario (opcional)'), 'Insulta');
  await fireEvent.press(screen.getByLabelText('Enviar denuncia'));

  expect(await screen.findByText('Gracias. Tu denuncia queda pendiente de revisión.')).toBeTruthy();
  expect(reportReview).toHaveBeenCalledWith('tok', '2', {
    reason: 'offensive',
    comment: 'Insulta',
  });
});

test('test_other_needsAComment_beforeSending', async () => {
  saveSession(session);
  await render(<ReportReview reviewId="2" username="bea" />);
  await fireEvent.press(screen.getByLabelText('Denunciar la reseña de @bea'));
  await fireEvent.press(screen.getByRole('radio', { name: 'Otro motivo' }));
  await fireEvent.press(screen.getByLabelText('Enviar denuncia'));
  expect(screen.getByText('Cuéntanos el motivo en el comentario.')).toBeTruthy();
  expect(reportReview).not.toHaveBeenCalled();
});

test('test_PA_36_02_repeated_saysItIsUnderReview', async () => {
  saveSession(session);
  jest.mocked(reportReview).mockResolvedValue({
    ok: false,
    errors: { form: 'x' },
    needsLogin: false,
    alreadyReported: true,
  });
  await render(<ReportReview reviewId="2" username="bea" />);
  await fireEvent.press(screen.getByLabelText('Denunciar la reseña de @bea'));
  await fireEvent.press(screen.getByRole('radio', { name: 'Spam' }));
  await fireEvent.press(screen.getByLabelText('Enviar denuncia'));
  expect(await screen.findByText('Ya has denunciado esta reseña. Está en revisión.')).toBeTruthy();
});

test('test_visitor_isAskedToLogIn_andErrorsAreShown', async () => {
  await render(<ReportReview reviewId="2" username="bea" />);
  await fireEvent.press(screen.getByLabelText('Denunciar la reseña de @bea'));
  expect(screen.getByText('inicia sesión')).toBeTruthy();

  saveSession(session);
  jest.mocked(reportReview).mockResolvedValue({
    ok: false,
    errors: { form: 'Has enviado muchas denuncias seguidas. Espera unos minutos.' },
    needsLogin: false,
    alreadyReported: false,
  });
  await render(<ReportReview reviewId="3" username="teo" />);
  await fireEvent.press(screen.getByLabelText('Denunciar la reseña de @teo'));
  await fireEvent.press(screen.getByRole('radio', { name: 'Spam' }));
  await fireEvent.press(screen.getByLabelText('Enviar denuncia'));
  await waitFor(() =>
    expect(
      screen.getByText('Has enviado muchas denuncias seguidas. Espera unos minutos.'),
    ).toBeTruthy(),
  );
});

test('test_alreadyReported_staysMarkedAfterReloading', async () => {
  await render(<ReportReview reviewId="2" username="bea" reported />);

  expect(screen.getByText('DENUNCIADA · EN REVISIÓN')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Denunciar la reseña de @bea' })).toBeNull();
});
