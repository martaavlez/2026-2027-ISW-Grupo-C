// HU-33 · Publicar en una comunidad, HU-38 · Denunciar una publicación y HU-39 · Moderar las
// publicaciones de una comunidad. Quien actúa sale siempre del token.
const { UnauthorizedError } = require('../auth/auth-errors');
const { parseId, safeImageUrl } = require('../catalog/catalog-service');
const { ConflictError, NotFoundError, ValidationError } = require('../errors');
const { parseOffset } = require('../favorites/favorite-service');
const { parseReport } = require('../reports/report-service');

const PAGE_SIZE = 20;
const BODY_MAX = 1000;
// eslint-disable-next-line no-control-regex
const BODY_CONTROL = /[\u0000-\u0009\u000B-\u001F\u007F]/;
const KINDS = ['song', 'album'];

const MESSAGES = {
  login: 'Inicia sesión para continuar.',
  unavailable: 'Esta comunidad no existe.',
  postUnavailable: 'Esa publicación ya no está.',
  privatePosts: 'Solo sus miembros ven las publicaciones de una comunidad privada.',
  membersOnly: 'Únete a la comunidad para publicar.',
  empty: 'Escribe un mensaje o elige una canción o un álbum.',
  bodyTooLong: `El mensaje puede tener como máximo ${BODY_MAX} caracteres.`,
  bodyInvalid: 'El mensaje tiene caracteres no válidos.',
  item: 'Esa canción o ese álbum no existe.',
  notYours: 'Solo puedes eliminar tus publicaciones.',
  ownPost: 'No puedes denunciar tu propia publicación.',
  alreadyReported: 'Ya has denunciado esta publicación. Está en revisión.',
  onlyAdmins: 'Solo los administradores de la comunidad pueden hacerlo.',
  reportGone: 'Esa denuncia ya no está pendiente.',
};

const isAdmin = (role) => role === 'admin' || role === 'main_admin';

function idOr404(raw, message) {
  try {
    return parseId(raw);
  } catch {
    throw new NotFoundError(message);
  }
}

/** HU-33 · Un mensaje (hasta 1000 caracteres), una canción o un álbum, o las dos cosas. */
function parsePost(body = {}) {
  const text = typeof body.body === 'string' ? body.body.trim() : '';
  if (body.body !== undefined && body.body !== null && typeof body.body !== 'string') {
    throw new ValidationError({ body: MESSAGES.bodyInvalid });
  }
  if ([...text].length > BODY_MAX) throw new ValidationError({ body: MESSAGES.bodyTooLong });
  if (BODY_CONTROL.test(text)) throw new ValidationError({ body: MESSAGES.bodyInvalid });
  let kind = null;
  let itemId = null;
  if (body.kind !== undefined || body.itemId !== undefined) {
    if (!KINDS.includes(body.kind)) throw new ValidationError({ item: MESSAGES.item });
    itemId = idOr404(body.itemId, MESSAGES.item);
    kind = body.kind;
  }
  if (!text && !kind) throw new ValidationError({ body: MESSAGES.empty });
  return { body: text || null, kind, itemId };
}

