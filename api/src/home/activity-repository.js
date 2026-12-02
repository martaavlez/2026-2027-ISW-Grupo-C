// HU-28 · Actividad de los usuarios que sigo y de mis amigos (RI-16, RN-08).
// Consultas fijas con parámetros; $1 es siempre el usuario de la sesión.

// RN-08: de quien sigue, solo lo público; de sus amigos, también lo de solo amigos; lo privado,
// nunca. La actividad hereda el nivel del elemento (una canción añadida a un tablero privado es
// privada). Solo cuentas activas y sin bloqueos de por medio; una reseña retirada no sale.
const ACTIVITY = `
  WITH friends AS (
    SELECT CASE WHEN requester_id = $1 THEN recipient_id ELSE requester_id END AS id
      FROM friendships WHERE status = 'accepted' AND $1 IN (requester_id, recipient_id)
  ), followed AS (
    SELECT followed_id AS id FROM follows WHERE follower_id = $1
  )
  SELECT a.id::text AS id, a.type, a.created_at AS "createdAt",
         u.username, u.name, u.photo_url AS "photoUrl",
         CASE WHEN a.song_id IS NOT NULL THEN 'song'
              WHEN a.album_id IS NOT NULL THEN 'album'
              WHEN a.artist_id IS NOT NULL THEN 'artist' END AS "itemKind",
         COALESCE(s.id, al.id, ar.id)::text AS "itemId",
         COALESCE(s.title, al.title, ar.name) AS "itemTitle",
         b.id::text AS "boardId", b.name AS "boardName",
         (SELECT r.rating FROM reviews r
           WHERE a.type = 'review' AND r.author_id = a.user_id
             AND ((a.song_id IS NOT NULL AND r.song_id = a.song_id)
               OR (a.album_id IS NOT NULL AND r.album_id = a.album_id))) AS rating,
         count(*) OVER ()::int AS total
    FROM activities a
    JOIN users u ON u.id = a.user_id
    LEFT JOIN songs s ON s.id = a.song_id
    LEFT JOIN albums al ON al.id = a.album_id
    LEFT JOIN artists ar ON ar.id = a.artist_id
    LEFT JOIN boards b ON b.id = a.board_id
   WHERE a.user_id <> $1 AND u.status = 'active'
     AND (a.user_id IN (SELECT id FROM followed) OR a.user_id IN (SELECT id FROM friends))
     AND (a.privacy = 'public'
          OR (a.privacy = 'friends' AND a.user_id IN (SELECT id FROM friends)))
     AND NOT EXISTS (SELECT 1 FROM blocks k
                      WHERE (k.blocker_id = $1 AND k.blocked_id = a.user_id)
                         OR (k.blocker_id = a.user_id AND k.blocked_id = $1))
     AND (a.type <> 'review' OR EXISTS (
           SELECT 1 FROM reviews r
            WHERE r.author_id = a.user_id AND r.status = 'visible'
              AND ((a.song_id IS NOT NULL AND r.song_id = a.song_id)
                OR (a.album_id IS NOT NULL AND r.album_id = a.album_id))))
   ORDER BY a.created_at DESC, a.id DESC
   LIMIT $2 OFFSET $3`;

function createActivityRepository(pool) {
  /** PA-28-01 · Lo más reciente primero, por partes. */
  async function findFeed(userId, { limit, offset }) {
    const rows = (await pool.query(ACTIVITY, [userId, limit, offset])).rows;
    return {
      total: rows[0]?.total ?? 0,
      items: rows.map((row) => ({
        id: row.id,
        type: row.type,
        createdAt: row.createdAt,
        user: { username: row.username, name: row.name, photoUrl: row.photoUrl },
        item: row.itemKind ? { kind: row.itemKind, id: row.itemId, title: row.itemTitle } : null,
        board: row.boardId ? { id: row.boardId, name: row.boardName } : null,
        rating: row.rating,
      })),
    };
  }

  return { findFeed };
}

module.exports = { createActivityRepository };
