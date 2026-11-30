// RI-13 · Datos de una comunidad: nombre (único, RN-16), descripción, normas y tipo de acceso.
const { ValidationError } = require('../errors');

const NAME_MAX = 80;
const DESCRIPTION_MAX = 500;
const RULES_MAX = 2000;
const ACCESS = ['public', 'private'];
// eslint-disable-next-line no-control-regex
const NAME_CONTROL = /[\u0000-\u001F\u007F]/;
// eslint-disable-next-line no-control-regex
const TEXT_CONTROL = /[\u0000-\u0009\u000B-\u001F\u007F]/;

const MESSAGES = {
  nameRequired: 'Ponle un nombre a la comunidad.',
  nameTooLong: `El nombre puede tener como máximo ${NAME_MAX} caracteres.`,
  nameInvalid: 'El nombre tiene caracteres no válidos.',
  nameTaken: 'Ya existe una comunidad con ese nombre. Elige otro.',
  descriptionRequired: 'Cuenta de qué va la comunidad.',
  descriptionTooLong: `La descripción puede tener como máximo ${DESCRIPTION_MAX} caracteres.`,
  rulesTooLong: `Las normas pueden tener como máximo ${RULES_MAX} caracteres.`,
  textInvalid: 'El texto tiene caracteres no válidos.',
  access: 'Elige si la comunidad es pública o privada.',
};

const length = (text) => [...text].length;

function checkText(value, { required, max, requiredMessage, tooLongMessage }, field, errors) {
  if (value === undefined || value === null || value === '') {
    if (required) errors[field] = requiredMessage;
    return null;
  }
  if (typeof value !== 'string') {
    errors[field] = MESSAGES.textInvalid;
    return null;
  }
  const text = value.trim();
  if (!text) {
    if (required) errors[field] = requiredMessage;
    return null;
  }
  if (length(text) > max) errors[field] = tooLongMessage;
  else if (TEXT_CONTROL.test(text)) errors[field] = MESSAGES.textInvalid;
  return text;
}

/** HU-14 · PA-14-01: nombre, descripción, normas (opcional) y tipo de acceso. */
function parseNewCommunity(body = {}) {
  const errors = {};
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name) errors.name = MESSAGES.nameRequired;
  else if (length(name) > NAME_MAX) errors.name = MESSAGES.nameTooLong;
  else if (NAME_CONTROL.test(name)) errors.name = MESSAGES.nameInvalid;
  const description = checkText(
    body.description,
    {
      required: true,
      max: DESCRIPTION_MAX,
      requiredMessage: MESSAGES.descriptionRequired,
      tooLongMessage: MESSAGES.descriptionTooLong,
    },
    'description',
    errors,
  );
  const rules = checkText(
    body.rules,
    { required: false, max: RULES_MAX, tooLongMessage: MESSAGES.rulesTooLong },
    'rules',
    errors,
  );
  if (!ACCESS.includes(body.access)) errors.access = MESSAGES.access;
  if (Object.keys(errors).length > 0) throw new ValidationError(errors);
  return { name, description, rules, access: body.access };
}

module.exports = { parseNewCommunity, MESSAGES };
