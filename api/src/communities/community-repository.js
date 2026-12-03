// HU-14, HU-29 y HU-51 · Comunidades (RI-13) y membresías (RI-21). Consultas fijas con parámetros.

// PA-14-01: quien la crea pasa a ser su administrador principal (RN-04, RN-24).
const CREATE = `
  WITH community AS (
    INSERT INTO communities (name, description, rules, access, creator_id)
    VALUES ($2, $3, $4, $5::community_access, $1)
    RETURNING id
  ), membership AS (
    INSERT INTO community_memberships (community_id, user_id, role)
    SELECT id, $1, 'main_admin' FROM community
  )
  SELECT id::text AS id FROM community`;

// La comunidad, con el número de miembros y el papel de quien mira ($2, o NULL si es visitante).
const FIND = `
  SELECT c.id::text AS id, c.name, c.description, c.rules, c.access, c.image_url AS "imageUrl",
         c.created_at AS "createdAt",
         u.username AS "creatorUsername",
         (SELECT count(*)::int FROM community_memberships m WHERE m.community_id = c.id) AS "membersCount",
         (SELECT m.role FROM community_memberships m
           WHERE m.community_id = c.id AND m.user_id = $2) AS "myRole",
         EXISTS (SELECT 1 FROM community_requests r
                  WHERE r.community_id = c.id AND r.user_id = $2 AND r.status = 'pending'
                    AND r.kind = 'request') AS "requestPending",
         (SELECT r.id::text FROM community_requests r
           WHERE r.community_id = c.id AND r.user_id = $2 AND r.status = 'pending'
             AND r.kind = 'invitation') AS "invitationId",
         (SELECT count(*)::int FROM community_expulsions e
           WHERE e.community_id = c.id AND e.user_id = $2) AS expulsions,
         (SELECT count(*)::int FROM community_requests r JOIN users ru ON ru.id = r.user_id
           WHERE r.community_id = c.id AND r.status = 'pending' AND r.kind = 'request'
             AND ru.status = 'active') AS "pendingRequests"
    FROM communities c LEFT JOIN users u ON u.id = c.creator_id AND u.status = 'active'
   WHERE c.id = $1`;

// Todas las comunidades, con las más numerosas primero. $1 = quien mira (o NULL).
const LIST = `
  SELECT c.id::text AS id, c.name, c.description, c.access, c.image_url AS "imageUrl",
         (SELECT count(*)::int FROM community_memberships m WHERE m.community_id = c.id) AS "membersCount",
         (SELECT m.role FROM community_memberships m
           WHERE m.community_id = c.id AND m.user_id = $1) AS "myRole",
         count(*) OVER ()::int AS total
    FROM communities c
   ORDER BY "membersCount" DESC, c.name
   LIMIT $2 OFFSET $3`;

// Las comunidades de las que es miembro o administrador.
const MINE = `
  SELECT c.id::text AS id, c.name, c.description, c.access, c.image_url AS "imageUrl",
         (SELECT count(*)::int FROM community_memberships x WHERE x.community_id = c.id) AS "membersCount",
         m.role AS "myRole"
    FROM community_memberships m JOIN communities c ON c.id = m.community_id
   WHERE m.user_id = $1
   ORDER BY m.joined_at DESC, c.id DESC
   LIMIT 200`;

const IS_ADMIN = `
  SELECT 1 FROM community_memberships
   WHERE community_id = $1 AND user_id = $2 AND role IN ('admin', 'main_admin')`;

// La dirección cambia con cada imagen nueva (?v=), para que no se quede la antigua en caché.
const SAVE_IMAGE = `
  UPDATE communities
     SET image_data = $2, image_type = $3,
         image_url = '/communities/' || id || '/image?v=' || (extract(epoch FROM clock_timestamp()) * 1000)::bigint
   WHERE id = $1
  RETURNING image_url AS "imageUrl"`;

const FIND_IMAGE = `
  SELECT image_data AS data, image_type AS type FROM communities
   WHERE id = $1 AND image_data IS NOT NULL`;

