require('dotenv').config({ quiet: true });

const { DEFAULT_GENRES, parseGenres } = require('./catalog-import/genres');

const isProduction = process.env.NODE_ENV === 'production';

function toInteger(value, fallback) {
  const number = Number.parseInt(value, 10);
  return Number.isNaN(number) ? fallback : number;
}

// RNF-11: la clave que firma los tokens. En producción es obligatoria y larga,
// porque con ella cualquiera podría fabricar un token válido.
function readJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (isProduction && (!secret || secret.length < 32)) {
    throw new Error('JWT_SECRET es obligatoria en producción y debe tener al menos 32 caracteres');
  }
  return secret || 'solo-para-desarrollo-no-usar-en-produccion';
}

// RNF-12: qué web puede llamar a la API. En producción hay que decirlo; sin ella, cualquier
// página podría usar la API desde el navegador de quien tenga la sesión abierta.
// Se pueden dar varias separadas por comas (por ejemplo, la web publicada y la de pruebas).
function readCorsOrigin() {
  const origins = (process.env.CORS_ORIGIN ?? '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  if (isProduction && (origins.length === 0 || origins.includes('*'))) {
    throw new Error('CORS_ORIGIN es obligatoria en producción y no puede ser *');
  }
  if (origins.length === 0) return '*';
  return origins.length === 1 ? origins[0] : origins;
}

const config = {
  port: Number(process.env.PORT) || 3000,
  databaseUrl: process.env.DATABASE_URL,
  corsOrigin: readCorsOrigin(),
  // Servidores intermedios de confianza delante de la API (1 en Render o Vercel). Así los límites
  // de peticiones cuentan por la IP de cada usuario y no por la del servidor intermedio.
  trustProxy: Math.max(0, toInteger(process.env.TRUST_PROXY, 0)),
  jwtSecret: readJwtSecret(),
  jwtExpiresIn: '24h',
  // Intentos permitidos por IP en las rutas de autenticación (frena ataques de fuerza bruta).
  authRateLimit: {
    windowMs: 15 * 60 * 1000,
    limit: toInteger(process.env.AUTH_RATE_LIMIT, 20),
  },
  // Peticiones por IP y minuto a las páginas públicas del catálogo (frena la descarga masiva).
  readRateLimit: {
    windowMs: 60 * 1000,
    limit: toInteger(process.env.READ_RATE_LIMIT, 120),
  },
  musicBrainz: {
    baseUrl: process.env.MUSICBRAINZ_BASE_URL || 'https://musicbrainz.org/ws/2',
    // RNF-10: MusicBrainz exige que cada aplicación se identifique con su User-Agent.
    userAgent:
      process.env.MUSICBRAINZ_USER_AGENT ||
      'Repeat/1.0.0 ( https://github.com/martaavlez/2026-2027-ISW-Grupo-C )',
  },
  catalogImport: {
    enabled: process.env.IMPORT_ENABLED === 'true',
    genres: parseGenres(process.env.IMPORT_GENRES || DEFAULT_GENRES),
    initialLimitPerGenre: toInteger(process.env.IMPORT_INITIAL_LIMIT_PER_GENRE, 500),
    dailyLimitPerGenre: toInteger(process.env.IMPORT_DAILY_LIMIT_PER_GENRE, 1000),
    dailyHour: toInteger(process.env.IMPORT_DAILY_HOUR, 3),
    // Artistas a los que se busca foto en cada importación diaria (unas 3 peticiones cada uno).
    artistImagesPerRun: toInteger(process.env.IMPORT_ARTIST_IMAGES_PER_RUN, 200),
  },
};

module.exports = config;
