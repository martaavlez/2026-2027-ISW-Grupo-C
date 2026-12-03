// HU-15 · Consultar el ranking semanal (PA-15-01 a 05) y HU-44 · Crear mi ranking personal de un
// álbum (PA-44-01 a 07). Quien mira sale siempre del token.
const { UnauthorizedError } = require('../auth/auth-errors');
const { parseId, safeImageUrl } = require('../catalog/catalog-service');
const { NotFoundError, ValidationError } = require('../errors');
const { PRIVACY_LEVELS } = require('../reviews/review-rules');

const MIN_SONGS = 3; // RN-25
const OTHERS_SHOWN = 20;
const SONG_ID = /^[1-9][0-9]{0,18}$/;

const MESSAGES = {
  login: 'Inicia sesión para crear tu ranking del álbum.',
  albumNotFound: 'El álbum no existe',
  noRanking: 'No tienes un ranking de este álbum.',
  songsMissing: 'Elige las canciones de tu ranking.',
  tooFew: `Elige al menos ${MIN_SONGS} canciones para tu ranking.`,
  albumTooShort: `Este álbum tiene menos de ${MIN_SONGS} canciones y no se puede hacer un ranking.`,
  repeated: 'No puedes repetir canciones en el ranking.',
  notInAlbum: 'Solo puedes elegir canciones de este álbum.',
  privacyInvalid: 'Elige quién puede ver el ranking: público, solo amigos o privado.',
};

/**
 * RN-25: entre 3 y todas las canciones del álbum, sin repetir y solo de ese álbum. La privacidad
 * es opcional (RN-09). Devuelve { songIds, privacy } o lanza ValidationError.
 */
function parseRanking(input, albumSongIds) {
  const songIds = input?.songIds;
  const privacy = input?.privacy;
  const errors = {};
  if (privacy !== undefined && !PRIVACY_LEVELS.includes(privacy)) {
    errors.privacy = MESSAGES.privacyInvalid;
  }
  if (albumSongIds.length < MIN_SONGS) errors.songIds = MESSAGES.albumTooShort;
  else if (!Array.isArray(songIds) || songIds.length === 0) errors.songIds = MESSAGES.songsMissing;
  else if (songIds.some((id) => typeof id !== 'string' || !SONG_ID.test(id))) {
    errors.songIds = MESSAGES.notInAlbum;
  } else if (new Set(songIds).size !== songIds.length) errors.songIds = MESSAGES.repeated;
  else if (songIds.some((id) => !albumSongIds.includes(id))) errors.songIds = MESSAGES.notInAlbum;
  else if (songIds.length < MIN_SONGS) errors.songIds = MESSAGES.tooFew;
  if (Object.keys(errors).length > 0) throw new ValidationError(errors);
  return { songIds, privacy: privacy ?? null };
}

const withCover = (item) => ({ ...item, coverUrl: safeImageUrl(item.coverUrl) });
const withPhoto = (ranking) => ranking && { ...ranking, photoUrl: safeImageUrl(ranking.photoUrl) };

function createRankingService({ weekly, personal }) {
  /** HU-15 · Las 10 canciones y los 10 álbumes mejor valorados de los últimos 7 días (RN-19). */
  async function weeklyRanking() {
    const ranking = await weekly.findToday();
    return { albums: ranking.albums.map(withCover), songs: ranking.songs.map(withCover) };
  }

  async function albumSongs(rawAlbumId) {
    const albumId = parseId(rawAlbumId);
    const songIds = await personal.findAlbumSongs(albumId);
    if (!songIds) throw new NotFoundError(MESSAGES.albumNotFound);
    return { albumId, songIds };
  }

  /** PA-44-01 y 06: el tuyo y los de los demás que puedes ver, en la ficha del álbum. */
  async function forAlbum(viewerId, rawAlbumId) {
    const { albumId, songIds } = await albumSongs(rawAlbumId);
    const { mine, items } = await personal.findForAlbum(albumId, viewerId ?? null, OTHERS_SHOWN);
    return {
      canCreate: songIds.length >= MIN_SONGS,
      minSongs: MIN_SONGS,
      mine: withPhoto(mine),
      items: items.map(withPhoto),
    };
  }

  /** PA-44-01 a 04 y 07: crea o cambia el tuyo; nunca hay dos del mismo álbum. */
  async function save(viewerId, rawAlbumId, input) {
    if (!viewerId) throw new UnauthorizedError(MESSAGES.login);
    const { albumId, songIds: albumSongIds } = await albumSongs(rawAlbumId);
    const { songIds, privacy } = parseRanking(input, albumSongIds);
    const saved = await personal.save({ userId: viewerId, albumId, songIds, privacy });
    if (!saved) throw new NotFoundError(MESSAGES.albumNotFound);
    return { created: saved.created, ranking: withPhoto(saved.ranking) };
  }

  /** PA-44-07: deja de aparecer en la ficha y en el perfil. */
  async function remove(viewerId, rawAlbumId) {
    if (!viewerId) throw new UnauthorizedError(MESSAGES.login);
    const albumId = parseId(rawAlbumId);
    if (!(await personal.remove(viewerId, albumId))) throw new NotFoundError(MESSAGES.noRanking);
    return { removed: true };
  }

  return { weeklyRanking, forAlbum, save, remove };
}

module.exports = { createRankingService, parseRanking, MESSAGES, MIN_SONGS };
