// Panel del administrador de la plataforma: denuncias de reseñas (HU-13), usuarios (HU-37),
// catálogo (HU-40 y HU-57) e importaciones. Consultas fijas con parámetros.
const { recalculateAverage } = require('../ratings/rating-repository');

const IS_ADMIN = `SELECT 1 FROM users WHERE id = $1 AND role = 'admin' AND status = 'active'`;

// ---------- Resumen ----------

const SUMMARY = `
  SELECT (SELECT count(*)::int FROM reports WHERE review_id IS NOT NULL AND status = 'pending')
           AS "pendingReports",
         (SELECT count(*)::int FROM users WHERE role = 'user' AND status = 'suspended')
           AS "suspendedUsers",
         (SELECT count(*)::int FROM reviews WHERE status = 'withdrawn') AS "withdrawnReviews",
         (SELECT count(*)::int FROM import_exclusions) AS "excludedItems",
         (SELECT count(*)::int FROM albums) AS albums,
         (SELECT count(*)::int FROM songs) AS songs,
         (SELECT count(*)::int FROM artists) AS artists`;

// Lo último que han resuelto los administradores: denuncias de reseñas y exclusiones del catálogo.
const RECENT = `
  SELECT * FROM (
    SELECT 'report_' || rp.status AS action, rp.resolved_at AS "at", a.username AS admin,
           coalesce(al.title, s.title) AS subject, au.username AS "subjectUser"
      FROM reports rp
      JOIN reviews r ON r.id = rp.review_id
      JOIN users au ON au.id = r.author_id
      LEFT JOIN users a ON a.id = rp.resolved_by
      LEFT JOIN albums al ON al.id = r.album_id
      LEFT JOIN songs s ON s.id = r.song_id
     WHERE rp.status <> 'pending'
    UNION ALL
    SELECT 'excluded_' || e.kind, e.excluded_at, a.username, e.external_id, NULL
      FROM import_exclusions e LEFT JOIN users a ON a.id = e.excluded_by
  ) actions
  ORDER BY "at" DESC
  LIMIT 10`;

// ---------- HU-13 · Denuncias de reseñas ----------

const REPORT_FIELDS = `
  SELECT rp.id::text AS id, rp.reason, rp.comment, rp.status, rp.created_at AS "createdAt",
         rp.resolved_at AS "resolvedAt", reporter.username AS reporter, resolver.username AS "resolvedBy",
         r.id::text AS "reviewId", r.rating, r.body, r.status AS "reviewStatus",
         author.username AS author, author.status AS "authorStatus",
         CASE WHEN r.album_id IS NOT NULL THEN 'album' ELSE 'song' END AS kind,
         coalesce(r.album_id, r.song_id)::text AS "itemId", coalesce(al.title, s.title) AS "itemTitle",
         (SELECT count(*)::int FROM reports x WHERE x.review_id = r.id) AS "reportsOnReview"
    FROM reports rp
    JOIN reviews r ON r.id = rp.review_id
    JOIN users reporter ON reporter.id = rp.reporter_id
    JOIN users author ON author.id = r.author_id
    LEFT JOIN users resolver ON resolver.id = rp.resolved_by
    LEFT JOIN albums al ON al.id = r.album_id
    LEFT JOIN songs s ON s.id = r.song_id`;

// PA-13-01: las pendientes, de la más antigua a la más reciente (se atienden por orden).
const PENDING_REPORTS = `${REPORT_FIELDS}
   WHERE rp.status = 'pending' ORDER BY rp.created_at, rp.id LIMIT 100`;
const RESOLVED_REPORTS = `${REPORT_FIELDS}
   WHERE rp.status <> 'pending' ORDER BY rp.resolved_at DESC, rp.id DESC LIMIT 100`;

const LOCK_REPORT = `
  SELECT rp.review_id, r.author_id, r.album_id, r.song_id
    FROM reports rp JOIN reviews r ON r.id = rp.review_id
   WHERE rp.id = $1 AND rp.status = 'pending'
     FOR UPDATE OF rp, r`;

const WITHDRAW_REVIEW = `UPDATE reviews SET status = 'withdrawn' WHERE id = $1`;

// La actividad de esa reseña deja de salir en el inicio de sus seguidores.
const REMOVE_REVIEW_ACTIVITY = `
  DELETE FROM activities
   WHERE user_id = $1 AND type = 'review'
     AND (album_id = $2 OR song_id = $3)`;

// Todas las denuncias pendientes de esa reseña quedan resueltas a la vez (RN-18).
const ACCEPT_ALL = `
  UPDATE reports SET status = 'accepted', resolved_at = now(), resolved_by = $2
   WHERE review_id = $1 AND status = 'pending'
   RETURNING reporter_id`;

const REJECT = `
  UPDATE reports SET status = 'rejected', resolved_at = now(), resolved_by = $2
   WHERE id = $1 AND status = 'pending' AND review_id IS NOT NULL
   RETURNING reporter_id, review_id`;

