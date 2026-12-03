// HU-33 · Publicar en una comunidad, HU-38 · Denunciar una publicación y HU-39 · Moderar las
// publicaciones (RI-14, RI-15, RN-17, RN-18). Consultas fijas con parámetros.

const ARTIST_NAMES = (table, key, id) => `
  (SELECT coalesce(json_agg(json_build_object('id', a.id::text, 'name', a.name)
                            ORDER BY x.position, a.name), '[]'::json)
     FROM ${table} x JOIN artists a ON a.id = x.artist_id WHERE x.${key} = ${id})`;

// Qué puede hacer quien mira ($2) en la comunidad: el acceso y su rol.
const ACCESS = `
  SELECT c.access,
         (SELECT m.role FROM community_memberships m
           WHERE m.community_id = c.id AND m.user_id = $2) AS role
    FROM communities c WHERE c.id = $1`;

// Las publicaciones, de la más reciente a la más antigua, con la canción o el álbum que comparten.
// $2 es quien mira: para saber cuáles son suyas y cuáles ya ha denunciado.
const POSTS = `
  SELECT p.id::text AS id, p.body, p.created_at AS "createdAt",
         u.username, u.name, u.photo_url AS "photoUrl",
         p.author_id = $2 AS "isMine",
         EXISTS (SELECT 1 FROM reports r WHERE r.post_id = p.id AND r.reporter_id = $2) AS reported,
         CASE WHEN p.song_id IS NOT NULL THEN 'song' WHEN p.album_id IS NOT NULL THEN 'album' END AS kind,
         COALESCE(s.id, al.id)::text AS "itemId",
         COALESCE(s.title, al.title) AS "itemTitle",
         COALESCE(sal.cover_url, al.cover_url) AS "coverUrl",
         CASE WHEN p.song_id IS NOT NULL THEN ${ARTIST_NAMES('song_artists', 'song_id', 's.id')}
              WHEN p.album_id IS NOT NULL THEN ${ARTIST_NAMES('album_artists', 'album_id', 'al.id')}
         END AS artists,
         count(*) OVER ()::int AS total
    FROM community_posts p
    JOIN users u ON u.id = p.author_id AND u.status = 'active'
    LEFT JOIN songs s ON s.id = p.song_id
    LEFT JOIN albums sal ON sal.id = s.album_id
    LEFT JOIN albums al ON al.id = p.album_id
   WHERE p.community_id = $1
   ORDER BY p.created_at DESC, p.id DESC
   LIMIT $3 OFFSET $4`;

const ITEM_EXISTS = {
  song: 'SELECT 1 FROM songs WHERE id = $1',
  album: 'SELECT 1 FROM albums WHERE id = $1',
};

const CREATE = `
  INSERT INTO community_posts (community_id, author_id, body, song_id, album_id)
  VALUES ($1, $2, $3, $4, $5) RETURNING id::text AS id`;

const FIND_POST = `
  SELECT author_id::text AS "authorId" FROM community_posts WHERE id = $1 AND community_id = $2`;

const DELETE_POST = 'DELETE FROM community_posts WHERE id = $1 AND community_id = $2';

// RN-18: el índice único impide denunciar dos veces la misma publicación.
const REPORT = `
  INSERT INTO reports (reporter_id, post_id, reason, comment)
  VALUES ($1, $2, $3::report_reason, $4)
  ON CONFLICT (reporter_id, post_id) WHERE post_id IS NOT NULL DO NOTHING
  RETURNING id`;

// PA-38-01: la denuncia llega a los administradores de la comunidad.
const NOTIFY_ADMINS = `
  INSERT INTO notifications (recipient_id, type, related_kind, related_id)
  SELECT user_id, 'community_report', 'community', $1
    FROM community_memberships WHERE community_id = $1 AND role IN ('admin', 'main_admin')`;

// PA-39-01: las denuncias pendientes, con la publicación, su autor, el motivo y quién la hizo.
const PENDING_REPORTS = `
  SELECT r.id::text AS id, r.reason, r.comment, r.created_at AS "createdAt",
         ru.username AS reporter,
         p.id::text AS "postId", p.body, au.username AS author,
         COALESCE(s.title, al.title) AS "itemTitle"
    FROM reports r
    JOIN community_posts p ON p.id = r.post_id
    JOIN users ru ON ru.id = r.reporter_id
    JOIN users au ON au.id = p.author_id
    LEFT JOIN songs s ON s.id = p.song_id
    LEFT JOIN albums al ON al.id = p.album_id
   WHERE p.community_id = $1 AND r.status = 'pending'
   ORDER BY r.created_at, r.id
   LIMIT 200`;

