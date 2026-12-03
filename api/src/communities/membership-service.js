// HU-30 · Unirse a una comunidad pública, HU-52 · Solicitar acceso a una privada, HU-54 · Responder
// las solicitudes, HU-53 · Abandonar una comunidad, HU-31 · Invitar, HU-55 · Nombrar administrador
// y HU-32 · Expulsar a un miembro. Quien actúa sale siempre del token.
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
  membersHidden: 'Solo sus miembros ven quién está en una comunidad privada.',
  userUnavailable: 'Ese usuario no existe.',
  inviteMember: 'Ya es miembro de la comunidad.',
  invitePending: 'Ya tiene una invitación o una solicitud pendiente.',
  invitationGone: 'Esa invitación ya no está pendiente.',
  notAMember: 'Esa persona no es miembro de la comunidad.',
  mainAdmin: 'Nadie puede expulsar al creador de la comunidad ni quitarle el rol de administrador.',
  onlyMainAdmin:
    'Solo el administrador principal puede quitar el rol o expulsar a otro administrador.',
  self: 'No puedes hacerlo contigo.',
  reasonRequired: 'Indica el motivo de la expulsión.',
  reasonTooLong: 'El motivo puede tener como máximo 300 caracteres.',
  reasonInvalid: 'El motivo tiene caracteres no válidos.',
};

const USERNAME_PATTERN = /^[A-Za-z0-9._]{3,30}$/;
const REASON_MAX = 300;
// eslint-disable-next-line no-control-regex
const REASON_CONTROL = /[\u0000-\u0009\u000B-\u001F\u007F]/;

/** HU-32 · PA-32-01: el motivo es obligatorio y se guarda como texto. */
function parseReason(value) {
  const reason = typeof value === 'string' ? value.trim() : '';
  if (!reason) throw new ValidationError({ reason: MESSAGES.reasonRequired });
  if ([...reason].length > REASON_MAX)
    throw new ValidationError({ reason: MESSAGES.reasonTooLong });
  if (REASON_CONTROL.test(reason)) throw new ValidationError({ reason: MESSAGES.reasonInvalid });
  return reason;
}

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
 * Cómo puede entrar quien mira, para el botón de la comunidad: 'invited' (tiene una invitación),
 * 'join' (unirse), 'request' (solicitar acceso), 'pending' (solicitud enviada), 'banned' (ya no
 * puede) o null si ya es miembro.
 */
