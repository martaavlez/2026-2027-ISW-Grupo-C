// Panel del administrador de la plataforma (HU-13, HU-37, HU-40 y HU-57). Solo entra quien tiene
// el rol de administrador; quién actúa sale siempre del token.
const { UnauthorizedError } = require('../auth/auth-errors');
const { parseId } = require('../catalog/catalog-service');
const { ForbiddenError, NotFoundError, ValidationError } = require('../errors');

const KINDS = ['album', 'song', 'artist'];
const ALBUM_TYPES = ['album', 'ep', 'single'];
const REASON_MAX = 300;
const SEARCH_MAX = 50;
// eslint-disable-next-line no-control-regex -- se buscan justo los caracteres de control
const CONTROL = /[\u0000-\u001F\u007F]/;
// eslint-disable-next-line no-control-regex -- igual, pero dejando los saltos de línea
const CONTROL_EXCEPT_NEWLINE = /[\u0000-\u0009\u000B-\u001F\u007F]/;

const MESSAGES = {
  login: 'Inicia sesión como administrador.',
  forbidden: 'Esta sección es solo para la administración de la plataforma.',
  reportGone: 'Esa denuncia ya no está pendiente: puede que la haya resuelto otro administrador.',
  userNotFound: 'No existe ese usuario.',
  reasonMissing: 'Escribe el motivo de la suspensión.',
  reasonTooLong: `El motivo puede tener como mucho ${REASON_MAX} caracteres.`,
  itemNotFound: 'Ese elemento ya no está en el catálogo.',
  kindInvalid: 'El tipo de elemento no es válido.',
  titleMissing: 'El título no puede quedar vacío.',
  titleTooLong: 'El título puede tener como mucho 200 caracteres.',
  nameMissing: 'El nombre no puede quedar vacío.',
  nameTooLong: 'El nombre puede tener como mucho 150 caracteres.',
  typeInvalid: 'Elige si es un álbum, un EP o un single.',
  yearInvalid: 'El año tiene que estar entre 1800 y el año actual.',
  trackInvalid: 'El número de pista tiene que ser un número mayor que 0.',
  durationInvalid: 'La duración tiene que ser un número de segundos mayor que 0.',
  genreTooLong: 'El género puede tener como mucho 50 caracteres.',
  descriptionTooLong: 'La descripción puede tener como mucho 1000 caracteres.',
};

/** Texto obligatorio: sin espacios de sobra y sin caracteres de control. */
function requiredText(value, max, missing, tooLong) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) return { error: missing };
  if (text.length > max || CONTROL.test(text)) return { error: tooLong };
  return { value: text };
}

/** Texto opcional: vacío se guarda como null. */
function optionalText(value, max, tooLong, allowNewLines = false) {
  if (value === undefined || value === null || value === '') return { value: null };
  if (typeof value !== 'string') return { error: tooLong };
  const text = value.trim();
  const control = allowNewLines ? CONTROL_EXCEPT_NEWLINE : CONTROL;
  if (text.length > max || control.test(text)) return { error: tooLong };
  return { value: text || null };
}

/** Número entero opcional dentro de un rango (vacío = null). */
function optionalInteger(value, min, max, invalid) {
  if (value === undefined || value === null || value === '') return { value: null };
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max) return { error: invalid };
  return { value: number };
}

/**
 * HU-40 · Los datos que se pueden corregir de cada tipo, en el orden de la consulta. Devuelve la
 * lista de valores o lanza ValidationError con un mensaje por campo.
 */
function parseItemChanges(kind, body = {}, now = new Date()) {
  const fields = {};
  if (kind === 'album') {
    fields.title = requiredText(body.title, 200, MESSAGES.titleMissing, MESSAGES.titleTooLong);
    fields.type = ALBUM_TYPES.includes(body.type)
      ? { value: body.type }
      : { error: MESSAGES.typeInvalid };
    fields.releaseYear = optionalInteger(
      body.releaseYear,
      1800,
      now.getFullYear(),
      MESSAGES.yearInvalid,
    );
    fields.genre = optionalText(body.genre, 50, MESSAGES.genreTooLong);
  } else if (kind === 'song') {
    fields.title = requiredText(body.title, 200, MESSAGES.titleMissing, MESSAGES.titleTooLong);
    fields.trackNumber = optionalInteger(body.trackNumber, 1, 9999, MESSAGES.trackInvalid);
    const duration = optionalInteger(body.durationSeconds, 1, 86400, MESSAGES.durationInvalid);
    fields.durationSeconds =
      duration.value === null ? { error: MESSAGES.durationInvalid } : duration;
    fields.genre = optionalText(body.genre, 50, MESSAGES.genreTooLong);
  } else {
    fields.name = requiredText(body.name, 150, MESSAGES.nameMissing, MESSAGES.nameTooLong);
    fields.description = optionalText(body.description, 1000, MESSAGES.descriptionTooLong, true);
    fields.genre = optionalText(body.genre, 50, MESSAGES.genreTooLong);
  }
  const errors = Object.fromEntries(
    Object.entries(fields)
      .filter(([, field]) => field.error)
      .map(([name, field]) => [name, field.error]),
  );
  if (Object.keys(errors).length > 0) throw new ValidationError(errors);
  return Object.values(fields).map((field) => field.value);
}

