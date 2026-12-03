// Arreglos de usabilidad: las pestañas del perfil no cambian de sitio y la portada abre la ficha.
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { FolderTabs } from '../components/FolderTabs';
import { Row, Thumb } from '../components/SearchResultList';

jest.mock('expo-router', () => ({
  Link: ({
    children,
    href,
    asChild,
  }: {
    children: React.ReactNode;
    href: string;
    asChild?: boolean;
  }) => {
    const { Text: MockText, View: MockView } = jest.requireActual('react-native');
    return asChild ? (
      <MockView testID={`link:${href}`}>{children}</MockView>
    ) : (
      <MockText accessibilityHint={href}>{children}</MockText>
    );
  },
}));

const TABS = [
  { key: 'resenas', label: 'RESEÑAS · 5' },
  { key: 'favoritos', label: 'FAVORITOS · 4' },
  { key: 'tableros', label: 'TABLEROS · 3' },
];

const leftOf = (label: string) => {
  const style = [screen.getByRole('tab', { name: label }).props.style].flat(Infinity);
  return style.reduce((left, part) => (part && 'left' in part ? part.left : left), undefined);
};

test('test_folderTabs_keepTheirPlace_whenAnotherFolderIsOpened', async () => {
  const onChange = jest.fn();
  const { rerender } = await render(
    <FolderTabs tabs={TABS} active="resenas" onChange={onChange}>
      <Text>Contenido</Text>
    </FolderTabs>,
  );
  const before = TABS.map((tab) => leftOf(tab.label));

  await fireEvent.press(screen.getByRole('tab', { name: 'TABLEROS · 3' }));
  expect(onChange).toHaveBeenCalledWith('tableros');
  await rerender(
    <FolderTabs tabs={TABS} active="tableros" onChange={onChange}>
      <Text>Contenido</Text>
    </FolderTabs>,
  );

  expect(TABS.map((tab) => leftOf(tab.label))).toEqual(before);
  expect(before).toEqual(['0%', '34.5%', '69%']);
  expect(screen.getByRole('tab', { name: 'TABLEROS · 3' }).props.accessibilityState).toEqual({
    selected: true,
  });
});

test('test_row_coverAlsoOpensTheItem', async () => {
  await render(
    <Row
      thumb={<Thumb url={null} label="Luz de Neón" />}
      title="Luz de Neón"
      href="/album/7"
      detail="ÁLBUM"
    />,
  );

  expect(screen.getByRole('link', { name: 'Abrir Luz de Neón' })).toBeTruthy();
  expect(screen.getByTestId('link:/album/7')).toBeTruthy();
  expect(screen.getByText('Luz de Neón').props.accessibilityHint).toBe('/album/7');
});

test('test_row_withoutLink_coverIsNotALink', async () => {
  await render(<Row thumb={<Thumb url={null} label="Ana" />} title="Ana" detail="" />);
  expect(screen.queryByRole('link', { name: 'Abrir Ana' })).toBeNull();
});