const NOTIFY_REPORTER = `
  INSERT INTO notifications (recipient_id, type, related_kind, related_id)
  VALUES ($1, 'report_resolved', 'review', $2)`;

// ---------- HU-37 · Usuarios ----------

// position() en lugar de LIKE: lo que se escribe se busca tal cual, sin comodines.
const USERS = `
  SELECT u.username, u.name, u.photo_url AS "photoUrl", u.status,
         u.suspension_reason AS "suspensionReason", u.created_at AS "createdAt",
         (SELECT count(*)::int FROM reviews r WHERE r.author_id = u.id AND r.status = 'withdrawn')
           AS "withdrawnReviews",
         (SELECT count(*)::int FROM reports rp JOIN reviews r ON r.id = rp.review_id
           WHERE r.author_id = u.id) AS "reportsReceived"
    FROM users u
   WHERE u.role = 'user'
     AND ($1 = '' OR position(lower($1) IN lower(u.username)) > 0
                  OR position(lower($1) IN lower(u.name)) > 0)
     AND (NOT $2 OR u.status = 'suspended')
   ORDER BY (u.status = 'suspended') DESC, "withdrawnReviews" DESC, u.username
   LIMIT 50`;

const SUSPEND = `
  UPDATE users SET status = 'suspended', suspension_reason = $2
   WHERE lower(username) = lower($1) AND role = 'user'
   RETURNING username, status, suspension_reason AS "suspensionReason"`;

const LIFT = `
  UPDATE users SET status = 'active', suspension_reason = NULL
   WHERE lower(username) = lower($1) AND role = 'user'
   RETURNING username, status, suspension_reason AS "suspensionReason"`;

// ---------- HU-40 y HU-57 · Catálogo ----------

const UPDATE_ITEM = {
  album: `UPDATE albums SET title = $2, type = $3::album_type, release_year = $4, genre = $5,
                 updated_at = now()
           WHERE id = $1 RETURNING id::text AS id`,
  song: `UPDATE songs SET title = $2, track_number = $3, duration_seconds = $4, genre = $5,
                updated_at = now()
          WHERE id = $1 RETURNING id::text AS id`,
  artist: `UPDATE artists SET name = $2, description = $3, genre = $4, updated_at = now()
            WHERE id = $1 RETURNING id::text AS id`,
};

// Lo que se perdería al eliminarlo, para avisar antes de confirmar.
const IMPACT = {
  album: `
    SELECT a.title AS name,
           (SELECT count(*)::int FROM songs WHERE album_id = a.id) AS songs,
           (SELECT count(*)::int FROM reviews r
             WHERE r.album_id = a.id OR r.song_id IN (SELECT id FROM songs WHERE album_id = a.id))
             AS reviews,
           (SELECT count(*)::int FROM favorites f
             WHERE f.album_id = a.id OR f.song_id IN (SELECT id FROM songs WHERE album_id = a.id))
             AS favorites,
           (SELECT count(*)::int FROM board_items b
             WHERE b.album_id = a.id OR b.song_id IN (SELECT id FROM songs WHERE album_id = a.id))
             AS "boardItems"
      FROM albums a WHERE a.id = $1`,
  song: `
    SELECT s.title AS name, 0 AS songs,
           (SELECT count(*)::int FROM reviews WHERE song_id = s.id) AS reviews,
           (SELECT count(*)::int FROM favorites WHERE song_id = s.id) AS favorites,
           (SELECT count(*)::int FROM board_items WHERE song_id = s.id) AS "boardItems"
      FROM songs s WHERE s.id = $1`,
  artist: `
    SELECT ar.name, 0 AS songs, 0 AS reviews,
           (SELECT count(*)::int FROM favorites WHERE artist_id = ar.id) AS favorites,
           0 AS "boardItems"
      FROM artists ar WHERE ar.id = $1`,
};

const LOCK_ITEM = {
  album: 'SELECT external_id FROM albums WHERE id = $1 FOR UPDATE',
  song: 'SELECT external_id FROM songs WHERE id = $1 FOR UPDATE',
  artist: 'SELECT external_id FROM artists WHERE id = $1 FOR UPDATE',
};

// Una publicación de comunidad que solo compartía ese disco se quedaría vacía: se borra con él.
const REMOVE_EMPTY_POSTS = {
  album: `DELETE FROM community_posts WHERE body IS NULL
           AND (album_id = $1 OR song_id IN (SELECT id FROM songs WHERE album_id = $1))`,
  song: 'DELETE FROM community_posts WHERE body IS NULL AND song_id = $1',
  artist: null,
};

// RN-21: su identificador de MusicBrainz queda excluido de las próximas importaciones.
const EXCLUDE = `
  INSERT INTO import_exclusions (kind, external_id, excluded_by) VALUES ($1::catalog_kind, $2, $3)
  ON CONFLICT (kind, external_id) DO NOTHING`;