function createPostService({ posts }) {
  function requireLogin(viewerId) {
    if (!viewerId) throw new UnauthorizedError(MESSAGES.login);
  }

  async function accessFor(communityId, viewerId) {
    const access = await posts.findAccess(communityId, viewerId);
    if (!access) throw new NotFoundError(MESSAGES.unavailable);
    return access;
  }

  /** PA-33-01 y PA-33-03: en una privada, solo sus miembros ven las publicaciones (RN-17). */
  async function list(viewerId, rawId, rawOffset) {
    const id = idOr404(rawId, MESSAGES.unavailable);
    const offset = parseOffset(rawOffset);
    const access = await accessFor(id, viewerId);
    if (access.access === 'private' && !access.role) {
      throw new ValidationError({ form: MESSAGES.privatePosts });
    }
    const page = await posts.findPosts(id, viewerId, { limit: PAGE_SIZE, offset });
    return {
      ...page,
      offset,
      pageSize: PAGE_SIZE,
      canPost: Boolean(access.role),
      canModerate: isAdmin(access.role),
      items: page.items.map((post) => ({
        ...post,
        author: { ...post.author, photoUrl: safeImageUrl(post.author.photoUrl) },
        item: post.item ? { ...post.item, coverUrl: safeImageUrl(post.item.coverUrl) } : null,
      })),
    };
  }

  /** HU-33 · PA-33-01: publica un mensaje, con una canción o un álbum si quiere. Solo miembros. */
  async function create(viewerId, rawId, body) {
    requireLogin(viewerId);
    const id = idOr404(rawId, MESSAGES.unavailable);
    const post = parsePost(body);
    const access = await accessFor(id, viewerId);
    if (!access.role) throw new ValidationError({ form: MESSAGES.membersOnly });
    if (post.kind && !(await posts.itemExists(post.kind, post.itemId))) {
      throw new NotFoundError(MESSAGES.item);
    }
    return { id: await posts.create(id, viewerId, post) };
  }

  /**
   * PA-33-02: su autor la elimina y deja de verse. Un administrador también puede quitar la de
   * otro miembro, y su autor recibe un aviso (PA-39-02).
   */
  async function remove(viewerId, rawId, rawPostId) {
    requireLogin(viewerId);
    const id = idOr404(rawId, MESSAGES.unavailable);
    const postId = idOr404(rawPostId, MESSAGES.postUnavailable);
    const access = await accessFor(id, viewerId);
    const post = await posts.findPost(id, postId);
    if (!post) throw new NotFoundError(MESSAGES.postUnavailable);
    const mine = post.authorId === viewerId;
    if (!mine && !isAdmin(access.role)) throw new ValidationError({ form: MESSAGES.notYours });
    await posts.remove(id, postId, { notifyAuthorId: mine ? null : post.authorId });
    return { deleted: true };
  }

  /**
   * HU-38 · PA-38-01: la denuncia con un motivo y llega a sus administradores. PA-38-02: dos veces
   * no; ya está en revisión (RN-18).
   */
  async function report(viewerId, rawId, rawPostId, body) {
    requireLogin(viewerId);
    const id = idOr404(rawId, MESSAGES.unavailable);
    const postId = idOr404(rawPostId, MESSAGES.postUnavailable);
    const parsed = parseReport(body);
    const access = await accessFor(id, viewerId);
    if (access.access === 'private' && !access.role) {
      throw new NotFoundError(MESSAGES.postUnavailable);
    }
    const post = await posts.findPost(id, postId);
    if (!post) throw new NotFoundError(MESSAGES.postUnavailable);
    if (post.authorId === viewerId) throw new ValidationError({ form: MESSAGES.ownPost });
    if (!(await posts.report(id, postId, viewerId, parsed))) {
      throw new ConflictError({ form: MESSAGES.alreadyReported });
    }
    return { status: 'pending' };
  }

  async function requireAdmin(id, viewerId) {
    const access = await accessFor(id, viewerId);
    if (!isAdmin(access.role)) throw new ValidationError({ form: MESSAGES.onlyAdmins });
  }

  /** HU-39 · PA-39-01: las denuncias pendientes, con la publicación y su motivo. */
  async function listReports(viewerId, rawId) {
    requireLogin(viewerId);
    const id = idOr404(rawId, MESSAGES.unavailable);
    await requireAdmin(id, viewerId);
    return { items: await posts.findPendingReports(id) };
  }

  /** HU-39 · PA-39-02 (eliminar la publicación) y PA-39-03 (rechazar la denuncia). */
  async function resolve(viewerId, rawId, rawReportId, accept) {
    requireLogin(viewerId);
    const id = idOr404(rawId, MESSAGES.unavailable);
    const reportId = idOr404(rawReportId, MESSAGES.reportGone);
    await requireAdmin(id, viewerId);
    if (!(await posts.resolve(id, reportId, viewerId, accept))) {
      throw new NotFoundError(MESSAGES.reportGone);
    }
    return { status: accept ? 'accepted' : 'rejected' };
  }

  return { list, create, remove, report, listReports, resolve };
}

module.exports = { createPostService, parsePost, MESSAGES, PAGE_SIZE };
