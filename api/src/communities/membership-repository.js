// HU-30 · Unirse, HU-52 · Solicitar acceso, HU-54 · Responder solicitudes y HU-53 · Abandonar una
// comunidad (RI-21, RN-04, RN-17, RN-24). Consultas fijas con parámetros.

// Lo que necesita saber quien quiere entrar: el acceso, si ya es miembro, si tiene una solicitud
// pendiente y cuántas veces le han expulsado (RN-17).
const ENTRY = `
  SELECT c.access,
         (SELECT m.role FROM community_memberships m
           WHERE m.community_id = c.id AND m.user_id = $2) AS role,
         EXISTS (SELECT 1 FROM community_requests r
                  WHERE r.community_id = c.id AND r.user_id = $2 AND r.status = 'pending'
                    AND r.kind = 'request') AS "requestPending",
         (SELECT count(*)::int FROM community_expulsions e
           WHERE e.community_id = c.id AND e.user_id = $2) AS expulsions
    FROM communities c WHERE c.id = $1`;

const JOIN = `
  INSERT INTO community_memberships (community_id, user_id, role) VALUES ($1, $2, 'member')
  ON CONFLICT DO NOTHING`;

// El índice único impide dos solicitudes pendientes a la vez, aunque lleguen juntas.
const REQUEST = `
  INSERT INTO community_requests (community_id, user_id, kind) VALUES ($1, $2, 'request')
  ON CONFLICT (community_id, user_id) WHERE status = 'pending' DO NOTHING
  RETURNING id`;

// PA-52-01: la solicitud llega a sus administradores.
const NOTIFY_ADMINS = `
  INSERT INTO notifications (recipient_id, type, related_kind, related_id)
  SELECT user_id, 'access_request', 'community_request', $2
    FROM community_memberships WHERE community_id = $1 AND role IN ('admin', 'main_admin')`;

const IS_ADMIN = `
  SELECT 1 FROM community_memberships
   WHERE community_id = $1 AND user_id = $2 AND role IN ('admin', 'main_admin')`;

// Las solicitudes pendientes, de la más antigua a la más reciente, con las veces que le expulsaron.
const PENDING = `
  SELECT r.id::text AS id, r.created_at AS "createdAt",
         u.username, u.name, u.photo_url AS "photoUrl",
         (SELECT count(*)::int FROM community_expulsions e
           WHERE e.community_id = r.community_id AND e.user_id = r.user_id) AS expulsions
    FROM community_requests r JOIN users u ON u.id = r.user_id
   WHERE r.community_id = $1 AND r.status = 'pending' AND r.kind = 'request'
     AND u.status = 'active'
   ORDER BY r.created_at, r.id
   LIMIT 200`;

const LOCK_PENDING = `
  SELECT user_id FROM community_requests
   WHERE id = $1 AND community_id = $2 AND status = 'pending' AND kind = 'request'
     FOR UPDATE`;

const ANSWER = `
  UPDATE community_requests SET status = $2::request_status, answered_at = now() WHERE id = $1`;

// PA-54-01 y PA-54-02: quien la pidió recibe la respuesta.
const NOTIFY_ANSWER = `
  INSERT INTO notifications (recipient_id, type, related_kind, related_id)
  VALUES ($1, 'access_response', 'community_request', $2)`;

const LOCK_MEMBERS = `
  SELECT user_id::text AS "userId", role, joined_at AS "joinedAt"
    FROM community_memberships WHERE community_id = $1
   ORDER BY joined_at, user_id
     FOR UPDATE`;

const LEAVE = 'DELETE FROM community_memberships WHERE community_id = $1 AND user_id = $2';

const PROMOTE = `
  UPDATE community_memberships SET role = 'main_admin' WHERE community_id = $1 AND user_id = $2`;

function createMembershipRepository(pool) {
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

  /** Cómo puede entrar el usuario en la comunidad, o null si no existe. */
  async function findEntry(communityId, userId) {
    return (await pool.query(ENTRY, [communityId, userId])).rows[0] ?? null;
  }

  /** HU-30 · Pasa a ser miembro. Unirse dos veces no cambia nada. */
  async function join(communityId, userId) {
    await pool.query(JOIN, [communityId, userId]);
  }

  /** HU-52 · Envía la solicitud y avisa a los administradores. false si ya tenía una pendiente. */
  async function request(communityId, userId) {
    return inTransaction(async (client) => {
      const created = (await client.query(REQUEST, [communityId, userId])).rows[0];
      if (!created) return false;
      await client.query(NOTIFY_ADMINS, [communityId, created.id]);
      return true;
    });
  }

  async function isAdmin(communityId, userId) {
    return (await pool.query(IS_ADMIN, [communityId, userId])).rowCount > 0;
  }

  async function findPending(communityId) {
    return (await pool.query(PENDING, [communityId])).rows;
  }

  /**
   * HU-54 · Acepta o rechaza una solicitud pendiente y avisa a quien la pidió. Al aceptarla, pasa a
   * ser miembro. false si la solicitud ya no está pendiente.
   */
  async function answer(communityId, requestId, accept) {
    return inTransaction(async (client) => {
      const pending = (await client.query(LOCK_PENDING, [requestId, communityId])).rows[0];
      if (!pending) return false;
      await client.query(ANSWER, [requestId, accept ? 'accepted' : 'rejected']);
      if (accept) await client.query(JOIN, [communityId, pending.user_id]);
      await client.query(NOTIFY_ANSWER, [pending.user_id, requestId]);
      return true;
    });
  }

  /**
   * HU-53 · Deja la comunidad. RN-04: el único administrador no puede ('lastAdmin'). RN-24: si se
   * va el administrador principal, pasa a serlo el administrador más antiguo. false si no era
   * miembro.
   */
  async function leave(communityId, userId) {
    return inTransaction(async (client) => {
      const members = (await client.query(LOCK_MEMBERS, [communityId])).rows;
      const me = members.find((member) => member.userId === userId);
      if (!me) return false;
      const otherAdmins = members.filter(
        (member) => member.userId !== userId && member.role !== 'member',
      );
      if (me.role !== 'member' && otherAdmins.length === 0) return 'lastAdmin';
      await client.query(LEAVE, [communityId, userId]);
      if (me.role === 'main_admin')
        await client.query(PROMOTE, [communityId, otherAdmins[0].userId]);
      return true;
    });
  }

  return { findEntry, join, request, isAdmin, findPending, answer, leave };
}

module.exports = { createMembershipRepository };