// RN-23: con el elemento se borran en cascada sus reseñas, favoritos, entradas de tableros…
const DELETE_ITEM = {
  album: 'DELETE FROM albums WHERE id = $1',
  song: 'DELETE FROM songs WHERE id = $1 RETURNING album_id',
  artist: 'DELETE FROM artists WHERE id = $1',
};

const EXCLUSIONS = `
  SELECT e.kind, e.external_id AS "externalId", e.excluded_at AS "excludedAt", u.username AS admin
    FROM import_exclusions e LEFT JOIN users u ON u.id = e.excluded_by
   ORDER BY e.excluded_at DESC
   LIMIT 50`;

// ---------- Importaciones ----------

const IMPORTS = `
  SELECT id::text AS id, kind, status, started_at AS "startedAt", finished_at AS "finishedAt",
         added_count AS added, updated_count AS updated, skipped_count AS skipped,
         error_message AS error
    FROM import_runs
   ORDER BY started_at DESC
   LIMIT 15`;

function createAdminRepository(pool) {
  async function inTransaction(work) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async function isAdmin(userId) {
    return (await pool.query(IS_ADMIN, [userId])).rowCount > 0;
  }

  async function findSummary() {
    const [summary, recent, lastImport] = await Promise.all([
      pool.query(SUMMARY),
      pool.query(RECENT),
      pool.query(`${IMPORTS.replace('LIMIT 15', 'LIMIT 1')}`),
    ]);
    return { ...summary.rows[0], recent: recent.rows, lastImport: lastImport.rows[0] ?? null };
  }

  async function findReports(state) {
    const query = state === 'resolved' ? RESOLVED_REPORTS : PENDING_REPORTS;
    return (await pool.query(query)).rows;
  }

  /**
   * PA-13-02: retira la reseña, recalcula la media, resuelve todas sus denuncias pendientes y
   * avisa a quienes la denunciaron. null si la denuncia ya no estaba pendiente.
   */
  async function acceptReport(reportId, adminId) {
    return inTransaction(async (client) => {
      const report = (await client.query(LOCK_REPORT, [reportId])).rows[0];
      if (!report) return null;
      await client.query(WITHDRAW_REVIEW, [report.review_id]);
      const kind = report.album_id ? 'album' : 'song';
      await recalculateAverage(client, kind, report.album_id ?? report.song_id);
      await client.query(REMOVE_REVIEW_ACTIVITY, [
        report.author_id,
        report.album_id,
        report.song_id,
      ]);
      const reporters = (await client.query(ACCEPT_ALL, [report.review_id, adminId])).rows;
      for (const { reporter_id: reporterId } of reporters) {
        await client.query(NOTIFY_REPORTER, [reporterId, report.review_id]);
      }
      return { resolved: reporters.length };
    });
  }

  /** PA-13-03: la reseña se queda y la denuncia, resuelta por ese administrador. */
  async function rejectReport(reportId, adminId) {
    return inTransaction(async (client) => {
      const rejected = (await client.query(REJECT, [reportId, adminId])).rows[0];
      if (!rejected) return null;
      await client.query(NOTIFY_REPORTER, [rejected.reporter_id, rejected.review_id]);
      return { resolved: 1 };
    });
  }

  async function findUsers(search, onlySuspended) {
    return (await pool.query(USERS, [search, onlySuspended])).rows;
  }

  async function suspend(username, reason) {
    return (await pool.query(SUSPEND, [username, reason])).rows[0] ?? null;
  }

  async function lift(username) {
    return (await pool.query(LIFT, [username])).rows[0] ?? null;
  }

  async function updateItem(kind, id, values) {
    return (await pool.query(UPDATE_ITEM[kind], [id, ...values])).rows[0] ?? null;
  }

  async function findImpact(kind, id) {
    return (await pool.query(IMPACT[kind], [id])).rows[0] ?? null;
  }

  /** PA-57-01 y PA-57-02: lo excluye de las importaciones y lo borra. false si no existe. */
  async function removeItem(kind, id, adminId) {
    return inTransaction(async (client) => {
      const item = (await client.query(LOCK_ITEM[kind], [id])).rows[0];
      if (!item) return false;
      await client.query(EXCLUDE, [kind, item.external_id, adminId]);
      if (REMOVE_EMPTY_POSTS[kind]) await client.query(REMOVE_EMPTY_POSTS[kind], [id]);
      await client.query(DELETE_ITEM[kind], [id]);
      return true;
    });
  }

  async function findExclusions() {
    return (await pool.query(EXCLUSIONS)).rows;
  }

  async function findImports() {
    return (await pool.query(IMPORTS)).rows;
  }

  return {
    isAdmin,
    findSummary,
    findReports,
    acceptReport,
    rejectReport,
    findUsers,
    suspend,
    lift,
    updateItem,
    findImpact,
    removeItem,
    findExclusions,
    findImports,
  };
}

module.exports = { createAdminRepository };
