// HU-15 · Ranking semanal (RN-19). Se calcula una vez al día y se guarda en weekly_rankings: la
// primera consulta de cada día (hora de Madrid) lo calcula y las siguientes leen lo guardado.
// Consultas fijas con parámetros.
const { ARTIST_NAMES } = require('../home/recommendation-repository');

// Inicio del día de hoy en Madrid: es la fecha con la que se guarda el cálculo del día.
const TODAY = `(date_trunc('day', now() AT TIME ZONE 'Europe/Madrid') AT TIME ZONE 'Europe/Madrid')`;

// RN-19: media de las valoraciones de los últimos 7 días, con 3 como mínimo; de mayor a menor
// media y, si empatan, la que tiene más valoraciones. Las 10 primeras. Si otra petición ya lo ha
// guardado hoy, no se repite (ON CONFLICT).
const CALCULATE = {
  albums: `
    INSERT INTO weekly_rankings (calculated_at, kind, position, album_id, average_rating, rating_count)
    SELECT ${TODAY}, 'albums', row_number() OVER (ORDER BY average DESC, count DESC, id), id,
           round(average, 1), count
      FROM (SELECT r.album_id AS id, avg(r.rating) AS average, count(*)::int AS count
              FROM reviews r
             WHERE r.album_id IS NOT NULL AND r.status = 'visible'
               AND COALESCE(r.updated_at, r.created_at) >= now() - interval '7 days'
             GROUP BY r.album_id
            HAVING count(*) >= 3
             ORDER BY average DESC, count DESC, id
             LIMIT 10) best
     WHERE NOT EXISTS (SELECT 1 FROM weekly_rankings
                        WHERE calculated_at = ${TODAY} AND kind = 'albums')
    ON CONFLICT DO NOTHING`,
  songs: `
    INSERT INTO weekly_rankings (calculated_at, kind, position, song_id, average_rating, rating_count)
    SELECT ${TODAY}, 'songs', row_number() OVER (ORDER BY average DESC, count DESC, id), id,
           round(average, 1), count
      FROM (SELECT r.song_id AS id, avg(r.rating) AS average, count(*)::int AS count
              FROM reviews r
             WHERE r.song_id IS NOT NULL AND r.status = 'visible'
               AND COALESCE(r.updated_at, r.created_at) >= now() - interval '7 days'
             GROUP BY r.song_id
            HAVING count(*) >= 3
             ORDER BY average DESC, count DESC, id
             LIMIT 10) best
     WHERE NOT EXISTS (SELECT 1 FROM weekly_rankings
                        WHERE calculated_at = ${TODAY} AND kind = 'songs')
    ON CONFLICT DO NOTHING`,
};

// Lo guardado hoy, con lo que hace falta para la lista (título, carátula y artistas).
const SAVED = {
  albums: `
    SELECT 'album' AS kind, al.id::text AS id, al.title, al.cover_url AS "coverUrl",
           al.type AS "albumType", w.average_rating::float AS "averageRating",
           w.rating_count AS "ratingCount",
           ${ARTIST_NAMES('album_artists', 'album_id', 'al.id')} AS artists
      FROM weekly_rankings w JOIN albums al ON al.id = w.album_id
     WHERE w.calculated_at = ${TODAY} AND w.kind = 'albums'
     ORDER BY w.position`,
  songs: `
    SELECT 'song' AS kind, s.id::text AS id, s.title, al.cover_url AS "coverUrl",
           al.type AS "albumType", w.average_rating::float AS "averageRating",
           w.rating_count AS "ratingCount",
           ${ARTIST_NAMES('song_artists', 'song_id', 's.id')} AS artists
      FROM weekly_rankings w JOIN songs s ON s.id = w.song_id JOIN albums al ON al.id = s.album_id
     WHERE w.calculated_at = ${TODAY} AND w.kind = 'songs'
     ORDER BY w.position`,
};

function createWeeklyRankingRepository(pool) {
  /** El ranking de hoy: lo calcula si aún no se ha hecho y devuelve lo guardado. */
  async function findToday() {
    await Promise.all([pool.query(CALCULATE.albums), pool.query(CALCULATE.songs)]);
    const [albums, songs] = await Promise.all([pool.query(SAVED.albums), pool.query(SAVED.songs)]);
    return { albums: albums.rows, songs: songs.rows };
  }

  return { findToday };
}

module.exports = { createWeeklyRankingRepository };