// RN-13: solo sus administradores. Bloquea la comunidad mientras se cambia o se elimina.
const LOCK_AS_ADMIN = `
  SELECT c.id FROM communities c
    JOIN community_memberships m ON m.community_id = c.id
   WHERE c.id = $1 AND m.user_id = $2 AND m.role IN ('admin', 'main_admin')
     FOR UPDATE OF c`;

// HU-51 · PA-51-01: avisa a todos sus miembros (menos a quien la elimina) antes de borrarla.
const NOTIFY_DELETED = `
  INSERT INTO notifications (recipient_id, type, related_kind, related_id)
  SELECT user_id, 'community_deleted', 'community', community_id
    FROM community_memberships WHERE community_id = $1 AND user_id <> $2`;

// RN-23: con ella se borran sus publicaciones, membresías, solicitudes y expulsiones (en cascada).
const DELETE = 'DELETE FROM communities WHERE id = $1';

const UNIQUE_NAME = 'communities_name_key';

function createCommunityRepository(pool) {
  async function inTransaction(work) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work(client);
      await client.query(result === null ? 'ROLLBACK' : 'COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /** El id de la comunidad nueva, o null si el nombre ya existe (RN-16, PA-14-02). */
  async function create(userId, { name, description, rules, access }) {
    try {
      return (await pool.query(CREATE, [userId, name, description, rules, access])).rows[0].id;
    } catch (error) {
      if (error.code === '23505' && error.constraint === UNIQUE_NAME) return null;
      throw error;
    }
  }

  async function find(communityId, viewerId) {
    return (await pool.query(FIND, [communityId, viewerId ?? null])).rows[0] ?? null;
  }

  async function list(viewerId, { limit, offset }) {
    const rows = (await pool.query(LIST, [viewerId ?? null, limit, offset])).rows;
    const items = rows.map((row) => {
      const community = { ...row };
      delete community.total;
      return community;
    });
    return { total: rows[0]?.total ?? 0, items };
  }

  async function findMine(userId) {
    return (await pool.query(MINE, [userId])).rows;
  }

  async function isAdmin(communityId, userId) {
    return (await pool.query(IS_ADMIN, [communityId, userId])).rowCount > 0;
  }

  async function saveImage(communityId, { data, type }) {
    return (await pool.query(SAVE_IMAGE, [communityId, data, type])).rows[0]?.imageUrl ?? null;
  }

  async function findImage(communityId) {
    return (await pool.query(FIND_IMAGE, [communityId])).rows[0] ?? null;
  }

  /**
   * HU-29 · Cambia lo indicado. null si no es administrador (o no existe) y 'nameTaken' si ya hay
   * otra comunidad con ese nombre (RN-16).
   */
  async function update(communityId, userId, changes) {
    try {
      return await inTransaction(async (client) => {
        if ((await client.query(LOCK_AS_ADMIN, [communityId, userId])).rowCount === 0) return null;
        const columns = {
          name: 'name',
          description: 'description',
          rules: 'rules',
          access: 'access',
        };
        const sets = [];
        const values = [communityId];
        for (const [key, column] of Object.entries(columns)) {
          if (key in changes) {
            values.push(changes[key]);
            sets.push(
              `${column} = $${values.length}${key === 'access' ? '::community_access' : ''}`,
            );
          }
        }
        // Las columnas salen de la lista fija de arriba; los valores van siempre como parámetros.
        await client.query(`UPDATE communities SET ${sets.join(', ')} WHERE id = $1`, values);
        return 'updated';
      });
    } catch (error) {
      if (error.code === '23505' && error.constraint === UNIQUE_NAME) return 'nameTaken';
      throw error;
    }
  }

  /** HU-51 · La elimina y avisa a sus miembros. false si no es administrador o no existe. */
  async function remove(communityId, userId) {
    const result = await inTransaction(async (client) => {
      if ((await client.query(LOCK_AS_ADMIN, [communityId, userId])).rowCount === 0) return null;
      await client.query(NOTIFY_DELETED, [communityId, userId]);
      await client.query(DELETE, [communityId]);
      return true;
    });
    return result === true;
  }

  return { create, find, list, findMine, isAdmin, saveImage, findImage, update, remove };
}

module.exports = { createCommunityRepository };
