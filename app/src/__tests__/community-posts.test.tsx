// HU-33 · Publicar en una comunidad, HU-38 · Denunciar una publicación y HU-39 · Moderar, desde la
// app.
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { CommunityPosts } from '../components/CommunityPosts';
import { search } from '../services/api';
import {
  createPost,
  deletePost,
  getPostReports,
  getPosts,
  reportPost,
  resolvePostReport,
  type CommunityPost,
  type PostPage,
} from '../services/posts-api';
import { clearSession, saveSession } from '../services/session';

jest.mock('expo-router', () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => {
    const { Text: MockText } = jest.requireActual('react-native');
    return <MockText accessibilityHint={href}>{children}</MockText>;
  },
}));
jest.mock('../services/posts-api', () => ({
  getPosts: jest.fn(),
  createPost: jest.fn(),
  deletePost: jest.fn(),
  reportPost: jest.fn(),
  getPostReports: jest.fn(),
  resolvePostReport: jest.fn(),
}));
jest.mock('../services/api', () => ({ search: jest.fn() }));

const onExpired = jest.fn();
const post = (overrides: Partial<CommunityPost>): CommunityPost => ({
  id: '3',
  body: 'Escuchad esta',
  createdAt: new Date().toISOString(),
  author: { username: 'bea', name: 'Bea', photoUrl: null },
  isMine: false,
  reported: false,
  item: {
    kind: 'song',
    id: '5',
    title: 'Luz de freno',
    coverUrl: null,
    artists: [{ id: '1', name: 'Los Faros' }],
  },
  ...overrides,
});
const page = (items: CommunityPost[], extra: Partial<PostPage> = {}): PostPage => ({
  total: items.length,
  offset: 0,
  pageSize: 20,
  canPost: true,
  canModerate: false,
  items,
  ...extra,
});
const failure = (errors: Record<string, string>) => ({
  ok: false as const,
  errors,
  needsLogin: false,
  notFound: false,
});

beforeEach(() => {
  jest.clearAllMocks();
  clearSession();
  saveSession({
    token: 'tok',
    user: { id: 1, name: 'Lucía', username: 'lucia', email: 'l@c.es', role: 'user' },
  });
  jest.mocked(getPostReports).mockResolvedValue({ ok: true, data: { items: [] } });
});

async function open(data: PostPage, withSession = true) {
  jest.mocked(getPosts).mockResolvedValue({ ok: true, data });
  const token = withSession ? 'tok' : undefined;
  await render(<CommunityPosts communityId="9" token={token} onExpired={onExpired} />);
  await screen.findByText(`PUBLICACIONES · ${data.total}`);
}

