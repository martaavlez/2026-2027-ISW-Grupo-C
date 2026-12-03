const { Router } = require('express');
const { rateLimit } = require('express-rate-limit');

// Contra el abuso: como mucho 120 cambios del panel por IP cada 15 minutos.
const ADMIN_CHANGES_LIMIT = { windowMs: 15 * 60 * 1000, limit: 120 };

/**
 * Panel del administrador de la plataforma. Todas las rutas comprueban en el servicio que quien
 * llama es administrador (401 sin sesión, 403 si no lo es).
 * - Resumen: GET /admin/summary
 * - HU-13 · Denuncias de reseñas: GET /admin/reports?state=pending|resolved,
 *   POST /admin/reports/:id/accept y /reject
 * - HU-37 · Usuarios: GET /admin/users?q=&suspended=true, POST /admin/users/:username/suspend,
 *   DELETE /admin/users/:username/suspend
 * - HU-40 y HU-57 · Catálogo: PATCH y DELETE /admin/catalog/:kind/:id,
 *   GET /admin/catalog/:kind/:id/impact, GET /admin/exclusions
 * - Importaciones: GET /admin/imports
 */
function createAdminRouter(adminService, limit = ADMIN_CHANGES_LIMIT) {
  const router = Router();
  const limiter = rateLimit({
    ...limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Demasiados cambios seguidos en el panel. Espera unos minutos.' },
  });

  router.get('/admin/summary', async (req, res) => {
    res.json(await adminService.summary(req.viewerId));
  });
  router.get('/admin/reports', async (req, res) => {
    res.json(await adminService.reports(req.viewerId, req.query.state));
  });
  router.post('/admin/reports/:id/accept', limiter, async (req, res) => {
    res.json(await adminService.resolveReport(req.viewerId, req.params.id, 'accept'));
  });
  router.post('/admin/reports/:id/reject', limiter, async (req, res) => {
    res.json(await adminService.resolveReport(req.viewerId, req.params.id, 'reject'));
  });
  router.get('/admin/users', async (req, res) => {
    res.json(await adminService.users(req.viewerId, req.query));
  });
  router.post('/admin/users/:username/suspend', limiter, async (req, res) => {
    res.json(await adminService.suspend(req.viewerId, req.params.username, req.body));
  });
  router.delete('/admin/users/:username/suspend', limiter, async (req, res) => {
    res.json(await adminService.lift(req.viewerId, req.params.username));
  });
  router.get('/admin/catalog/:kind/:id/impact', async (req, res) => {
    res.json(await adminService.impact(req.viewerId, req.params.kind, req.params.id));
  });
  router.patch('/admin/catalog/:kind/:id', limiter, async (req, res) => {
    res.json(await adminService.updateItem(req.viewerId, req.params.kind, req.params.id, req.body));
  });
  router.delete('/admin/catalog/:kind/:id', limiter, async (req, res) => {
    res.json(await adminService.removeItem(req.viewerId, req.params.kind, req.params.id));
  });
  router.get('/admin/exclusions', async (req, res) => {
    res.json(await adminService.exclusions(req.viewerId));
  });
  router.get('/admin/imports', async (req, res) => {
    res.json(await adminService.imports(req.viewerId));
  });
  return router;
}

module.exports = { createAdminRouter, ADMIN_CHANGES_LIMIT };