function entryOf({ access, role, requestPending, invitationId, expulsions }) {
  if (role) return null;
  if (invitationId) return 'invited';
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
    if (mode === 'invited') return answerInvitation(viewerId, entry.invitationId, true);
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
    if (mode === 'invited') return answerInvitation(viewerId, entry.invitationId, true);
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

  /** Los miembros con su rol. En una privada, solo los ven sus miembros (RN-17). */
  async function listMembers(viewerId, rawId) {
    const id = idOr404(rawId);
    const entry = await entryFor(id, viewerId ?? null);
    if (entry.access === 'private' && !entry.role) {
      throw new ValidationError({ form: MESSAGES.membersHidden });
    }
    const items = await memberships.findMembers(id);
    return { items: items.map((item) => ({ ...item, photoUrl: safeImageUrl(item.photoUrl) })) };
  }

  async function targetUser(rawUsername, viewerId) {
    if (typeof rawUsername !== 'string' || !USERNAME_PATTERN.test(rawUsername)) {
      throw new NotFoundError(MESSAGES.userUnavailable);
    }
    const userId = await memberships.findUserId(rawUsername, viewerId);
    if (!userId) throw new NotFoundError(MESSAGES.userUnavailable);
    return userId;
  }

  /** HU-31 · PA-31-01: el invitado recibe una invitación que puede aceptar o rechazar. */
  async function invite(viewerId, rawId, body = {}) {
    requireLogin(viewerId);
    const id = idOr404(rawId);
    await requireAdmin(id, viewerId);
    const userId = await targetUser(body.username, viewerId);
    const result = await memberships.invite(id, userId);
    if (result === 'member') throw new ConflictError({ username: MESSAGES.inviteMember });
    if (result === 'pending') throw new ConflictError({ username: MESSAGES.invitePending });
    return { invited: true };
  }

  async function listMyInvitations(viewerId) {
    requireLogin(viewerId);
    const items = await memberships.findMyInvitations(viewerId);
    return { items: items.map((item) => ({ ...item, imageUrl: safeImageUrl(item.imageUrl) })) };
  }

  /** PA-31-01 · Acepta (pasa a ser miembro) o rechaza la invitación. */
  async function answerInvitation(viewerId, rawInvitationId, accept) {
    requireLogin(viewerId);
    const invitationId = idOr404(rawInvitationId, MESSAGES.invitationGone);
    const communityId = await memberships.answerInvitation(invitationId, viewerId, accept);
    if (!communityId) throw new NotFoundError(MESSAGES.invitationGone);
    return accept ? { role: 'member', communityId } : { status: 'rejected', communityId };
  }

  /**
   * Comprueba quién actúa sobre quién: administrador de la comunidad, nunca sobre sí mismo, y sobre
   * otro administrador solo el principal (RN-24). Devuelve el id del miembro.
   */
  async function managedMember(viewerId, id, rawUsername) {
    await requireAdmin(id, viewerId);
    // Aquí no cuentan los bloqueos: un administrador puede gestionar a un miembro que ha bloqueado.
    const userId = await targetUser(rawUsername, null);
    if (userId === viewerId) throw new ValidationError({ form: MESSAGES.self });
    const [myRole, theirRole] = await Promise.all([
      memberships.findRole(id, viewerId),
      memberships.findRole(id, userId),
    ]);
    if (!theirRole) throw new NotFoundError(MESSAGES.notAMember);
    if (theirRole === 'main_admin') throw new ValidationError({ form: MESSAGES.mainAdmin });
    return { userId, myRole, theirRole };
  }

  /**
   * HU-55 · PA-55-01: un administrador nombra administrador a un miembro. Quitar el rol a otro
   * administrador solo puede el principal; al creador, nadie (RN-24).
   */
  async function setAdmin(viewerId, rawId, rawUsername, makeAdmin) {
    requireLogin(viewerId);
    const id = idOr404(rawId);
    const { userId, myRole } = await managedMember(viewerId, id, rawUsername);
    if (!makeAdmin && myRole !== 'main_admin') {
      throw new ValidationError({ form: MESSAGES.onlyMainAdmin });
    }
    const result = await memberships.setRole(id, userId, makeAdmin ? 'admin' : 'member');
    if (result === 'notMember') throw new NotFoundError(MESSAGES.notAMember);
    if (result === 'mainAdmin') throw new ValidationError({ form: MESSAGES.mainAdmin });
    return { role: makeAdmin ? 'admin' : 'member' };
  }

  /**
   * HU-32 · PA-32-01: lo expulsa indicando el motivo y recibe un aviso. Puede volver a solicitar el
   * acceso una vez (PA-32-02); tras la segunda expulsión, ya no (PA-32-03). Al creador, nadie
   * (PA-32-04), y a otro administrador solo el principal.
   */
  async function expel(viewerId, rawId, rawUsername, body = {}) {
    requireLogin(viewerId);
    const id = idOr404(rawId);
    const reason = parseReason(body.reason);
    const { userId, myRole, theirRole } = await managedMember(viewerId, id, rawUsername);
    if (theirRole === 'admin' && myRole !== 'main_admin') {
      throw new ValidationError({ form: MESSAGES.onlyMainAdmin });
    }
    const result = await memberships.expel(id, userId, { expelledBy: viewerId, reason });
    if (result === 'notMember') throw new NotFoundError(MESSAGES.notAMember);
    if (result === 'mainAdmin') throw new ValidationError({ form: MESSAGES.mainAdmin });
    return { expelled: true };
  }

  return {
    join,
    requestAccess,
    listRequests,
    answer,
    leave,
    listMembers,
    invite,
    listMyInvitations,
    answerInvitation,
    setAdmin,
    expel,
  };
}

module.exports = { createMembershipService, entryOf, parseReason, MESSAGES };
