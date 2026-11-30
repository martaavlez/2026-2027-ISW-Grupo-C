// HU-36 · Denunciar una reseña (RI-15, RN-18). Consultas fijas con parámetros; $2 es siempre
// quien denuncia, que sale del token.
const { VISIBLE_TO_VIEWER } = require('../reviews/review-repository');

// La reseña tiene que tener texto y verla quien denuncia (RN-08 y RN-12). Su autor no cuenta.
const FIND_REPORTABLE = `
  SELECT r.id::text AS id, r.author_id::text AS "authorId"
    FROM reviews r JOIN users u ON u.id = r.author_id
   WHERE r.id = $1 AND r.body IS NOT NULL AND u.status = 'active' AND ${VISIBLE_TO_VIEWER}`;

// RN-18: el índice único reports_once_per_review impide denunciar dos veces la misma reseña,
// aunque lleguen dos peticiones a la vez.
const CREATE = `
  INSERT INTO reports (reporter_id, review_id, reason, comment)
  VALUES ($1, $2, $3::report_reason, $4)
  ON CONFLICT (reporter_id, review_id) WHERE review_id IS NOT NULL DO NOTHING
  RETURNING id::text AS id, status`;

function createReportRepository(pool) {
  /** La reseña si quien denuncia puede verla, o null. */
  async function findReportableReview(reviewId, reporterId) {
    return (await pool.query(FIND_REPORTABLE, [reviewId, reporterId])).rows[0] ?? null;
  }

  /** La denuncia nueva, o null si ya la había denunciado (PA-36-02). */
  async function createReviewReport(reporterId, reviewId, { reason, comment }) {
    return (await pool.query(CREATE, [reporterId, reviewId, reason, comment])).rows[0] ?? null;
  }

  return { findReportableReview, createReviewReport };
}

module.exports = { createReportRepository };
