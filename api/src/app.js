const cors = require('cors');
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const helmet = require('helmet');

const { createAccountRepository } = require('./account/account-repository');
const { createAccountService } = require('./account/account-service');
const { createBoardRepository } = require('./boards/board-repository');
const { createBoardService } = require('./boards/board-service');
const { createCommunityRepository } = require('./communities/community-repository');
const { createCommunityService } = require('./communities/community-service');
const { createMembershipRepository } = require('./communities/membership-repository');
const { createMembershipService } = require('./communities/membership-service');
const { createAuthService } = require('./auth/auth-service');
const { createCredentialsRepository } = require('./auth/credentials-repository');
const { createLoginService } = require('./auth/login-service');
const { createViewerResolver, optionalViewer } = require('./auth/viewer');
const { createCatalogRepository } = require('./catalog/catalog-repository');
const { createCatalogService } = require('./catalog/catalog-service');
const config = require('./config');
const { ApiError } = require('./errors');
const { createAccountRouter } = require('./routes/account');
const { createAuthRouter, createSessionRouter } = require('./routes/auth');
const { createBoardRouter } = require('./routes/boards');
const { createHomeRouter } = require('./routes/home');
const { createNotificationRouter } = require('./routes/notifications');
const { createNotificationRepository } = require('./notifications/notification-repository');
const { createNotificationService } = require('./notifications/notification-service');
const { createActivityRepository } = require('./home/activity-repository');
const { createActivityService } = require('./home/activity-service');
const { createRecommendationRepository } = require('./home/recommendation-repository');
const { createRecommendationService } = require('./home/recommendation-service');
const { createCommunityRouter } = require('./routes/communities');
const { createMembershipRouter } = require('./routes/memberships');
const { createPostRouter } = require('./routes/posts');
const { createPostRepository } = require('./posts/post-repository');
const { createPostService } = require('./posts/post-service');
const { createAdminRepository } = require('./admin/admin-repository');
const { createAdminService } = require('./admin/admin-service');
const { createAdminRouter } = require('./routes/admin');
const { createRankingRouter } = require('./routes/rankings');
const { createPersonalRankingRepository } = require('./rankings/personal-ranking-repository');
const { createRankingService } = require('./rankings/ranking-service');
const { createWeeklyRankingRepository } = require('./rankings/weekly-ranking-repository');
const { createCatalogRouter } = require('./routes/catalog');
const { createFavoriteRouter } = require('./routes/favorites');
const { createBlockRouter } = require('./routes/blocks');
const { createPrivacyRouter } = require('./routes/privacy');
const { createReportRouter } = require('./routes/reports');
const { createFollowRouter } = require('./routes/follows');
const { createFriendRouter } = require('./routes/friends');
const { createProfileRouter } = require('./routes/profile');
const { createRatingRouter } = require('./routes/ratings');
const { createReviewRouter } = require('./routes/reviews');
const { createSearchRouter } = require('./routes/search');
const { createSearchRepository } = require('./search/search-repository');
const { createSearchService } = require('./search/search-service');
const { createHealthRouter } = require('./routes/health');
const { createFavoriteRepository } = require('./favorites/favorite-repository');
const { createFavoriteService } = require('./favorites/favorite-service');
const { createBlockRepository } = require('./blocks/block-repository');
const { createPrivacyRepository } = require('./privacy/privacy-repository');
const { createPrivacyService } = require('./privacy/privacy-service');
const { createReportRepository } = require('./reports/report-repository');
const { createReportService } = require('./reports/report-service');
const { createBlockService } = require('./blocks/block-service');
const { createFollowRepository } = require('./follows/follow-repository');
const { createFollowService } = require('./follows/follow-service');
const { createFriendRepository } = require('./friends/friend-repository');
const { createFriendService } = require('./friends/friend-service');
const { createProfileRepository } = require('./profile/profile-repository');
const { createProfileService } = require('./profile/profile-service');
const { createRatingRepository } = require('./ratings/rating-repository');
const { createRatingService } = require('./ratings/rating-service');
const { createReviewRepository } = require('./reviews/review-repository');
const { createReviewService } = require('./reviews/review-service');
const { createUserRepository } = require('./users/user-repository');

// Comprobaciones de sesión por IP y minuto (más generoso: se hace cada vez que se abre la web).
const SESSION_CHECK_RATE_LIMIT = { windowMs: 60 * 1000, limit: 120 };

const tokenOptions = { secret: config.jwtSecret, expiresIn: config.jwtExpiresIn };

