import {
  POOLS,
  withConnection as defaultWithConnection,
  withTransaction as defaultWithTransaction,
} from '../../database/oracle.js';
import { AppError } from '../../shared/errors/AppError.js';
import * as defaultAuthRepository from './auth.repository.js';
import * as defaultSecurityStatusRepository from './securityStatus.repository.js';

/**
 * Strictly authorized database USER_IDs permitted to view and unlock locked accounts:
 * - ZAID.SAYYED (Employee 2172): 300000004800434
 * - SYED.TAFAZULL (Employee 2444): 300000004800408
 * - Alnawar.Al Qallaf (Employee 2493): 300000004802271
 */
export const AUTHORIZED_UNLOCK_USER_IDS = Object.freeze(
  new Set(['300000004800434', '300000004800408', '300000004802271']),
);

export const AUTHORIZED_UNLOCK_EMPLOYEE_NUMBERS = Object.freeze(new Set(['2172', '2444', '2493']));

export function isAuthorizedUnlocker(userId, employeeNumber = null) {
  if (
    userId !== null &&
    userId !== undefined &&
    AUTHORIZED_UNLOCK_USER_IDS.has(String(userId).trim())
  ) {
    return true;
  }
  if (
    employeeNumber !== null &&
    employeeNumber !== undefined &&
    AUTHORIZED_UNLOCK_EMPLOYEE_NUMBERS.has(String(employeeNumber).trim())
  ) {
    return true;
  }
  return false;
}

export function assertAuthorizedUnlocker(userId, employeeNumber = null) {
  if (!isAuthorizedUnlocker(userId, employeeNumber)) {
    throw new AppError(403, 'FORBIDDEN', 'You are not authorized to manage account lockouts');
  }
}

export function createAccountLockoutService({
  securityStatusRepository = defaultSecurityStatusRepository,
  authRepository = defaultAuthRepository,
  withConnection = defaultWithConnection,
  withTransaction = defaultWithTransaction,
} = {}) {
  return {
    async listLockedAccounts(actorUserId, actorEmployeeNumber = null) {
      return withConnection(POOLS.LOW, async (connection) => {
        let empNo = actorEmployeeNumber;
        if (!isAuthorizedUnlocker(actorUserId, empNo) && actorUserId) {
          empNo = await securityStatusRepository.findEmployeeNumberByUserId(
            connection,
            actorUserId,
          );
        }
        assertAuthorizedUnlocker(actorUserId, empNo);
        return securityStatusRepository.listLockedAccounts(connection);
      });
    },

    async unlockAccount({
      targetUserId,
      actorUserId,
      actorEmployeeNumber = null,
      reason,
      context = {},
    }) {
      const cleanReason = String(reason || '').trim() || 'Unlocked by authorized administrator';

      return withTransaction(POOLS.LOW, async (connection) => {
        let empNo = actorEmployeeNumber;
        if (!isAuthorizedUnlocker(actorUserId, empNo) && actorUserId) {
          empNo = await securityStatusRepository.findEmployeeNumberByUserId(
            connection,
            actorUserId,
          );
        }
        assertAuthorizedUnlocker(actorUserId, empNo);
        const unlocked = await securityStatusRepository.unlockAccount(connection, {
          userId: String(targetUserId),
          unlockedBy: String(actorUserId),
          unlockReason: cleanReason,
        });

        if (!unlocked) {
          throw new AppError(404, 'NOT_FOUND', 'Locked account not found or already unlocked');
        }

        await authRepository.resetFailedAttempts(connection, String(targetUserId));

        await securityStatusRepository.recordUserActivityAudit(connection, {
          userId: String(targetUserId),
          activityType: 'ACCOUNT_UNLOCKED',
          activityDescription: `Account unlocked by user ${actorUserId}. Reason: ${cleanReason}`,
          performedBy: String(actorUserId),
          ipAddress: context.ipAddress ?? null,
          userAgent: context.userAgent ?? null,
          requestId: context.requestId ?? null,
        });

        return { unlocked: true, userId: String(targetUserId) };
      });
    },
  };
}
