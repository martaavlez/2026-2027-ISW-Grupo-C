// HU-36 · Denunciar una reseña (PA-36-01 y PA-36-02). Quien denuncia sale siempre del token.
const { UnauthorizedError } = require('../auth/auth-errors');
const { parseId } = require('../catalog/catalog-service');
const { ConflictError, NotFoundError, ValidationError } = require('../errors');

const REASONS = ['offensive', 'spam', 'inappropriate', 'other'];
const COMMENT_MAX = 300;
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0009\u000B-\u001F\u007F]/;

const MESSAGES = {
  login: 'Inicia sesión para denunciar una reseña.',
  unavailable: 'Esta reseña no está disponible.',
  own: 'No puedes denunciar tu propia reseña.',
  already: 'Ya has denunciado esta reseña. Está en revisión.',
  reason: 'Elige el motivo de la denuncia.',
  commentRequired: 'Cuéntanos el motivo en el comentario.',
  commentTooLong: `El comentario puede tener como máximo ${COMMENT_MAX} caracteres.`,
  commentInvalid: 'El comentario tiene caracteres no válidos.',
};

/** El motivo es obligatorio; con «Otro», también el comentario (RI-15). */
function parseReport(body = {}) {
  const errors = {};
  const reason = REASONS.includes(body.reason) ? body.reason : null;
  if (!reason) errors.reason = MESSAGES.reason;
  let comment = null;
  if (body.comment !== undefined && body.comment !== null) {
    if (typeof body.comment !== 'string') errors.comment = MESSAGES.commentInvalid;
    else {
      comment = body.comment.trim() || null;
      if (comment && [...comment].length > COMMENT_MAX) errors.comment = MESSAGES.commentTooLong;
      else if (comment && CONTROL.test(comment)) errors.comment = MESSAGES.commentInvalid;
    }
  }
  if (reason === 'other' && !comment && !errors.comment) errors.comment = MESSAGES.commentRequired;
  if (Object.keys(errors).length > 0) throw new ValidationError(errors);
  return { reason, comment };
}

function createReportService({ reports }) {
  async function reportReview(viewerId, rawReviewId, body) {
    if (!viewerId) throw new UnauthorizedError(MESSAGES.login);
    let reviewId;
    try {
      reviewId = parseId(rawReviewId);
    } catch {
      throw new NotFoundError(MESSAGES.unavailable);
    }
    const report = parseReport(body);
    const review = await reports.findReportableReview(reviewId, viewerId);
    if (!review) throw new NotFoundError(MESSAGES.unavailable);
    if (review.authorId === viewerId) throw new ValidationError({ form: MESSAGES.own });
    const created = await reports.createReviewReport(viewerId, reviewId, report);
    if (!created) throw new ConflictError({ form: MESSAGES.already });
    // PA-36-01: queda pendiente de revisión por el administrador (HU-13).
    return { status: created.status };
  }

  return { reportReview };
}

module.exports = { createReportService, parseReport, MESSAGES };
