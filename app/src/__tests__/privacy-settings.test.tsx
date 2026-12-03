// HU-43 · Configurar la privacidad de mi cuenta, desde la app.
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { PrivacySettingsPanel } from '../components/PrivacySettingsPanel';
import { getMyPrivacy, updateMyPrivacy } from '../services/privacy-api';

jest.mock('../services/privacy-api', () => ({
  getMyPrivacy: jest.fn(),
  updateMyPrivacy: jest.fn(),
}));

const PUBLIC = { defaultContentPrivacy: 'public' as const, favoritesVisibility: 'public' as const };
beforeEach(() => jest.clearAllMocks());

async function renderPanel(onChanged = jest.fn()) {
  jest.mocked(getMyPrivacy).mockResolvedValue({ ok: true, data: PUBLIC });
  await render(
    <PrivacySettingsPanel
      token="tok"
      onClose={jest.fn()}
      onExpired={jest.fn()}
      onChanged={onChanged}
      onDeleted={jest.fn()}
    />,
  );
  await screen.findByText('NIVEL POR DEFECTO DE LO QUE PUBLIQUES');
}

test('test_showsCurrentSettings_andExplainsThatOldContentKeepsItsLevel', async () => {
  await renderPanel();
  expect(screen.getAllByRole('radio', { name: 'PÚBLICO', checked: true })).toHaveLength(2);
  expect(screen.getByText(/Lo que ya tienes mantiene su nivel/)).toBeTruthy();
});

test('test_PA_43_01_changeDefault_savesAtOnce', async () => {
  const onChanged = jest.fn();
  jest.mocked(updateMyPrivacy).mockResolvedValue({
    ok: true,
    data: { ...PUBLIC, defaultContentPrivacy: 'friends' },
  });
  await renderPanel(onChanged);

  await fireEvent.press(screen.getAllByRole('radio', { name: 'SOLO AMIGOS' })[0]);

  expect(await screen.findByText('✓ Guardado')).toBeTruthy();
  expect(updateMyPrivacy).toHaveBeenCalledWith('tok', { defaultContentPrivacy: 'friends' });
  expect(onChanged).toHaveBeenCalled();
  expect(screen.getAllByRole('radio', { name: 'SOLO AMIGOS', checked: true })).toHaveLength(1);
});

test('test_PA_43_02_privateFavorites', async () => {
  jest.mocked(updateMyPrivacy).mockResolvedValue({
    ok: true,
    data: { ...PUBLIC, favoritesVisibility: 'private' },
  });
  await renderPanel();
  await fireEvent.press(screen.getAllByRole('radio', { name: 'PRIVADO' })[1]);
  await waitFor(() =>
    expect(updateMyPrivacy).toHaveBeenCalledWith('tok', { favoritesVisibility: 'private' }),
  );
});

test('test_errors_areShown_andExpiredSessionGoesToLogin', async () => {
  const onExpired = jest.fn();
  jest
    .mocked(updateMyPrivacy)
    .mockResolvedValueOnce({
      ok: false,
      error: 'Has hecho muchos cambios seguidos.',
      needsLogin: false,
    })
    .mockResolvedValueOnce({ ok: false, error: 'x', needsLogin: true });
  jest.mocked(getMyPrivacy).mockResolvedValue({ ok: true, data: PUBLIC });
  await render(
    <PrivacySettingsPanel
      token="tok"
      onClose={jest.fn()}
      onExpired={onExpired}
      onChanged={jest.fn()}
      onDeleted={jest.fn()}
    />,
  );
  await fireEvent.press((await screen.findAllByRole('radio', { name: 'PRIVADO' }))[0]);
  expect(await screen.findByText('Has hecho muchos cambios seguidos.')).toBeTruthy();
  await fireEvent.press(screen.getAllByRole('radio', { name: 'PRIVADO' })[0]);
  await waitFor(() => expect(onExpired).toHaveBeenCalled());
});
