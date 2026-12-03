// HU-11 · Los avisos de cada usuario, para verlos en la web (campana). Consultas fijas con
// parámetros; $1 es siempre el usuario de la sesión.

// Cada aviso con lo que hace falta para contarlo: quién (seguir, amistad, solicitud de acceso),
// el tablero (contenido nuevo), la comunidad (invitación, solicitud, respuesta, expulsión) y, si
// hace falta, la respuesta o el motivo. Si hay un bloqueo con quien lo originó, no se muestra.
const FEED = `
  SELECT n.id::text AS id, n.type, n.created_at AS "createdAt", n.read_at IS NOT NULL AS read,
         COALESCE(au.username, ru.username) AS username,
         COALESCE(au.name, ru.name) AS "userName",
         COALESCE(au.photo_url, ru.photo_url) AS "photoUrl",
         b.id::text AS "boardId", b.name AS "boardName", bo.username AS "boardOwner",
         COALESCE(rc.id, ec.id, cc.id)::text AS "communityId",
         COALESCE(rc.name, ec.name, cc.name)::text AS "communityName",
         r.status AS "requestStatus",
         CASE WHEN n.type = 'community_invitation' AND r.status = 'pending' THEN r.id::text END
           AS "invitationId",
         e.reason,
         count(*) OVER ()::int AS total
    FROM notifications n
    LEFT JOIN users au ON n.related_kind = 'user' AND au.id = n.related_id AND au.status = 'active'
    LEFT JOIN boards b ON n.related_kind = 'board' AND b.id = n.related_id
    LEFT JOIN users bo ON bo.id = b.owner_id
    LEFT JOIN community_requests r ON n.related_kind = 'community_request' AND r.id = n.related_id
    LEFT JOIN users ru ON n.type = 'access_request' AND ru.id = r.user_id AND ru.status = 'active'
    LEFT JOIN communities rc ON rc.id = r.community_id
    LEFT JOIN community_expulsions e ON n.related_kind = 'community_expulsion' AND e.id = n.related_id
    LEFT JOIN communities ec ON ec.id = e.community_id
    LEFT JOIN communities cc ON n.related_kind = 'community' AND cc.id = n.related_id
   WHERE n.recipient_id = $1
     AND NOT EXISTS (SELECT 1 FROM blocks k
                      WHERE k.blocker_id IN ($1, COALESCE(au.id, ru.id))
                        AND k.blocked_id IN ($1, COALESCE(au.id, ru.id))
                        AND k.blocker_id <> k.blocked_id)
   ORDER BY n.created_at DESC, n.id DESC
   LIMIT $2 OFFSET $3`;

const UNREAD =
  'SELECT count(*)::int AS n FROM notifications WHERE recipient_id = $1 AND read_at IS NULL';

const MARK_READ = `
  UPDATE notifications SET read_at = now() WHERE recipient_id = $1 AND read_at IS NULL`;

function createNotificationRepository(pool) {
  async function findFeed(userId, { limit, offset }) {
    const rows = (await pool.query(FEED, [userId, limit, offset])).rows;
    return {
      total: rows[0]?.total ?? 0,
      items: rows.map((row) => ({
        id: row.id,
        type: row.type,
        createdAt: row.createdAt,
        read: row.read,
        user: row.username
          ? { username: row.username, name: row.userName, photoUrl: row.photoUrl }
          : null,
        board: row.boardId ? { id: row.boardId, name: row.boardName, owner: row.boardOwner } : null,
        community: row.communityId ? { id: row.communityId, name: row.communityName } : null,
        requestStatus: row.requestStatus ?? null,
        invitationId: row.invitationId ?? null,
        reason: row.reason ?? null,
      })),
    };
  }

  async function countUnread(userId) {
    return (await pool.query(UNREAD, [userId])).rows[0].n;
  }

  async function markAllRead(userId) {
    await pool.query(MARK_READ, [userId]);
  }

  return { findFeed, countUnread, markAllRead };
}

module.exports = { createNotificationRepository };