describe('HU-33 · Publicar en una comunidad', () => {
  test('test_PA_33_01_postsShowTextAndSong', async () => {
    await open(page([post({})]));
    expect(screen.getByText('Escuchad esta')).toBeTruthy();
    expect(screen.getByText('Luz de freno').props.accessibilityHint).toBe('/cancion/5');
    expect(screen.getByText('CANCIÓN · LOS FAROS')).toBeTruthy();
    expect(getPosts).toHaveBeenCalledWith('9', 'tok', 0);
  });

  test('test_PA_33_01_publishWithASongFromTheCatalog', async () => {
    jest.mocked(search).mockResolvedValue({
      ok: true,
      data: {
        query: 'luz',
        songs: [{ id: '5', title: 'Luz de freno', coverUrl: null, artists: [] }],
        albums: [],
        artists: [],
        users: [],
        communities: [],
      },
    } as never);
    jest.mocked(createPost).mockResolvedValue({ ok: true, data: { id: '4' } });
    await open(page([]));
    expect(screen.getByText(/Sé el primero en compartir algo/)).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Nueva publicación'), 'Para conducir');
    await fireEvent.press(screen.getByLabelText('+ Canción o álbum'));
    await fireEvent.changeText(screen.getByLabelText('Buscar canción o álbum'), 'luz');
    await fireEvent.press(await screen.findByLabelText('Elegir Luz de freno'));
    expect(screen.getByText('CANCIÓN · Luz de freno')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Publicar'));

    expect(createPost).toHaveBeenCalledWith('tok', '9', {
      body: 'Para conducir',
      item: { kind: 'song', id: '5' },
    });
    await waitFor(() => expect(getPosts).toHaveBeenCalledTimes(2));
  });

  test('test_publish_empty_orApiError_isShown', async () => {
    jest
      .mocked(createPost)
      .mockResolvedValue(failure({ form: 'Únete a la comunidad para publicar.' }));
    await open(page([]));

    await fireEvent.press(screen.getByLabelText('Publicar'));
    expect(screen.getByText('Escribe un mensaje o elige una canción o un álbum.')).toBeTruthy();
    expect(createPost).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByLabelText('Nueva publicación'), 'Hola');
    await fireEvent.press(screen.getByLabelText('Publicar'));
    expect(await screen.findByText('Únete a la comunidad para publicar.')).toBeTruthy();
  });

  test('test_PA_33_03_notMemberOrVisitor_cannotPost_andPrivateIsHidden', async () => {
    await open(page([post({})], { canPost: false }), false);
    expect(screen.queryByLabelText('Nueva publicación')).toBeNull();
    expect(screen.queryByLabelText('Denunciar la publicación de @bea')).toBeNull();
    await screen.unmount();

    jest
      .mocked(getPosts)
      .mockResolvedValue(
        failure({ form: 'Solo sus miembros ven las publicaciones de una comunidad privada.' }),
      );
    await render(<CommunityPosts communityId="9" token="tok" onExpired={onExpired} />);
    expect(
      await screen.findByText('Solo sus miembros ven las publicaciones de una comunidad privada.'),
    ).toBeTruthy();
  });

  test('test_PA_33_02_deleteMyPost_asksFirst', async () => {
    jest.mocked(deletePost).mockResolvedValue({ ok: true, data: { deleted: true } });
    await open(page([post({ isMine: true })]));
    expect(screen.queryByLabelText('Denunciar la publicación de @bea')).toBeNull();

    await fireEvent.press(screen.getByLabelText('Eliminar la publicación de @bea'));
    expect(screen.getByText(/¿Eliminar tu publicación\?/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Sí, eliminar'));

    expect(deletePost).toHaveBeenCalledWith('tok', '9', '3');
    await waitFor(() => expect(getPosts).toHaveBeenCalledTimes(2));
  });
});

describe('HU-38 · Denunciar y HU-39 · Moderar', () => {
  test('test_PA_38_01_report_withAReason_thenItIsInReview', async () => {
    jest.mocked(reportPost).mockResolvedValue({ ok: true, data: { status: 'pending' } });
    await open(page([post({})]));

    await fireEvent.press(screen.getByLabelText('Denunciar la publicación de @bea'));
    await fireEvent.press(screen.getByLabelText('Enviar denuncia'));
    expect(screen.getByText('Elige el motivo de la denuncia.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: 'Otro motivo' }));
    await fireEvent.press(screen.getByLabelText('Enviar denuncia'));
    expect(screen.getByText('Cuéntanos el motivo en el comentario.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: 'Spam' }));
    await fireEvent.press(screen.getByLabelText('Enviar denuncia'));

    expect(reportPost).toHaveBeenCalledWith('tok', '9', '3', { reason: 'spam', comment: '' });
    expect(await screen.findByText('DENUNCIADA · EN REVISIÓN')).toBeTruthy();
  });

  test('test_PA_38_02_alreadyReported_saysItIsInReview', async () => {
    await open(page([post({ reported: true })]));
    expect(screen.getByText('DENUNCIADA · EN REVISIÓN')).toBeTruthy();
    expect(screen.queryByLabelText('Denunciar la publicación de @bea')).toBeNull();
    await screen.unmount();

    jest
      .mocked(reportPost)
      .mockResolvedValue(
        failure({ form: 'Ya has denunciado esta publicación. Está en revisión.' }),
      );
    await open(page([post({})]));
    await fireEvent.press(screen.getByLabelText('Denunciar la publicación de @bea'));
    await fireEvent.press(screen.getByRole('radio', { name: 'Ofensiva' }));
    await fireEvent.press(screen.getByLabelText('Enviar denuncia'));
    expect(await screen.findByText('DENUNCIADA · EN REVISIÓN')).toBeTruthy();
  });

  test('test_PA_39_01_02_03_admin_seesReports_removesOrRejects', async () => {
    jest.mocked(getPostReports).mockResolvedValue({
      ok: true,
      data: {
        items: [
          {
            id: '4',
            reason: 'offensive',
            comment: null,
            createdAt: '',
            reporter: 'carla',
            postId: '3',
            body: 'Insultos',
            author: 'bea',
            itemTitle: null,
          },
        ],
      },
    });
    jest.mocked(resolvePostReport).mockResolvedValue({ ok: true, data: { status: 'accepted' } });
    await open(page([post({})], { canModerate: true }));

    expect(await screen.findByText('DENUNCIAS PENDIENTES · 1')).toBeTruthy();
    expect(screen.getByText('«Insultos» · de @bea')).toBeTruthy();
    expect(screen.getByText('MOTIVO: OFENSIVA · DENUNCIADA POR @CARLA')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Eliminar la publicación denunciada de @bea'));
    await waitFor(() => expect(resolvePostReport).toHaveBeenCalledWith('tok', '9', '4', true));
    await fireEvent.press(screen.getByLabelText('Rechazar la denuncia contra @bea'));
    await waitFor(() => expect(resolvePostReport).toHaveBeenCalledWith('tok', '9', '4', false));
    // Como administrador también puede quitar cualquier publicación.
    expect(screen.getByLabelText('Eliminar la publicación de @bea')).toBeTruthy();
  });

  test('test_adminDeletesOthersPost_andErrorsAreShown', async () => {
    jest
      .mocked(deletePost)
      .mockResolvedValue(failure({ form: 'Solo puedes eliminar tus publicaciones.' }));
    await open(page([post({})], { canModerate: true }));

    await fireEvent.press(screen.getByLabelText('Eliminar la publicación de @bea'));
    expect(screen.getByText('¿Eliminar la publicación de @bea? Recibirá un aviso.')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Sí, eliminar'));
    expect(await screen.findByText('Solo puedes eliminar tus publicaciones.')).toBeTruthy();
  });
});