function parseKind(kind) {
  if (!KINDS.includes(kind)) throw new ValidationError({ kind: MESSAGES.kindInvalid });
  return kind;
}

function createAdminService({ admin }) {
  /** Solo el administrador de la plataforma; si no, 401 (sin sesión) o 403. */
  async function requireAdmin(viewerId) {
    if (!viewerId) throw new UnauthorizedError(MESSAGES.login);
    if (!(await admin.isAdmin(viewerId))) throw new ForbiddenError(MESSAGES.forbidden);
    return viewerId;
  }

  async function summary(viewerId) {
    await requireAdmin(viewerId);
    return admin.findSummary();
  }

  /** PA-13-01: pendientes (por fecha) o resueltas (la última primero). */
  async function reports(viewerId, state) {
    await requireAdmin(viewerId);
    return { items: await admin.findReports(state === 'resolved' ? 'resolved' : 'pending') };
  }

  async function resolveReport(viewerId, rawId, decision) {
    const adminId = await requireAdmin(viewerId);
    const reportId = parseId(rawId);
    const result =
      decision === 'accept'
        ? await admin.acceptReport(reportId, adminId)
        : await admin.rejectReport(reportId, adminId);
    if (!result) throw new NotFoundError(MESSAGES.reportGone);
    return { status: decision === 'accept' ? 'accepted' : 'rejected', ...result };
  }

  async function users(viewerId, query = {}) {
    await requireAdmin(viewerId);
    const search = typeof query.q === 'string' ? query.q.trim().slice(0, SEARCH_MAX) : '';
    return { items: await admin.findUsers(search, query.suspended === 'true') };
  }

  /** PA-37-01: con motivo; deja de poder entrar y su contenido deja de verse. */
  async function suspend(viewerId, username, body = {}) {
    await requireAdmin(viewerId);
    const reason = requiredText(
      body.reason,
      REASON_MAX,
      MESSAGES.reasonMissing,
      MESSAGES.reasonTooLong,
    );
    if (reason.error) throw new ValidationError({ reason: reason.error });
    const user = await admin.suspend(username, reason.value);
    if (!user) throw new NotFoundError(MESSAGES.userNotFound);
    return user;
  }

  /** PA-37-02: vuelve a poder entrar y su contenido vuelve a verse. */
  async function lift(viewerId, username) {
    await requireAdmin(viewerId);
    const user = await admin.lift(username);
    if (!user) throw new NotFoundError(MESSAGES.userNotFound);
    return user;
  }

  /** PA-40-01 */
  async function updateItem(viewerId, rawKind, rawId, body) {
    await requireAdmin(viewerId);
    const kind = parseKind(rawKind);
    const id = parseId(rawId);
    const updated = await admin.updateItem(kind, id, parseItemChanges(kind, body));
    if (!updated) throw new NotFoundError(MESSAGES.itemNotFound);
    return { updated: true };
  }

  async function impact(viewerId, rawKind, rawId) {
    await requireAdmin(viewerId);
    const found = await admin.findImpact(parseKind(rawKind), parseId(rawId));
    if (!found) throw new NotFoundError(MESSAGES.itemNotFound);
    return found;
  }

  /** PA-57-01 y PA-57-02 */
  async function removeItem(viewerId, rawKind, rawId) {
    const adminId = await requireAdmin(viewerId);
    const removed = await admin.removeItem(parseKind(rawKind), parseId(rawId), adminId);
    if (!removed) throw new NotFoundError(MESSAGES.itemNotFound);
    return { removed: true };
  }

  async function exclusions(viewerId) {
    await requireAdmin(viewerId);
    return { items: await admin.findExclusions() };
  }

  async function imports(viewerId) {
    await requireAdmin(viewerId);
    return { items: await admin.findImports() };
  }

  return {
    summary,
    reports,
    resolveReport,
    users,
    suspend,
    lift,
    updateItem,
    impact,
    removeItem,
    exclusions,
    imports,
  };
}

module.exports = { createAdminService, parseItemChanges, MESSAGES };
