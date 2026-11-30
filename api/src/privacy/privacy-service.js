// HU-43 · Configurar la privacidad de mi cuenta (PA-43-01 a 03). Quien la cambia sale siempre
// del token.
const { UnauthorizedError } = require('../auth/auth-errors');
const { NotFoundError, ValidationError } = require('../errors');

const LEVELS = ['public', 'friends', 'private'];
const LOGIN_REQUIRED = 'Inicia sesión para configurar tu privacidad.';
const ACCOUNT_UNAVAILABLE = 'Esta cuenta ya no está disponible.';
const MESSAGES = {
  level: 'Elige público, solo amigos o privado.',
  nothingToChange: 'No hay nada que cambiar.',
};
const FIELDS = ['defaultContentPrivacy', 'favoritesVisibility'];

/** Solo los dos ajustes conocidos, y cada uno con un nivel válido. */
function parseSettings(body = {}) {
  const errors = {};
  const settings = {};
  for (const field of FIELDS) {
    if (body[field] === undefined) continue;
    if (LEVELS.includes(body[field])) settings[field] = body[field];
    else errors[field] = MESSAGES.level;
  }
  if (Object.keys(errors).length > 0) throw new ValidationError(errors);
  if (Object.keys(settings).length === 0)
    throw new ValidationError({ form: MESSAGES.nothingToChange });
  return settings;
}

function createPrivacyService({ privacy }) {
  function requireViewer(viewerId) {
    if (!viewerId) throw new UnauthorizedError(LOGIN_REQUIRED);
  }

  async function get(viewerId) {
    requireViewer(viewerId);
    const settings = await privacy.find(viewerId);
    if (!settings) throw new NotFoundError(ACCOUNT_UNAVAILABLE);
    return settings;
  }

  /** PA-43-01 y 02: se aplica a lo que cree a partir de ahora y a quién ve sus favoritos. */
  async function update(viewerId, body) {
    requireViewer(viewerId);
    const settings = parseSettings(body);
    await get(viewerId);
    await privacy.save(viewerId, settings);
    return get(viewerId);
  }

  return { get, update };
}

module.exports = { createPrivacyService, parseSettings, MESSAGES, LOGIN_REQUIRED };