function createDefaultServices(db) {
  const users = createUserRepository(db.pool);
  const catalog = createCatalogRepository(db.pool);
  const reviews = createReviewRepository(db.pool);
  const ratings = createRatingRepository(db.pool);
  const favorites = createFavoriteRepository(db.pool);
  const profiles = createProfileRepository(db.pool);
  const friends = createFriendRepository(db.pool);
  return {
    accountService: createAccountService({ accounts: createAccountRepository(db.pool) }),
    boardService: createBoardService({ boards: createBoardRepository(db.pool), profiles }),
    recommendationService: createRecommendationService({
      recommendations: createRecommendationRepository(db.pool),
    }),
    activityService: createActivityService({ activity: createActivityRepository(db.pool) }),
    notificationService: createNotificationService({
      notifications: createNotificationRepository(db.pool),
    }),
    authService: createAuthService({ users, tokenOptions }),
    loginService: createLoginService({
      credentials: createCredentialsRepository(db.pool),
      tokenOptions,
    }),
    resolveViewer: createViewerResolver({ users, secret: config.jwtSecret }),
    catalogService: createCatalogService({ catalog, reviews, ratings, favorites }),
    favoriteService: createFavoriteService({ favorites }),
    profileService: createProfileService({ profiles, favorites, friends }),
    friendService: createFriendService({ friends, profiles }),
    followService: createFollowService({ follows: createFollowRepository(db.pool), profiles }),
    blockService: createBlockService({ blocks: createBlockRepository(db.pool), profiles }),
    privacyService: createPrivacyService({ privacy: createPrivacyRepository(db.pool) }),
    reportService: createReportService({ reports: createReportRepository(db.pool) }),
    communityService: createCommunityService({ communities: createCommunityRepository(db.pool) }),
    membershipService: createMembershipService({
      memberships: createMembershipRepository(db.pool),
    }),
    postService: createPostService({ posts: createPostRepository(db.pool) }),
    adminService: createAdminService({ admin: createAdminRepository(db.pool) }),
    rankingService: createRankingService({
      weekly: createWeeklyRankingRepository(db.pool),
      personal: createPersonalRankingRepository(db.pool),
    }),
    ratingService: createRatingService({ ratings, catalog }),
    reviewService: createReviewService({ reviews, catalog }),
    searchService: createSearchService({ searchRepository: createSearchRepository(db.pool) }),
  };
}

function createLimiter({ windowMs, limit }, message) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: message },
  });
}

const visitorOnly = async () => null;

// Solo los errores propios enseñan su mensaje; el resto es un 500 sin detalles internos.
// eslint-disable-next-line no-unused-vars
function handleError(error, req, res, next) {
  if (error instanceof ApiError) {
    const { errors, passwordRequirements } = error;
    return res.status(error.status).json({ error: error.message, errors, passwordRequirements });
  }
  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'El cuerpo de la petición no es JSON válido' });
  }
  if (error.type === 'entity.too.large') {
    return res.status(413).json({ error: 'La petición es demasiado grande' });
  }
  console.error(error);
  return res.status(500).json({ error: 'Error interno del servidor' });
}

/**
 * Crea la aplicación Express. Los servicios y el límite de intentos se pueden
 * sustituir en los tests; si no se pasan, se usan los reales.
 */
function createApp({
  db,
  services = createDefaultServices(db),
  authRateLimit = config.authRateLimit,
  readRateLimit = config.readRateLimit,
  reviewPublishLimit,
  friendChangesLimit,
  followChangesLimit,
  blockChangesLimit,
  privacyChangesLimit,
  ratingChangesLimit,
  favoriteChangesLimit,
  reportLimit,
  communityChangesLimit,
  postChangesLimit,
  rankingChangesLimit,
  adminChangesLimit,
  profileChangesLimit,
  boardChangesLimit,
}) {
  const app = express();

  if (config.trustProxy > 0) app.set('trust proxy', config.trustProxy);
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigin }));
  app.use(express.json({ limit: '10kb' }));

  app.use('/health', createHealthRouter(db));
  // GET /auth/me se consulta al abrir la web: va antes del límite de intentos de /auth.
  app.use(
    '/auth/me',
    createLimiter(SESSION_CHECK_RATE_LIMIT, 'Demasiadas peticiones. Espera un momento.'),
    createSessionRouter(services.loginService),
  );
  app.use(
    '/auth',
    createLimiter(authRateLimit, 'Demasiados intentos. Espera unos minutos y vuelve a probar.'),
    createAuthRouter(services.authService, services.loginService),
  );
  app.use(
    [
      '/albums',
      '/songs',
      '/artists',
      '/search',
      '/me',
      '/users',
      '/boards',
      '/reviews',
      '/communities',
      '/rankings',
      '/admin',
    ],
    createLimiter(readRateLimit, 'Demasiadas peticiones. Espera un momento y vuelve a probar.'),
    optionalViewer(services.resolveViewer ?? visitorOnly),
  );
  app.use(createCatalogRouter(services.catalogService));
  app.use(createRatingRouter(services.ratingService, ratingChangesLimit));
  app.use(createFavoriteRouter(services.favoriteService, favoriteChangesLimit));
  app.use(createProfileRouter(services.profileService));
  app.use(createReviewRouter(services.reviewService, reviewPublishLimit));
  app.use(createFriendRouter(services.friendService, friendChangesLimit));
  app.use(createFollowRouter(services.followService, followChangesLimit));
  app.use(createBlockRouter(services.blockService, blockChangesLimit));
  app.use(createPrivacyRouter(services.privacyService, privacyChangesLimit));
  app.use(createReportRouter(services.reportService, reportLimit));
  app.use(createCommunityRouter(services.communityService, communityChangesLimit));
  app.use(createMembershipRouter(services.membershipService, communityChangesLimit));
  app.use(createPostRouter(services.postService, postChangesLimit));
  app.use(createRankingRouter(services.rankingService, rankingChangesLimit));
  app.use(createAdminRouter(services.adminService, adminChangesLimit));
  app.use(createAccountRouter(services.accountService, profileChangesLimit));
  app.use(createBoardRouter(services.boardService, boardChangesLimit));
  app.use(createHomeRouter(services));
  app.use(createNotificationRouter(services.notificationService));
  app.use('/search', createSearchRouter(services.searchService));

  app.use((req, res) => {
    res.status(404).json({ error: 'Not found' });
  });
  app.use(handleError);

  return app;
}

module.exports = { createApp };
