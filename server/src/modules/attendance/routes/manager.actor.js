// Manager View access (Phase 0 gap: CI3 and the standalone app had no function key). Runs after
// the router's `authenticate` + ATTENDANCE.HUB:VIEW, and adds the function check: the signed-in
// Zamil employee must be the current supervisor of at least one current employee in
// XX_DIGI_EMP_MASTER, otherwise 403. The team is resolved once here and is the only scope the
// view reads (a manager never sees anyone outside their direct reports).
import { AppError } from '../../../shared/errors/AppError.js';

const NOT_A_MANAGER = 'Manager View is available to line managers only.';

/** @param {{ team(employeeNumber: string): Promise<object[]> }} manager */
export function createManagerActor(manager) {
  return async function attendanceManagerActor(req, _res, next) {
    try {
      const employeeNumber = String(req.auth?.employeeNumber ?? '').trim();
      if (!employeeNumber) throw new AppError(403, 'FORBIDDEN', NOT_A_MANAGER);
      const team = await manager.team(employeeNumber);
      if (team.length === 0) throw new AppError(403, 'FORBIDDEN', NOT_A_MANAGER);
      req.attendanceManager = Object.freeze({ employeeNumber, team: Object.freeze(team) });
      next();
    } catch (error) {
      next(error);
    }
  };
}
