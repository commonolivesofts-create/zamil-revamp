// Resolves the signed-in Zamil user to an ExpenseHub context (`req.expenseHub`). Runs after
// `authenticate` and `authorize('EXPENSE_HUB.HUB', 'VIEW')`. The Zamil session is the only session:
// the hub's own login, cookie and POST /auth/sso are gone.
import { permissionLabel } from '../access-control/authorization.service.js';
import { loadAuthContext } from './auth/context.js';
import { EhError } from './expenseHub.errors.js';
import { riyadhDate } from './lib/dates.js';

const MODULE_CODE = 'EXPENSE_HUB';

/**
 * @param {object} deps
 * @param {object} deps.data data layer
 * @param {{ effectivePermissions(userId): Promise<object[]> }} deps.authorizationService
 * @param {() => Date} deps.clock
 * @param {string|null} [deps.devPersona] memory mode only: the demo person everyone acts as
 */
export function createExpenseHubActor({ data, authorizationService, clock, devPersona = null }) {
  return async function expenseHubActor(req, _res, next) {
    try {
      const personNumber = devPersona ?? String(req.auth?.employeeNumber ?? '').trim();
      if (!personNumber) {
        throw new EhError('FORBIDDEN', 'An active Zamil employee account is required.');
      }
      const [context, effective] = await Promise.all([
        data.read((r) => loadAuthContext(r, personNumber, riyadhDate(clock()))),
        authorizationService.effectivePermissions(req.auth.userId),
      ]);
      if (!context) {
        throw new EhError(
          'FORBIDDEN',
          'No active Expense Hub profile was found for this Zamil employee. Ask an administrator to sync the employee profile.',
          { reason: 'NO_PROFILE' },
        );
      }
      req.expenseHub = Object.freeze({
        ...context,
        permissions: Object.freeze(
          effective.filter((p) => p.moduleCode === MODULE_CODE).map(permissionLabel),
        ),
      });
      next();
    } catch (error) {
      next(error);
    }
  };
}
