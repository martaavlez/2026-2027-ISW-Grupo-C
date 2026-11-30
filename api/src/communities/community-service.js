// HU-14 · Crear una comunidad (PA-14-01 y PA-14-02). Quien la crea sale siempre del token.
const { detectImageType } = require('../account/account-service');
const { UnauthorizedError } = require('../auth/auth-errors');
const { parseId, safeImageUrl } = require('../catalog/catalog-service');
const { ConflictError, NotFoundError, ValidationError } = require('../errors');
const { parseOffset } = require('../favorites/favorite-service');
const { MESSAGES, parseNewCommunity } = require('./community-rules');

const IMAGE_MAX_BYTES = 1024 * 1024;
const PAGE_SIZE = 24;
const LOGIN_TO_CREATE = 'Inicia sesión para crear una comunidad.';
const LOGIN_REQUIRED = 'Inicia sesión para continuar.';
const UNAVAILABLE = 'Esta comunidad no existe.';
const NOT_ADMIN = 'Solo los administradores de la comunidad pueden cambiar su imagen.';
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

  async function get(viewerId, rawId) {
    const community = await communities.find(communityId(rawId), viewerId);
    if (!community) throw new NotFoundError(UNAVAILABLE);
    const { creatorUsername, ...rest } = community;
    return { ...withImage(rest), creator: creatorUsername ? { username: creatorUsername } : null };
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

  return { create, get, list, listMine, updateImage, getImage };
}

module.exports = { createCommunityService, IMAGE_MESSAGES };
