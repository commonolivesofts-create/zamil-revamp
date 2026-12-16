// Dashboard (CI3 /): GET /dashboard -> the overview figures.
import { Router } from 'express';
import { PERMISSIONS } from '@attendance/shared';
import { requirePermission } from '../../auth/permissions';
import type { DashboardRepository } from './repository';

export function dashboardRoutes(deps: { dashboard: DashboardRepository }): Router {
  const router = Router();
  router.get('/dashboard', requirePermission(PERMISSIONS.DASHBOARD_VIEW), async (_req, res) => {
    res.json(await deps.dashboard.load());
  });
  return router;
}
