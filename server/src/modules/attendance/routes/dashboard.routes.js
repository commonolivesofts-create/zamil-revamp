// Dashboard (CI3 /): GET /dashboard -> the overview figures (shared, cached 60 s).
import { sendSuccess } from '../../../shared/responses/apiResponse.js';
import { PERMISSIONS } from '../attendance.constants.js';
import { emptyQuerySchema, validate } from '../attendance.validation.js';

export function registerDashboardRoutes({ router, authorize, dashboard }) {
  const { DASHBOARD_VIEW: view } = PERMISSIONS;
  router.get(
    '/dashboard',
    authorize(view.resource, view.action),
    validate({ query: emptyQuerySchema }),
    async (_req, res) => {
      sendSuccess(res, await dashboard.load());
    },
  );
}
