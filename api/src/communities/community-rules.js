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
  nothingToChange: 'No hay nada que cambiar.',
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

function checkName(value, errors) {
  const name = typeof value === 'string' ? value.trim() : '';
  if (!name) errors.name = MESSAGES.nameRequired;
  else if (length(name) > NAME_MAX) errors.name = MESSAGES.nameTooLong;
  else if (NAME_CONTROL.test(name)) errors.name = MESSAGES.nameInvalid;
  return name;
}

const checkDescription = (value, errors) =>
  checkText(
    value,
    {
      required: true,
      max: DESCRIPTION_MAX,
      requiredMessage: MESSAGES.descriptionRequired,
      tooLongMessage: MESSAGES.descriptionTooLong,
    },
    'description',
    errors,
  );

const checkRules = (value, errors) =>
  checkText(
    value,
    { required: false, max: RULES_MAX, tooLongMessage: MESSAGES.rulesTooLong },
    'rules',
    errors,
  );

/** HU-14 · PA-14-01: nombre, descripción, normas (opcional) y tipo de acceso. */
function parseNewCommunity(body = {}) {
  const errors = {};
  const name = checkName(body.name, errors);
  const description = checkDescription(body.description, errors);
  const rules = checkRules(body.rules, errors);
  if (!ACCESS.includes(body.access)) errors.access = MESSAGES.access;
  if (Object.keys(errors).length > 0) throw new ValidationError(errors);
  return { name, description, rules, access: body.access };
}

/**
 * HU-29 · PA-29-01: solo lo que llega cambia (nombre, descripción, normas o tipo de acceso), con
 * las mismas reglas que al crearla. Unas normas vacías se quitan.
 */
function parseCommunityChanges(body = {}) {
  const errors = {};
  const changes = {};
  if (body.name !== undefined) changes.name = checkName(body.name, errors);
  if (body.description !== undefined) {
    changes.description = checkDescription(body.description, errors);
  }
  if (body.rules !== undefined) changes.rules = checkRules(body.rules, errors);
  if (body.access !== undefined) {
    if (ACCESS.includes(body.access)) changes.access = body.access;
    else errors.access = MESSAGES.access;
  }
  if (Object.keys(errors).length > 0) throw new ValidationError(errors);
  if (Object.keys(changes).length === 0)
    throw new ValidationError({ form: MESSAGES.nothingToChange });
  return changes;
}

module.exports = { parseNewCommunity, parseCommunityChanges, MESSAGES };
