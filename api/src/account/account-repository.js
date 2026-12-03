const { recalculateAverage } = require('../ratings/rating-repository');

// HU-45 · Editar mi perfil: nombre, biografía y foto del usuario (RI-01). HU-60 · Su compañero.
// Consultas fijas con parámetros; $1 es siempre el usuario del token.

const UPDATE_PROFILE = `
  UPDATE users SET name = $2, bio = $3
   WHERE id = $1 AND status = 'active'
  RETURNING name, bio`;

// La foto se guarda en la base de datos y se sirve desde la API; photo_url apunta a ella, con
// la hora del cambio para que el navegador no muestre la anterior.
const SAVE_PHOTO = `
  UPDATE users
     SET photo_data = $2, photo_type = $3,
         photo_url = '/users/' || username || '/photo?v=' || floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint
   WHERE id = $1 AND status = 'active'
  RETURNING photo_url AS "photoUrl"`;

const REMOVE_PHOTO = `
  UPDATE users SET photo_data = NULL, photo_type = NULL, photo_url = NULL
   WHERE id = $1 AND status = 'active'
  RETURNING id`;

const PHOTO = `
  SELECT photo_data AS data, photo_type AS type
    FROM users
   WHERE lower(username) = lower($1) AND status = 'active' AND photo_data IS NOT NULL`;

// HU-60 · El gusanillo que le acompaña en el perfil.
const UPDATE_COMPANION = `
  UPDATE users SET companion = $2
   WHERE id = $1 AND status = 'active'
  RETURNING companion`;

// ---------- HU-19 · Eliminar mi cuenta ----------

const PASSWORD_HASH = `SELECT password_hash AS "passwordHash" FROM users WHERE id = $1 AND status = 'active'`;

// Sus comunidades en las que es administrador, con cuántos administradores más tienen.
const ADMIN_OF = `
  SELECT m.community_id, m.role, c.name,
         (SELECT o.user_id FROM community_memberships o
           WHERE o.community_id = m.community_id AND o.user_id <> m.user_id
             AND o.role IN ('admin', 'main_admin')
           ORDER BY o.joined_at, o.user_id LIMIT 1) AS next_admin
    FROM community_memberships m JOIN communities c ON c.id = m.community_id
   WHERE m.user_id = $1 AND m.role IN ('admin', 'main_admin')
     FOR UPDATE OF m`;

// RN-24: si era el administrador principal, lo pasa a ser el administrador más antiguo.
const PROMOTE = `
  UPDATE community_memberships SET role = 'main_admin' WHERE community_id = $1 AND user_id = $2`;

// Los discos y canciones que valoró: al borrarse sus reseñas hay que recalcular su media (RN-07).
const RATED = `
  SELECT album_id, song_id FROM reviews WHERE author_id = $1 AND status = 'visible'`;

// RN-23: con la cuenta se borra en cascada todo lo suyo (reseñas, rankings, tableros, favoritos,
// membresías, seguimientos, amistades, bloqueos, avisos…).
const DELETE_USER = `DELETE FROM users WHERE id = $1 AND role = 'user'`;

function createAccountRepository(pool) {
  /** Cambia el nombre y la biografía. null si la cuenta ya no está activa. */
  async function updateProfile(userId, { name, bio }) {
    return (await pool.query(UPDATE_PROFILE, [userId, name, bio])).rows[0] ?? null;
  }

  /** Guarda la foto y devuelve su dirección. null si la cuenta ya no está activa. */
  async function savePhoto(userId, { data, type }) {
    return (await pool.query(SAVE_PHOTO, [userId, data, type])).rows[0]?.photoUrl ?? null;
  }

  async function removePhoto(userId) {
    return (await pool.query(REMOVE_PHOTO, [userId])).rowCount > 0;
  }

  /** La foto subida de un usuario activo, o null. */
  async function findPhoto(username) {
    return (await pool.query(PHOTO, [username])).rows[0] ?? null;
  }

  /** HU-60 · Cambia su compañero. null si la cuenta ya no está activa. */
  async function updateCompanion(userId, companion) {
    return (await pool.query(UPDATE_COMPANION, [userId, companion])).rows[0]?.companion ?? null;
  }

  async function findPasswordHash(userId) {
    return (await pool.query(PASSWORD_HASH, [userId])).rows[0]?.passwordHash ?? null;
  }

  /**
   * HU-19 · Borra la cuenta en una transacción. Devuelve { lastAdminOf: [nombres] } si es el único
   * administrador de alguna comunidad (PA-19-02, no borra nada), { deleted: false } si no existe
   * y { deleted: true } si la ha borrado.
   */
  async function deleteAccount(userId) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const adminOf = (await client.query(ADMIN_OF, [userId])).rows;
      const alone = adminOf.filter((community) => !community.next_admin);
      if (alone.length > 0) {
        await client.query('ROLLBACK');
        return { lastAdminOf: alone.map((community) => community.name) };
      }
      const rated = (await client.query(RATED, [userId])).rows;
      const deleted = (await client.query(DELETE_USER, [userId])).rowCount > 0;
      // Después de borrarle, para no tener dos administradores principales a la vez.
      for (const community of adminOf.filter((c) => c.role === 'main_admin')) {
        await client.query(PROMOTE, [community.community_id, community.next_admin]);
      }
      for (const { album_id: albumId, song_id: songId } of rated) {
        await recalculateAverage(client, albumId ? 'album' : 'song', albumId ?? songId);
      }
      await client.query('COMMIT');
      return { deleted };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  return {
    updateProfile,
    savePhoto,
    removePhoto,
    findPhoto,
    updateCompanion,
    findPasswordHash,
    deleteAccount,
  };
}

module.exports = { createAccountRepository };
