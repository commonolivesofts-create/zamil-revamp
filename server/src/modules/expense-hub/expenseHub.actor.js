// Resolves the signed-in Zamil user to an ExpenseHub context (`req.expenseHub`). Runs after
// `authenticate` and `authorize('EXPENSE_HUB.HUB', 'VIEW')`.
import { hubAccess, loadEmployee } from './auth/context.js';
import { EhError } from './expenseHub.errors.js';

/**
 * @param {object} deps
 * @param {object} deps.data data layer
 * @param {{ effectivePermissions(userId): Promise<object[]> }} deps.authorizationService
 * @param {string|null} [deps.devPersona] memory mode only: the demo person everyone acts as
 */
export function createExpenseHubActor({ data, authorizationService, devPersona = null }) {
  return async function expenseHubActor(req, _res, next) {
    try {
      const personNumber = devPersona ?? String(req.auth?.employeeNumber ?? '').trim();
      if (!personNumber) {
        throw new EhError('FORBIDDEN', 'An active Zamil employee account is required.');
      }
      const { userId } = req.auth;
      const [employee, effective] = await Promise.all([
        data.read((r) => loadEmployee(r, personNumber)),
        authorizationService.effectivePermissions(userId),
      ]);
      if (!employee) {
        throw new EhError(
          'FORBIDDEN',
          'No active Expense Hub profile was found for this Zamil employee. Ask an administrator to sync the employee profile.',
          { reason: 'NO_PROFILE' },
        );
      }
      req.expenseHub = Object.freeze({
        userId: String(userId),
        personId: employee.personId,
        employee,
        ...hubAccess(effective),
      });
      next();
    } catch (error) {
      next(error);
    }
  };
}
