// Resolves the signed-in Zamil user to a TrainingHub context. Runs after `authenticate` and
// `authorize('TRAINING_HUB.HUB', 'VIEW')`, so the caller already holds hub access. Replaces the
// hub's own login, JWT cookie and POST /auth/sso: the Zamil session is the only session.
import { permissionLabel } from '../access-control/authorization.service.js';
import { MODULE_CODE } from './trainingHub.constants.js';
import { thError } from './trainingHub.errors.js';
import { directory, systemClock } from './domain/context.js';

/**
 * @param {object} deps
 * @param {object} deps.store TrainingHub store
 * @param {{ effectivePermissions(userId): Promise<object[]> }} deps.authorizationService
 * @param {object} [deps.log]
 * @param {Function} [deps.clock]
 */
export function createTrainingHubActor({ store, authorizationService, log, clock }) {
  return async function trainingHubActor(req, _res, next) {
    try {
      const employeeNumber = String(req.auth?.employeeNumber ?? '').trim();
      if (!employeeNumber) {
        throw thError('FORBIDDEN', 'An active Zamil employee account is required.');
      }
      const base = { store, clock: clock ?? systemClock, log: req.log ?? log };
      const [dir, effective] = await Promise.all([
        directory(base),
        authorizationService.effectivePermissions(req.auth.userId),
      ]);
      const person = dir.byNumber.get(employeeNumber);
      if (!person?.active) {
        throw thError(
          'FORBIDDEN',
          'No active TrainingHub profile was found for this Zamil employee. Ask HR to sync the employee profile.',
        );
      }
      req.trainingHub = Object.freeze({
        ...base,
        actor: person.personId,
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
