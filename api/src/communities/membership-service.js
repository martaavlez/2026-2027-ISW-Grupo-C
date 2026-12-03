// HU-30 · Unirse a una comunidad pública, HU-52 · Solicitar acceso a una privada, HU-54 · Responder
// las solicitudes y HU-53 · Abandonar una comunidad. Quien actúa sale siempre del token.
const { UnauthorizedError } = require('../auth/auth-errors');
const { parseId, safeImageUrl } = require('../catalog/catalog-service');
const { ConflictError, NotFoundError, ValidationError } = require('../errors');

const UNAVAILABLE = 'Esta comunidad no existe.';
const LOGIN_REQUIRED = 'Inicia sesión para continuar.';
const MESSAGES = {
  alreadyMember: 'Ya eres miembro de esta comunidad.',
  privateCommunity: 'Esta comunidad es privada: solicita el acceso a sus administradores.',
  mustRequest: 'Te expulsaron de esta comunidad: para volver, solicita el acceso.',
  publicCommunity: 'Esta comunidad es pública: puedes unirte directamente.',
  alreadyRequested: 'Ya has enviado una solicitud. Espera a que te respondan.',
  banned: 'Ya no puedes solicitar el acceso a esta comunidad.',
  onlyAdmins: 'Solo los administradores de la comunidad pueden hacerlo.',
  requestGone: 'Esa solicitud ya no está pendiente.',
  notMember: 'No eres miembro de esta comunidad.',
  lastAdmin:
    'Eres el único administrador: antes de irte, nombra a otro administrador o elimina la comunidad.',
};

// RN-17: con una expulsión puede volver a pedir el acceso; con dos, ya no.
const MAX_EXPULSIONS = 2;

function idOr404(raw, message = UNAVAILABLE) {
  try {
    return parseId(raw);
  } catch {
    throw new NotFoundError(message);
  }
}

/**
 * Cómo puede entrar quien mira, para el botón de la comunidad: 'join' (unirse), 'request'
 * (solicitar acceso), 'pending' (solicitud enviada), 'banned' (ya no puede) o null si ya es miembro.
 */
function entryOf({ access, role, requestPending, expulsions }) {
  if (role) return null;
  if (expulsions >= MAX_EXPULSIONS) return 'banned';
  if (requestPending) return 'pending';
  return access === 'public' && expulsions === 0 ? 'join' : 'request';
}

function createMembershipService({ memberships }) {
  function requireLogin(viewerId) {
    if (!viewerId) throw new UnauthorizedError(LOGIN_REQUIRED);
  }

  async function entryFor(id, viewerId) {
    const entry = await memberships.findEntry(id, viewerId);
    if (!entry) throw new NotFoundError(UNAVAILABLE);
    return entry;
  }

  async function requireAdmin(id, viewerId) {
    await entryFor(id, viewerId);
    if (!(await memberships.isAdmin(id, viewerId))) {
      throw new ValidationError({ form: MESSAGES.onlyAdmins });
    }
  }

  /** HU-30 · PA-30-01: en una comunidad pública pasa a ser miembro al momento (RN-17). */
  async function join(viewerId, rawId) {
    requireLogin(viewerId);
    const id = idOr404(rawId);
    const entry = await entryFor(id, viewerId);
    if (entry.role) throw new ConflictError({ form: MESSAGES.alreadyMember });
    const mode = entryOf(entry);
    if (mode === 'banned') throw new ValidationError({ form: MESSAGES.banned });
    if (mode !== 'join') {
      const message = entry.access === 'private' ? MESSAGES.privateCommunity : MESSAGES.mustRequest;
      throw new ValidationError({ form: message });
    }
    await memberships.join(id, viewerId);
    return { role: 'member' };
  }

  /**
   * HU-52 · PA-52-01: la solicitud llega a sus administradores. También para volver a una
   * comunidad de la que le expulsaron una vez (PA-32-02); con dos expulsiones, ya no (PA-32-03).
   */
  async function requestAccess(viewerId, rawId) {
    requireLogin(viewerId);
    const id = idOr404(rawId);
    const entry = await entryFor(id, viewerId);
    const mode = entryOf(entry);
    if (mode === null) throw new ConflictError({ form: MESSAGES.alreadyMember });
    if (mode === 'banned') throw new ValidationError({ form: MESSAGES.banned });
    if (mode === 'join') throw new ValidationError({ form: MESSAGES.publicCommunity });
    if (mode === 'pending' || !(await memberships.request(id, viewerId))) {
      throw new ConflictError({ form: MESSAGES.alreadyRequested });
    }
    return { entry: 'pending' };
  }

  /** HU-54 · Las solicitudes pendientes, solo para sus administradores. */
  async function listRequests(viewerId, rawId) {
    requireLogin(viewerId);
    const id = idOr404(rawId);
    await requireAdmin(id, viewerId);
    const items = await memberships.findPending(id);
    return { items: items.map((item) => ({ ...item, photoUrl: safeImageUrl(item.photoUrl) })) };
  }

  /** HU-54 · PA-54-01 y PA-54-02: la acepta o la rechaza, y quien la pidió recibe un aviso. */
  async function answer(viewerId, rawId, rawRequestId, accept) {
    requireLogin(viewerId);
    const id = idOr404(rawId);
    const requestId = idOr404(rawRequestId, MESSAGES.requestGone);
    await requireAdmin(id, viewerId);
    if (!(await memberships.answer(id, requestId, accept))) {
      throw new NotFoundError(MESSAGES.requestGone);
    }
    return { status: accept ? 'accepted' : 'rejected' };
  }

  /** HU-53 · PA-53-01 a PA-53-03: deja la comunidad, salvo que sea su único administrador. */
  async function leave(viewerId, rawId) {
    requireLogin(viewerId);
    const id = idOr404(rawId);
    await entryFor(id, viewerId);
    const result = await memberships.leave(id, viewerId);
    if (result === false) throw new ValidationError({ form: MESSAGES.notMember });
    if (result === 'lastAdmin') throw new ConflictError({ form: MESSAGES.lastAdmin });
    return { left: true };
  }

  return { join, requestAccess, listRequests, answer, leave };
}

module.exports = { createMembershipService, entryOf, MESSAGES };
