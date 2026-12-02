// HU-12 · Ver recomendaciones personalizadas (RN-20). Quien mira sale siempre del token.
const { UnauthorizedError } = require('../auth/auth-errors');
const { safeImageUrl } = require('../catalog/catalog-service');

const RECOMMENDATIONS_SIZE = 10;
const LOGIN_REQUIRED = 'Inicia sesión para ver tus recomendaciones.';

/**
 * Reparte `total` huecos entre los géneros en la misma proporción que su peso (método del mayor
 * resto): con 60 % pop y 40 % rock y 10 huecos, 6 y 4.
 */
function shareSlots(taste, total) {
  const sum = taste.reduce((acc, { count }) => acc + count, 0);
  const shares = taste.map(({ genre, count }) => {
    const exact = (count * total) / sum;
    return { genre, slots: Math.floor(exact), rest: exact - Math.floor(exact) };
  });
  let left = total - shares.reduce((acc, share) => acc + share.slots, 0);
  [...shares]
    .sort((a, b) => b.rest - a.rest)
    .forEach((share) => {
      if (left > 0) {
        share.slots += 1;
        left -= 1;
      }
    });
  return shares.map(({ genre, slots }) => ({ genre, slots }));
}

// Lo que sale: sin el dato interno de si es de un artista favorito y con la carátula segura.
const clean = (item) => {
  const out = { ...item, coverUrl: safeImageUrl(item.coverUrl) };
  delete out.byFavoriteArtist;
  return out;
};

function createRecommendationService({ recommendations }) {
  async function weeklyRanking() {
    const ranking = await recommendations.findWeeklyRanking();
    return { albums: ranking.albums.map(clean), songs: ranking.songs.map(clean) };
  }

  /**
   * PA-12-01: según su perfil de gustos. PA-12-02 y PA-12-03: si no tiene favoritos ni
   * valoraciones de 4 o más, el ranking semanal en su lugar.
   */
  async function forViewer(viewerId) {
    if (!viewerId) throw new UnauthorizedError(LOGIN_REQUIRED);
    const taste = await recommendations.findTaste(viewerId);
    // Por qué sale el ranking: no hay datos para sus gustos o ya conoce todo lo que encaja.
    if (taste.length === 0) {
      return { mode: 'ranking', reason: 'noTaste', ranking: await weeklyRanking() };
    }

    const shares = shareSlots(taste, RECOMMENDATIONS_SIZE);
    const pools = await Promise.all(
      shares.map(({ genre }) =>
        recommendations.findCandidates(viewerId, genre, RECOMMENDATIONS_SIZE),
      ),
    );
    // Cada género recibe su parte; si a uno no le llega, lo que falta se rellena con los demás.
    const picked = shares.map(({ slots }, index) => pools[index].slice(0, slots));
    let missing = RECOMMENDATIONS_SIZE - picked.reduce((acc, items) => acc + items.length, 0);
    pools.forEach((pool, index) => {
      while (missing > 0 && picked[index].length < pool.length) {
        picked[index].push(pool[picked[index].length]);
        missing -= 1;
      }
    });
    const items = picked.flat();
    if (items.length === 0) {
      return { mode: 'ranking', reason: 'nothingNew', ranking: await weeklyRanking() };
    }
    return {
      mode: 'recommendations',
      // Los porcentajes, repartidos igual que los huecos, para que sumen siempre 100.
      taste: shareSlots(taste, 100).map(({ genre, slots }) => ({ genre, percent: slots })),
      items: items.map(clean),
    };
  }

  return { forViewer };
}

module.exports = { createRecommendationService, shareSlots, RECOMMENDATIONS_SIZE };
