// HU-43 · Configurar la privacidad de mi cuenta (RI-02, RN-08, RN-09). Consultas fijas con
// parámetros. Un usuario sin fila en privacy_settings tiene los valores por defecto (público).

const FIND = `
  SELECT COALESCE(p.default_content_privacy, 'public') AS "defaultContentPrivacy",
         COALESCE(p.favorites_visibility, 'public') AS "favoritesVisibility"
    FROM users u LEFT JOIN privacy_settings p ON p.user_id = u.id
   WHERE u.id = $1 AND u.status = 'active'`;

// Solo cambia lo que se envía ($2 o $3 a null = se queda como estaba). Si no había fila, se crea.
// RN-09: no toca las reseñas ni los tableros que ya existen.
const SAVE = `
  INSERT INTO privacy_settings (user_id, default_content_privacy, favorites_visibility)
  VALUES ($1, COALESCE($2::privacy_level, 'public'), COALESCE($3::privacy_level, 'public'))
  ON CONFLICT (user_id) DO UPDATE
     SET default_content_privacy = COALESCE($2::privacy_level, privacy_settings.default_content_privacy),
         favorites_visibility = COALESCE($3::privacy_level, privacy_settings.favorites_visibility)`;

function createPrivacyRepository(pool) {
  /** Su configuración, o null si la cuenta ya no existe o está suspendida. */
  async function find(userId) {
    return (await pool.query(FIND, [userId])).rows[0] ?? null;
  }

  async function save(userId, { defaultContentPrivacy = null, favoritesVisibility = null }) {
    await pool.query(SAVE, [userId, defaultContentPrivacy, favoritesVisibility]);
  }

  return { find, save };
}

module.exports = { createPrivacyRepository };
