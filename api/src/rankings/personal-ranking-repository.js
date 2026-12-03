// HU-44 · Ranking personal de un álbum (RI-20, RN-25). Consultas fijas con parámetros.
// No toca las reseñas: no cuenta para la valoración media ni para el ranking semanal (PA-44-05).
const { DEFAULT_PRIVACY } = require('../ratings/rating-repository');

const ALBUM_SONGS = `
  SELECT id::text AS id FROM songs WHERE album_id = $1 ORDER BY track_number NULLS LAST, title`;

const LOCK_ALBUM = 'SELECT id FROM albums WHERE id = $1 FOR UPDATE';

// RN-25: uno por usuario y álbum; si ya lo tiene, se cambia ese. RN-09: sin privacidad elegida
// ($3 NULL), la de por defecto al crearlo y la que ya tenía al cambiarlo.
const UPSERT = `
  INSERT INTO personal_rankings (author_id, album_id, privacy)
  VALUES ($1, $2, COALESCE($3::privacy_level, ${DEFAULT_PRIVACY}))
  ON CONFLICT (author_id, album_id)
  DO UPDATE SET privacy = COALESCE($3::privacy_level, personal_rankings.privacy), updated_at = now()
  RETURNING id, privacy, (xmax = 0) AS created`;

const CLEAR_SONGS = 'DELETE FROM personal_ranking_songs WHERE ranking_id = $1';

// Las canciones en el orden en que llegan: la primera es la número 1.
const ADD_SONGS = `
  INSERT INTO personal_ranking_songs (ranking_id, song_id, position)
  SELECT $1, song_id, position FROM unnest($2::bigint[]) WITH ORDINALITY AS t(song_id, position)`;

// La actividad hereda la privacidad del ranking (RN-08), para el inicio de quien la pueda ver.
const ADD_ACTIVITY = `
  INSERT INTO activities (user_id, type, album_id, privacy) VALUES ($1, 'personal_ranking', $2, $3)`;
const UPDATE_ACTIVITY = `
  UPDATE activities SET privacy = $3
   WHERE user_id = $1 AND type = 'personal_ranking' AND album_id = $2`;
const REMOVE_ACTIVITY = `
  DELETE FROM activities WHERE user_id = $1 AND type = 'personal_ranking' AND album_id = $2`;

const REMOVE = 'DELETE FROM personal_rankings WHERE author_id = $1 AND album_id = $2 RETURNING id';

const SONGS_OF = `
  (SELECT coalesce(json_agg(json_build_object('id', s.id::text, 'title', s.title)
                            ORDER BY x.position), '[]'::json)
     FROM personal_ranking_songs x JOIN songs s ON s.id = x.song_id WHERE x.ranking_id = p.id)`;

const SELECT_RANKING = `
  SELECT p.id::text AS id, p.privacy, p.created_at AS "createdAt", p.updated_at AS "updatedAt",
         u.username, u.name, u.photo_url AS "photoUrl", ${SONGS_OF} AS songs
    FROM personal_rankings p JOIN users u ON u.id = p.author_id`;

// RN-08: públicos para todos; "solo amigos" para el autor y sus amigos; privados solo para el
// autor. RN-12: con un bloqueo de por medio no se ven. $2 es quien mira (NULL si es un visitante).
const VISIBLE_TO_VIEWER = `
  (p.privacy = 'public'
   OR (p.privacy = 'friends' AND EXISTS (
         SELECT 1 FROM friendships f
          WHERE f.status = 'accepted'
            AND ((f.requester_id = $2 AND f.recipient_id = p.author_id)
              OR (f.recipient_id = $2 AND f.requester_id = p.author_id)))))
  AND NOT EXISTS (
    SELECT 1 FROM blocks b
     WHERE (b.blocker_id = p.author_id AND b.blocked_id = $2)
        OR (b.blocker_id = $2 AND b.blocked_id = p.author_id))`;

// Los de los demás, del más reciente al más antiguo; el de quien mira va aparte.
const OTHERS = `
  ${SELECT_RANKING}
   WHERE p.album_id = $1 AND p.author_id IS DISTINCT FROM $2 AND u.status = 'active'
     AND ${VISIBLE_TO_VIEWER}
   ORDER BY COALESCE(p.updated_at, p.created_at) DESC, p.id DESC
   LIMIT $3`;

const MINE = `${SELECT_RANKING} WHERE p.album_id = $1 AND p.author_id = $2`;

const BY_ID = `${SELECT_RANKING} WHERE p.id = $1`;

// Pestaña Reseñas del perfil: los suyos que puede ver quien mira (`levels`, RN-08).
const OF_USER = `
  SELECT p.id::text AS id, p.privacy, p.created_at AS "createdAt",
         al.id::text AS "albumId", al.title AS "albumTitle", al.cover_url AS "coverUrl",
         ${SONGS_OF} AS songs
    FROM personal_rankings p JOIN albums al ON al.id = p.album_id
   WHERE p.author_id = $1 AND p.privacy = ANY($2::privacy_level[])
   ORDER BY COALESCE(p.updated_at, p.created_at) DESC, p.id DESC
   LIMIT $3`;

function createPersonalRankingRepository(pool) {
  /** Ids de las canciones del álbum, o null si el álbum no existe. */
  async function findAlbumSongs(albumId) {
    const album = await pool.query('SELECT 1 FROM albums WHERE id = $1', [albumId]);
    if (album.rowCount === 0) return null;
    return (await pool.query(ALBUM_SONGS, [albumId])).rows.map((row) => row.id);
  }

  /** Lo de quien mira y los de los demás que puede ver. */
  async function findForAlbum(albumId, viewerId, limit) {
    const [mine, others] = await Promise.all([
      viewerId ? pool.query(MINE, [albumId, viewerId]) : { rows: [] },
      pool.query(OTHERS, [albumId, viewerId, limit]),
    ]);
    return { mine: mine.rows[0] ?? null, items: others.rows };
  }

  /**
   * Crea o cambia su ranking con las canciones en ese orden, y apunta la actividad, en una
   * transacción. Devuelve el ranking o null si el álbum no existe.
   */
  async function save({ userId, albumId, songIds, privacy }) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      if ((await client.query(LOCK_ALBUM, [albumId])).rowCount === 0) {
        await client.query('ROLLBACK');
        return null;
      }
      const saved = (await client.query(UPSERT, [userId, albumId, privacy])).rows[0];
      await client.query(CLEAR_SONGS, [saved.id]);
      await client.query(ADD_SONGS, [saved.id, songIds]);
      await client.query(saved.created ? ADD_ACTIVITY : UPDATE_ACTIVITY, [
        userId,
        albumId,
        saved.privacy,
      ]);
      const ranking = (await client.query(BY_ID, [saved.id])).rows[0];
      await client.query('COMMIT');
      return { ranking, created: saved.created };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /** Borra su ranking del álbum y su actividad. false si no tenía. */
  async function remove(userId, albumId) {
    const removed = await pool.query(REMOVE, [userId, albumId]);
    if (removed.rowCount === 0) return false;
    await pool.query(REMOVE_ACTIVITY, [userId, albumId]);
    return true;
  }

  /** Los rankings de un usuario que se pueden ver con esos niveles de privacidad. */
  async function findOfUser(userId, levels, limit) {
    return (await pool.query(OF_USER, [userId, levels, limit])).rows;
  }

  return { findAlbumSongs, findForAlbum, save, remove, findOfUser };
}

module.exports = { createPersonalRankingRepository };
