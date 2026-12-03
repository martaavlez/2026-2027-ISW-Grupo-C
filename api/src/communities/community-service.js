// HU-14 · Crear una comunidad (PA-14-01 y PA-14-02), HU-29 · Editarla y HU-51 · Eliminarla.
// Quien actúa sale siempre del token.
const { detectImageType } = require('../account/account-service');
const { UnauthorizedError } = require('../auth/auth-errors');
const { parseId, safeImageUrl } = require('../catalog/catalog-service');
const { ConflictError, NotFoundError, ValidationError } = require('../errors');
const { parseOffset } = require('../favorites/favorite-service');
const { MESSAGES, parseCommunityChanges, parseNewCommunity } = require('./community-rules');
const { entryOf } = require('./membership-service');

const IMAGE_MAX_BYTES = 1024 * 1024;
const PAGE_SIZE = 24;
const LOGIN_TO_CREATE = 'Inicia sesión para crear una comunidad.';
const LOGIN_REQUIRED = 'Inicia sesión para continuar.';
const UNAVAILABLE = 'Esta comunidad no existe.';
const NOT_ADMIN = 'Solo los administradores de la comunidad pueden cambiar su imagen.';
const ONLY_ADMINS = 'Solo los administradores de la comunidad pueden hacerlo.';
const IMAGE_MESSAGES = {
  tooBig: 'La imagen puede ocupar como máximo 1 MB.',
  invalid: 'Elige una imagen JPEG, PNG o WebP.',
};

const withImage = (community) => ({ ...community, imageUrl: safeImageUrl(community.imageUrl) });

function communityId(raw) {
  try {
    return parseId(raw);
  } catch {
    throw new NotFoundError(UNAVAILABLE);
  }
}

function createCommunityService({ communities }) {
  /** PA-14-01: se crea y quien la crea es su administrador. PA-14-02: el nombre no se repite. */
  async function create(viewerId, body) {
    if (!viewerId) throw new UnauthorizedError(LOGIN_TO_CREATE);
    const community = parseNewCommunity(body);
    const id = await communities.create(viewerId, community);
    if (!id) throw new ConflictError({ name: MESSAGES.nameTaken });
    return { id };
  }

  /**
   * La comunidad, con lo que quien mira puede hacer para entrar (HU-30 y HU-52) y, si es
   * administrador, cuántas solicitudes tiene pendientes (HU-54).
   */
  async function get(viewerId, rawId) {
    const community = await communities.find(communityId(rawId), viewerId);
    if (!community) throw new NotFoundError(UNAVAILABLE);
    const { creatorUsername, requestPending, invitationId, expulsions, pendingRequests, ...rest } =
      community;
    const isAdmin = rest.myRole === 'admin' || rest.myRole === 'main_admin';
    return {
      ...withImage(rest),
      creator: creatorUsername ? { username: creatorUsername } : null,
      entry: viewerId
        ? entryOf({
            access: rest.access,
            role: rest.myRole,
            requestPending,
            invitationId,
            expulsions,
          })
        : null,
      // HU-31: si tiene una invitación pendiente, para aceptarla o rechazarla desde aquí.
      invitationId: invitationId ?? null,
      pendingRequests: isAdmin ? (pendingRequests ?? 0) : null,
    };
  }

  async function list(viewerId, rawOffset) {
    const offset = parseOffset(rawOffset);
    const page = await communities.list(viewerId, { limit: PAGE_SIZE, offset });
    return { ...page, offset, pageSize: PAGE_SIZE, items: page.items.map(withImage) };
  }

  async function listMine(viewerId) {
    if (!viewerId) throw new UnauthorizedError(LOGIN_REQUIRED);
    return { items: (await communities.findMine(viewerId)).map(withImage) };
  }

  /** La imagen de PA-14-01: solo la cambian sus administradores (RN-13). */
  async function updateImage(viewerId, rawId, data) {
    if (!viewerId) throw new UnauthorizedError(LOGIN_REQUIRED);
    const id = communityId(rawId);
    if (!(await communities.isAdmin(id, viewerId))) {
      if (!(await communities.find(id, viewerId))) throw new NotFoundError(UNAVAILABLE);
      throw new ValidationError({ form: NOT_ADMIN });
    }
    if (Buffer.isBuffer(data) && data.length > IMAGE_MAX_BYTES) {
      throw new ValidationError({ image: IMAGE_MESSAGES.tooBig });
    }
    const type = detectImageType(data);
    if (!type) throw new ValidationError({ image: IMAGE_MESSAGES.invalid });
    return { imageUrl: await communities.saveImage(id, { data, type }) };
  }

  async function getImage(rawId) {
    let id;
    try {
      id = parseId(rawId);
    } catch {
      throw new NotFoundError('No hay imagen.');
    }
    const image = await communities.findImage(id);
    if (!image) throw new NotFoundError('No hay imagen.');
    return image;
  }

  /** Si no es administrador: 404 si la comunidad no existe y 400 si existe (RN-13, PA-29-02). */
  async function notAdmin(id, viewerId) {
    if (!(await communities.find(id, viewerId))) throw new NotFoundError(UNAVAILABLE);
    throw new ValidationError({ form: ONLY_ADMINS });
  }

  /** HU-29 · PA-29-01: cambia su información; el nombre sigue sin poder repetirse (RN-16). */
  async function update(viewerId, rawId, body) {
    if (!viewerId) throw new UnauthorizedError(LOGIN_REQUIRED);
    const id = communityId(rawId);
    const changes = parseCommunityChanges(body);
    const result = await communities.update(id, viewerId, changes);
    if (result === null) await notAdmin(id, viewerId);
    if (result === 'nameTaken') throw new ConflictError({ name: MESSAGES.nameTaken });
    return get(viewerId, id);
  }

  /** HU-51 · PA-51-01: la elimina con sus publicaciones y avisa a sus miembros. */
  async function remove(viewerId, rawId) {
    if (!viewerId) throw new UnauthorizedError(LOGIN_REQUIRED);
    const id = communityId(rawId);
    if (!(await communities.remove(id, viewerId))) await notAdmin(id, viewerId);
    return { deleted: true };
  }

  return { create, get, list, listMine, updateImage, getImage, update, remove };
}

module.exports = { createCommunityService, IMAGE_MESSAGES };