const LOCK_REPORT = `
  SELECT r.reporter_id, p.id AS post_id, p.author_id
    FROM reports r JOIN community_posts p ON p.id = r.post_id
   WHERE r.id = $1 AND p.community_id = $2 AND r.status = 'pending'
     FOR UPDATE OF r`;

const REJECT = `
  UPDATE reports SET status = 'rejected', resolved_at = now(), resolved_by = $2 WHERE id = $1`;

const NOTIFY = `
  INSERT INTO notifications (recipient_id, type, related_kind, related_id)
  VALUES ($1, $2, 'community', $3)`;

function createPostRepository(pool) {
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

  async function findAccess(communityId, userId) {
    return (await pool.query(ACCESS, [communityId, userId ?? null])).rows[0] ?? null;
  }

  async function findPosts(communityId, viewerId, { limit, offset }) {
    const rows = (await pool.query(POSTS, [communityId, viewerId ?? null, limit, offset])).rows;
    return {
      total: rows[0]?.total ?? 0,
      items: rows.map((row) => ({
        id: row.id,
        body: row.body,
        createdAt: row.createdAt,
        author: { username: row.username, name: row.name, photoUrl: row.photoUrl },
        isMine: row.isMine,
        reported: row.reported,
        item: row.kind
          ? {
              kind: row.kind,
              id: row.itemId,
              title: row.itemTitle,
              coverUrl: row.coverUrl,
              artists: row.artists,
            }
          : null,
      })),
    };
  }

  async function itemExists(kind, itemId) {
    return (await pool.query(ITEM_EXISTS[kind], [itemId])).rowCount > 0;
  }

  async function create(communityId, authorId, { body, kind, itemId }) {
    const songId = kind === 'song' ? itemId : null;
    const albumId = kind === 'album' ? itemId : null;
    return (await pool.query(CREATE, [communityId, authorId, body, songId, albumId])).rows[0].id;
  }

  async function findPost(communityId, postId) {
    return (await pool.query(FIND_POST, [postId, communityId])).rows[0] ?? null;
  }

  /**
   * La elimina. Si la quita un administrador y no es suya, su autor recibe un aviso (PA-39-02).
   */
  async function remove(communityId, postId, { notifyAuthorId }) {
    return inTransaction(async (client) => {
      if (notifyAuthorId) await client.query(NOTIFY, [notifyAuthorId, 'post_removed', communityId]);
      return (await client.query(DELETE_POST, [postId, communityId])).rowCount > 0;
    });
  }

  /** HU-38 · La denuncia y avisa a los administradores. false si ya la había denunciado. */
  async function report(communityId, postId, reporterId, { reason, comment }) {
    return inTransaction(async (client) => {
      const created = (await client.query(REPORT, [reporterId, postId, reason, comment])).rows[0];
      if (!created) return false;
      await client.query(NOTIFY_ADMINS, [communityId]);
      return true;
    });
  }

  async function findPendingReports(communityId) {
    return (await pool.query(PENDING_REPORTS, [communityId])).rows;
  }

  /**
   * HU-39 · Resuelve una denuncia pendiente. Aceptarla elimina la publicación (con sus denuncias) y
   * avisa a su autor (PA-39-02); rechazarla la mantiene, marca la denuncia como resuelta y avisa a
   * quien la hizo (PA-39-03). false si ya no estaba pendiente.
   */
  async function resolve(communityId, reportId, adminId, accept) {
    return inTransaction(async (client) => {
      const pending = (await client.query(LOCK_REPORT, [reportId, communityId])).rows[0];
      if (!pending) return false;
      if (accept) {
        await client.query(NOTIFY, [pending.author_id, 'post_removed', communityId]);
        await client.query(DELETE_POST, [pending.post_id, communityId]);
      } else {
        await client.query(REJECT, [reportId, adminId]);
        await client.query(NOTIFY, [pending.reporter_id, 'report_resolved', communityId]);
      }
      return true;
    });
  }

  return {
    findAccess,
    findPosts,
    itemExists,
    create,
    findPost,
    remove,
    report,
    findPendingReports,
    resolve,
  };
}

module.exports = { createPostRepository };
