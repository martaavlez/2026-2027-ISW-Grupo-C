// HU-12 · Recomendaciones personalizadas (RN-20) y el ranking semanal que se muestra en su lugar
// cuando no hay datos (RN-19). La recomendación no se guarda: se calcula en cada consulta (RI-18).
// Consultas fijas con parámetros; $1 es siempre el usuario de la sesión.

const ARTIST_NAMES = (table, key, id) => `
  (SELECT coalesce(json_agg(json_build_object('id', a.id::text, 'name', a.name)
                            ORDER BY x.position, a.name), '[]'::json)
     FROM ${table} x JOIN artists a ON a.id = x.artist_id WHERE x.${key} = ${id})`;

// Perfil de gustos: el género de sus favoritos (canciones, álbumes y artistas) y de lo que ha
// valorado con 4 o más. Una canción sin género toma el de su álbum.
const TASTE = `
  WITH liked AS (
    SELECT COALESCE(s.genre, al.genre) AS genre
      FROM favorites f JOIN songs s ON s.id = f.song_id JOIN albums al ON al.id = s.album_id
     WHERE f.user_id = $1
    UNION ALL
    SELECT al.genre FROM favorites f JOIN albums al ON al.id = f.album_id WHERE f.user_id = $1
    UNION ALL
    SELECT ar.genre FROM favorites f JOIN artists ar ON ar.id = f.artist_id WHERE f.user_id = $1
    UNION ALL
    SELECT COALESCE(s.genre, al.genre)
      FROM reviews r JOIN songs s ON s.id = r.song_id JOIN albums al ON al.id = s.album_id
     WHERE r.author_id = $1 AND r.rating >= 4
    UNION ALL
    SELECT al.genre FROM reviews r JOIN albums al ON al.id = r.album_id
     WHERE r.author_id = $1 AND r.rating >= 4
  )
  SELECT genre, count(*)::int AS count
    FROM liked WHERE genre IS NOT NULL
   GROUP BY genre
   ORDER BY count DESC, genre`;

// Canciones y álbumes de un género ($2) que no ha valorado ni marcado como favoritos. Primero los
// de sus artistas favoritos; después, los de mejor valoración media (y, a igualdad, más valorados).
const CANDIDATES = `
  WITH fav_artists AS (SELECT artist_id FROM favorites WHERE user_id = $1 AND artist_id IS NOT NULL)
  SELECT * FROM (
    SELECT 'album' AS kind, al.id::text AS id, al.title, al.cover_url AS "coverUrl", al.genre,
           al.type AS "albumType", al.average_rating::float AS "averageRating",
           (SELECT count(*)::int FROM reviews r WHERE r.album_id = al.id AND r.status = 'visible')
             AS "ratingCount",
           EXISTS (SELECT 1 FROM album_artists x JOIN fav_artists fa ON fa.artist_id = x.artist_id
                    WHERE x.album_id = al.id) AS "byFavoriteArtist",
           ${ARTIST_NAMES('album_artists', 'album_id', 'al.id')} AS artists
      FROM albums al
     WHERE al.genre = $2
       AND NOT EXISTS (SELECT 1 FROM reviews r WHERE r.author_id = $1 AND r.album_id = al.id)
       AND NOT EXISTS (SELECT 1 FROM favorites f WHERE f.user_id = $1 AND f.album_id = al.id)
    UNION ALL
    SELECT 'song', s.id::text, s.title, al.cover_url, COALESCE(s.genre, al.genre), al.type,
           s.average_rating::float,
           (SELECT count(*)::int FROM reviews r WHERE r.song_id = s.id AND r.status = 'visible'),
           EXISTS (SELECT 1 FROM song_artists x JOIN fav_artists fa ON fa.artist_id = x.artist_id
                    WHERE x.song_id = s.id),
           ${ARTIST_NAMES('song_artists', 'song_id', 's.id')}
      FROM songs s JOIN albums al ON al.id = s.album_id
     WHERE COALESCE(s.genre, al.genre) = $2
       AND NOT EXISTS (SELECT 1 FROM reviews r WHERE r.author_id = $1 AND r.song_id = s.id)
       AND NOT EXISTS (SELECT 1 FROM favorites f WHERE f.user_id = $1 AND f.song_id = s.id)
  ) c
  ORDER BY "byFavoriteArtist" DESC, "averageRating" DESC NULLS LAST, "ratingCount" DESC,
           kind, id::bigint
  LIMIT $3`;

// RN-19 · Ranking semanal: media de las valoraciones de los últimos 7 días, con 3 como mínimo;
// de mayor a menor media y, si empatan, el que tiene más valoraciones. Las 10 primeras.
const WEEKLY = {
  albums: `
    SELECT 'album' AS kind, al.id::text AS id, al.title, al.cover_url AS "coverUrl",
           al.type AS "albumType", round(avg(r.rating), 1)::float AS "averageRating",
           count(*)::int AS "ratingCount", ${ARTIST_NAMES('album_artists', 'album_id', 'al.id')} AS artists
      FROM reviews r JOIN albums al ON al.id = r.album_id
     WHERE r.status = 'visible' AND COALESCE(r.updated_at, r.created_at) >= now() - interval '7 days'
     GROUP BY al.id
    HAVING count(*) >= 3
     ORDER BY avg(r.rating) DESC, count(*) DESC, al.id
     LIMIT 10`,
  songs: `
    SELECT 'song' AS kind, s.id::text AS id, s.title, al.cover_url AS "coverUrl",
           al.type AS "albumType", round(avg(r.rating), 1)::float AS "averageRating",
           count(*)::int AS "ratingCount", ${ARTIST_NAMES('song_artists', 'song_id', 's.id')} AS artists
      FROM reviews r JOIN songs s ON s.id = r.song_id JOIN albums al ON al.id = s.album_id
     WHERE r.status = 'visible' AND COALESCE(r.updated_at, r.created_at) >= now() - interval '7 days'
     GROUP BY s.id, al.cover_url, al.type
    HAVING count(*) >= 3
     ORDER BY avg(r.rating) DESC, count(*) DESC, s.id
     LIMIT 10`,
};

function createRecommendationRepository(pool) {
  /** Cuántas veces aparece cada género entre lo que le gusta (sin los que no tienen género). */
  async function findTaste(userId) {
    return (await pool.query(TASTE, [userId])).rows;
  }

  async function findCandidates(userId, genre, limit) {
    return (await pool.query(CANDIDATES, [userId, genre, limit])).rows;
  }

  async function findWeeklyRanking() {
    const [albums, songs] = await Promise.all([
      pool.query(WEEKLY.albums),
      pool.query(WEEKLY.songs),
    ]);
    return { albums: albums.rows, songs: songs.rows };
  }

  return { findTaste, findCandidates, findWeeklyRanking };
}

module.exports = { createRecommendationRepository, ARTIST_NAMES };
