// HU-30 · Unirse, HU-52 · Solicitar acceso, HU-54 · Responder solicitudes, HU-53 · Abandonar una
// comunidad, HU-31 · Invitar, HU-55 · Nombrar administrador y HU-32 · Expulsar a un miembro
// (RI-21, RN-04, RN-17, RN-24). Consultas fijas con parámetros.

// Lo que necesita saber quien quiere entrar: el acceso, si ya es miembro, si tiene una solicitud
// pendiente y cuántas veces le han expulsado (RN-17).
const ENTRY = `
  SELECT c.access,
         (SELECT m.role FROM community_memberships m
           WHERE m.community_id = c.id AND m.user_id = $2) AS role,
         EXISTS (SELECT 1 FROM community_requests r
                  WHERE r.community_id = c.id AND r.user_id = $2 AND r.status = 'pending'
                    AND r.kind = 'request') AS "requestPending",
         (SELECT r.id::text FROM community_requests r
           WHERE r.community_id = c.id AND r.user_id = $2 AND r.status = 'pending'
             AND r.kind = 'invitation') AS "invitationId",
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

// Sus miembros: primero el administrador principal, después los administradores y luego el resto,
// cada grupo por orden de llegada.
const MEMBERS = `
  SELECT u.username, u.name, u.photo_url AS "photoUrl", m.role, m.joined_at AS "joinedAt"
    FROM community_memberships m JOIN users u ON u.id = m.user_id
   WHERE m.community_id = $1 AND u.status = 'active'
   ORDER BY CASE m.role WHEN 'main_admin' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, m.joined_at, u.id
   LIMIT 500`;

// Un usuario activo por su nombre. Si hay un bloqueo con quien lo busca ($2), es como si no
// existiera (RN-12).
const USER_BY_NAME = `
  SELECT u.id::text AS id FROM users u
   WHERE lower(u.username) = lower($1) AND u.status = 'active' AND u.role = 'user'
     AND NOT EXISTS (SELECT 1 FROM blocks k
                      WHERE (k.blocker_id = $2 AND k.blocked_id = u.id)
                         OR (k.blocker_id = u.id AND k.blocked_id = $2))`;

const ROLE = 'SELECT role FROM community_memberships WHERE community_id = $1 AND user_id = $2';
const MEMBER_ROLE = `${ROLE} FOR UPDATE`;

// HU-31 · PA-31-01: una invitación pendiente que puede aceptar o rechazar.
const INVITE = `
  INSERT INTO community_requests (community_id, user_id, kind) VALUES ($1, $2, 'invitation')
  ON CONFLICT (community_id, user_id) WHERE status = 'pending' DO NOTHING
  RETURNING id`;

const NOTIFY_INVITATION = `
  INSERT INTO notifications (recipient_id, type, related_kind, related_id)
  VALUES ($1, 'community_invitation', 'community_request', $2)`;

const MY_INVITATIONS = `
  SELECT r.id::text AS id, r.created_at AS "invitedAt",
         c.id::text AS "communityId", c.name, c.access, c.image_url AS "imageUrl"
    FROM community_requests r JOIN communities c ON c.id = r.community_id
   WHERE r.user_id = $1 AND r.kind = 'invitation' AND r.status = 'pending'
   ORDER BY r.created_at DESC, r.id DESC
   LIMIT 100`;

const LOCK_INVITATION = `
  SELECT community_id FROM community_requests
   WHERE id = $1 AND user_id = $2 AND kind = 'invitation' AND status = 'pending'
     FOR UPDATE`;

const SET_ROLE = `
  UPDATE community_memberships SET role = $3::community_role WHERE community_id = $1 AND user_id = $2`;

const EXPEL = `
  INSERT INTO community_expulsions (community_id, user_id, expelled_by, reason)
  VALUES ($1, $2, $3, $4) RETURNING id`;

// PA-32-01 y PA-32-03: el aviso de la expulsión, con su motivo (en la expulsión).
const NOTIFY_EXPULSION = `
  INSERT INTO notifications (recipient_id, type, related_kind, related_id)
  VALUES ($1, 'community_expulsion', 'community_expulsion', $2)`;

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

  async function findMembers(communityId) {
    return (await pool.query(MEMBERS, [communityId])).rows;
  }

  async function findUserId(username, viewerId) {
    return (await pool.query(USER_BY_NAME, [username, viewerId])).rows[0]?.id ?? null;
  }

  /**
   * HU-31 · Le invita y le avisa. 'member' si ya es miembro y 'pending' si ya tiene una invitación
   * o una solicitud pendiente.
   */
  async function invite(communityId, userId) {
    return inTransaction(async (client) => {
      if ((await client.query(MEMBER_ROLE, [communityId, userId])).rowCount > 0) return 'member';
      const created = (await client.query(INVITE, [communityId, userId])).rows[0];
      if (!created) return 'pending';
      await client.query(NOTIFY_INVITATION, [userId, created.id]);
      return 'invited';
    });
  }

  async function findMyInvitations(userId) {
    return (await pool.query(MY_INVITATIONS, [userId])).rows;
  }

  /** PA-31-01 · La acepta (pasa a ser miembro) o la rechaza. null si ya no estaba pendiente. */
  async function answerInvitation(invitationId, userId, accept) {
    return inTransaction(async (client) => {
      const invitation = (await client.query(LOCK_INVITATION, [invitationId, userId])).rows[0];
      if (!invitation) return null;
      await client.query(ANSWER, [invitationId, accept ? 'accepted' : 'rejected']);
      if (accept) await client.query(JOIN, [invitation.community_id, userId]);
      return String(invitation.community_id);
    });
  }

  /**
   * HU-55 · Cambia el rol de un miembro a administrador o a miembro. RN-24: el administrador
   * principal no se toca. Devuelve 'notMember', 'mainAdmin' o 'done'.
   */
  async function setRole(communityId, userId, role) {
    return inTransaction(async (client) => {
      const current = (await client.query(MEMBER_ROLE, [communityId, userId])).rows[0];
      if (!current) return 'notMember';
      if (current.role === 'main_admin') return 'mainAdmin';
      await client.query(SET_ROLE, [communityId, userId, role]);
      return 'done';
    });
  }

  /** El rol de un miembro (sin bloquear), o null si no lo es. */
  async function findRole(communityId, userId) {
    return (await pool.query(ROLE, [communityId, userId])).rows[0]?.role ?? null;
  }

  /**
   * HU-32 · Lo expulsa con el motivo y le avisa. RN-24: al administrador principal no.
   * Devuelve 'notMember', 'mainAdmin' o 'done'.
   */
  async function expel(communityId, userId, { expelledBy, reason }) {
    return inTransaction(async (client) => {
      const current = (await client.query(MEMBER_ROLE, [communityId, userId])).rows[0];
      if (!current) return 'notMember';
      if (current.role === 'main_admin') return 'mainAdmin';
      await client.query(LEAVE, [communityId, userId]);
      const expulsion = (await client.query(EXPEL, [communityId, userId, expelledBy, reason]))
        .rows[0];
      await client.query(NOTIFY_EXPULSION, [userId, expulsion.id]);
      return 'done';
    });
  }

  return {
    findEntry,
    join,
    request,
    isAdmin,
    findPending,
    answer,
    leave,
    findMembers,
    findUserId,
    invite,
    findMyInvitations,
    answerInvitation,
    setRole,
    findRole,
    expel,
  };
}

module.exports = { createMembershipRepository };
