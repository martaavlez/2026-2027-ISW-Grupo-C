// Busca la foto de un artista: MusicBrainz → Wikidata → Wikimedia Commons.
// Se guarda la dirección de la miniatura y el crédito (autor y licencia), que la licencia exige.

const { MBID_PATTERN } = require('./catalog-repository');

const WIKIDATA_URL = /^https:\/\/www\.wikidata\.org\/wiki\/(Q[1-9][0-9]{0,11})$/;
// Commons sirve las fotos desde upload.wikimedia.org y, desde finales de 2026, las miniaturas
// también desde thumb.wikimedia.org (con parámetros utm_… al final, que se quitan).
const COMMONS_IMAGE_HOSTS = new Set(['upload.wikimedia.org', 'thumb.wikimedia.org']);
const MAX_CREDIT_LENGTH = 300;

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'", nbsp: ' ' };

/** El autor viene en HTML desde Commons: se deja solo el texto. */
function htmlToText(html) {
  return String(html ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (_, entity) => ENTITIES[entity])
    .replace(/\s+/g, ' ')
    .trim();
}

function wikidataIdFrom(relations) {
  for (const relation of relations) {
    const match = relation?.type === 'wikidata' && WIKIDATA_URL.exec(relation.url?.resource ?? '');
    if (match) return match[1];
  }
  return null;
}

/** «Foto: autor · licencia · Wikimedia Commons», sin pasar de 300 caracteres. */
function toCredit(author, license) {
  const parts = [htmlToText(author), htmlToText(license), 'Wikimedia Commons'].filter(Boolean);
  const credit = parts.join(' · ');
  return credit.length > MAX_CREDIT_LENGTH ? `${credit.slice(0, MAX_CREDIT_LENGTH - 1)}…` : credit;
}

function parseUrl(url) {
  if (typeof url !== 'string' || /\s/.test(url)) return null;
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

/** Solo se aceptan miniaturas https servidas por Wikimedia. */
function isCommonsUpload(url) {
  const parsed = parseUrl(url);
  return parsed?.protocol === 'https:' && COMMONS_IMAGE_HOSTS.has(parsed.hostname);
}

/** La dirección de la foto sin los parámetros de seguimiento (utm_…) que añade Commons. */
function withoutQuery(url) {
  const parsed = new URL(url);
  parsed.search = '';
  parsed.hash = '';
  return parsed.toString();
}

function createArtistImageFinder({ musicBrainz, wikimedia }) {
  /** Devuelve { imageUrl, credit } o null si el artista no tiene foto libre. */
  async function findImage(artistExternalId) {
    // Un identificador que no es de MusicBrainz no se puede buscar (MusicBrainz respondería 400).
    if (!MBID_PATTERN.test(artistExternalId ?? '')) return null;
    const wikidataId = wikidataIdFrom(await musicBrainz.getArtistUrlRelations(artistExternalId));
    if (!wikidataId) return null;
    const fileName = await wikimedia.getImageFileName(wikidataId);
    if (!fileName) return null;
    const info = await wikimedia.getImageInfo(fileName);
    if (!info || !isCommonsUpload(info.url)) return null;
    return { imageUrl: withoutQuery(info.url), credit: toCredit(info.author, info.license) };
  }

  return { findImage };
}

module.exports = { createArtistImageFinder, htmlToText, wikidataIdFrom, toCredit, isCommonsUpload };
