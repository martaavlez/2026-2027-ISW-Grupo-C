// HU-19 · Eliminar mi cuenta.
import { fireEvent, render, screen } from '@testing-library/react-native';

import { DeleteAccount } from '../components/DeleteAccount';
import { deleteMyAccount } from '../services/account-api';

jest.mock('../services/account-api', () => ({ deleteMyAccount: jest.fn() }));

beforeEach(() => jest.clearAllMocks());

async function openForm(onDeleted = jest.fn(), onExpired = jest.fn()) {
  await render(<DeleteAccount token="tok" onDeleted={onDeleted} onExpired={onExpired} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Eliminar mi cuenta' }));
  return { onDeleted, onExpired };
}

test('test_PA_19_01_withThePassword_deletesTheAccount', async () => {
  jest.mocked(deleteMyAccount).mockResolvedValue({ ok: true });
  const { onDeleted } = await openForm();
  expect(screen.getByText(/Se borrarán para siempre/)).toBeTruthy();

  await fireEvent.press(screen.getByRole('button', { name: 'Eliminar definitivamente' }));
  expect(screen.getByText('Escribe tu contraseña para confirmar.')).toBeTruthy();
  expect(deleteMyAccount).not.toHaveBeenCalled();

  await fireEvent.changeText(screen.getByLabelText('Tu contraseña'), 'Repeat2026');
  await fireEvent.press(screen.getByRole('button', { name: 'Eliminar definitivamente' }));

  expect(deleteMyAccount).toHaveBeenCalledWith('tok', 'Repeat2026');
  expect(onDeleted).toHaveBeenCalled();
});

test('test_PA_19_02_lastAdmin_andWrongPassword_areExplained', async () => {
  jest
    .mocked(deleteMyAccount)
    .mockResolvedValueOnce({
      ok: false,
      errors: { form: 'Eres el único administrador de estas comunidades: «Club».' },
      needsLogin: false,
    })
    .mockResolvedValueOnce({
      ok: false,
      errors: { password: 'La contraseña no es correcta.' },
      needsLogin: false,
    })
    .mockResolvedValueOnce({ ok: false, errors: { form: 'x' }, needsLogin: true });
  const { onDeleted, onExpired } = await openForm();
  await fireEvent.changeText(screen.getByLabelText('Tu contraseña'), 'Repeat2026');

  await fireEvent.press(screen.getByRole('button', { name: 'Eliminar definitivamente' }));
  expect(await screen.findByText(/único administrador.*«Club»/)).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Eliminar definitivamente' }));
  expect(await screen.findByText('La contraseña no es correcta.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Eliminar definitivamente' }));
  expect(onExpired).toHaveBeenCalled();
  expect(onDeleted).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByRole('button', { name: 'Cancelar' }));
  expect(screen.getByRole('button', { name: 'Eliminar mi cuenta' })).toBeTruthy();
});
