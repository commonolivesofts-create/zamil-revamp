import oracledb from 'oracledb';

const ID_AS_STRING = { type: oracledb.STRING };

const SELECT_FOR_UPDATE_SQL = `
  SELECT security_id,
         user_id,
         employee_number,
         username,
         failed_login_attempts,
         is_locked,
         CASE WHEN last_failed_login_at IS NOT NULL
               AND TRUNC(CAST(last_failed_login_at AT TIME ZONE 'Asia/Riyadh' AS DATE))
                   < TRUNC(CAST(SYSTIMESTAMP AT TIME ZONE 'Asia/Riyadh' AS DATE))
              THEN 1 ELSE 0 END AS is_new_day
    FROM user_security_status
   WHERE user_id = :userId
     FOR UPDATE`;

const INSERT_SECURITY_STATUS_SQL = `
  INSERT INTO user_security_status (
    user_id,
    employee_number,
    username,
    failed_login_attempts,
    is_locked,
    created_at,
    updated_at
  ) VALUES (
    :userId,
    :employeeNumber,
    :username,
    0,
    'N',
    SYSTIMESTAMP,
    SYSTIMESTAMP
  )`;

const UPDATE_FAILED_ATTEMPT_SQL = `
  UPDATE user_security_status
     SET failed_login_attempts = :failedAttempts,
         last_failed_login_at = SYSTIMESTAMP,
         is_locked = :isLocked,
         locked_at = CASE WHEN :isLocked = 'Y' THEN SYSTIMESTAMP ELSE locked_at END,
         lock_reason = CASE WHEN :isLocked = 'Y' THEN :lockReason ELSE lock_reason END,
         updated_at = SYSTIMESTAMP
   WHERE user_id = :userId`;

const RESET_ON_SUCCESS_MERGE_SQL = `
  MERGE INTO user_security_status target
  USING (SELECT :userId AS user_id,
                :employeeNumber AS employee_number,
                :username AS username
           FROM DUAL) src
     ON (target.user_id = src.user_id)
   WHEN MATCHED THEN
     UPDATE SET failed_login_attempts = 0,
                last_successful_login_at = SYSTIMESTAMP,
                updated_at = SYSTIMESTAMP
      WHERE target.is_locked = 'N'
   WHEN NOT MATCHED THEN
     INSERT (
       user_id,
       employee_number,
       username,
       failed_login_attempts,
       is_locked,
       last_successful_login_at,
       created_at,
       updated_at
     ) VALUES (
       src.user_id,
       src.employee_number,
       src.username,
       0,
       'N',
       SYSTIMESTAMP,
       SYSTIMESTAMP,
       SYSTIMESTAMP
     )`;

const LIST_LOCKED_ACCOUNTS_SQL = `
  SELECT uss.security_id,
         uss.user_id,
         uss.employee_number,
         uss.username,
         e.full_name,
         uss.failed_login_attempts,
         uss.is_locked,
         uss.last_failed_login_at,
         uss.locked_at,
         uss.lock_reason,
         uss.unlocked_at,
         uss.unlocked_by,
         uss.unlock_reason,
         uss.updated_at
    FROM user_security_status uss
    LEFT JOIN xx_digi_emp_master e
      ON e.employee_number = uss.employee_number
   WHERE uss.is_locked = 'Y'
   ORDER BY uss.locked_at DESC NULLS LAST, uss.updated_at DESC`;

const UNLOCK_ACCOUNT_SQL = `
  UPDATE user_security_status
     SET is_locked = 'N',
         failed_login_attempts = 0,
         unlocked_at = SYSTIMESTAMP,
         unlocked_by = :unlockedBy,
         unlock_reason = :unlockReason,
         updated_at = SYSTIMESTAMP
   WHERE user_id = :userId
     AND is_locked = 'Y'`;

const INSERT_USER_ACTIVITY_AUDIT_SQL = `
  INSERT INTO user_activity_audit (
    user_id,
    event_category,
    action_type,
    action_description,
    module_name,
    entity_type,
    record_id,
    ip_address,
    user_agent,
    request_id,
    status,
    performed_by,
    created_at
  ) VALUES (
    :userId,
    :eventCategory,
    :actionType,
    :actionDescription,
    :moduleName,
    :entityType,
    :recordId,
    :ipAddress,
    :userAgent,
    :requestId,
    :status,
    :performedBy,
    SYSTIMESTAMP
  )`;

/**
 * Ensures a USER_SECURITY_STATUS row exists and locks it with SELECT ... FOR UPDATE.
 * Handles concurrent first-time inserts safely by catching ORA-00001 and re-selecting.
 */
async function lockSecurityStatusRow(connection, { userId, employeeNumber, username }) {
  let result = await connection.execute(
    SELECT_FOR_UPDATE_SQL,
    { userId },
    { outFormat: oracledb.OUT_FORMAT_OBJECT, fetchInfo: { USER_ID: ID_AS_STRING } },
  );

  if (result.rows.length > 0) {
    return result.rows[0];
  }

  try {
    await connection.execute(INSERT_SECURITY_STATUS_SQL, {
      userId,
      employeeNumber: employeeNumber || 'UNKNOWN',
      username: username || 'UNKNOWN',
    });
  } catch (err) {
    // ORA-00001: unique constraint violated by a concurrent insert; re-select FOR UPDATE.
    if (err?.errorNum !== 1) throw err;
  }

  result = await connection.execute(
    SELECT_FOR_UPDATE_SQL,
    { userId },
    { outFormat: oracledb.OUT_FORMAT_OBJECT, fetchInfo: { USER_ID: ID_AS_STRING } },
  );
  return result.rows[0] ?? null;
}

/**
 * Atomically records a failed login attempt in USER_SECURITY_STATUS using SELECT ... FOR UPDATE.
 * Locks the account on the 5th consecutive failure. Returns null if already locked.
 */
export async function recordFailedAttempt(
  connection,
  {
    userId,
    employeeNumber,
    username,
    maxFailures = 5,
    lockReason = 'Account locked after 5 consecutive failed login attempts',
  },
) {
  if (typeof connection?.execute !== 'function') return null;
  const row = await lockSecurityStatusRow(connection, { userId, employeeNumber, username });
  if (!row || row.IS_LOCKED === 'Y') {
    return null;
  }

  const baseAttempts = row.IS_NEW_DAY === 1 ? 0 : Number(row.FAILED_LOGIN_ATTEMPTS || 0);
  const nextAttempts = Math.min(baseAttempts + 1, maxFailures);
  const shouldLock = nextAttempts >= maxFailures;

  await connection.execute(UPDATE_FAILED_ATTEMPT_SQL, {
    userId,
    failedAttempts: nextAttempts,
    isLocked: shouldLock ? 'Y' : 'N',
    lockReason,
  });

  return {
    failedAttempts: nextAttempts,
    locked: shouldLock,
  };
}

/**
 * Resets failed login attempts and records LAST_SUCCESSFUL_LOGIN_AT in USER_SECURITY_STATUS.
 */
export async function recordSuccessfulLogin(connection, { userId, employeeNumber, username }) {
  if (typeof connection?.execute !== 'function') return;
  await connection.execute(RESET_ON_SUCCESS_MERGE_SQL, {
    userId,
    employeeNumber: employeeNumber || 'UNKNOWN',
    username: username || 'UNKNOWN',
  });
}

/**
 * Looks up the authenticated user's employee_number from xx_zrv_users by user_id.
 */
export async function findEmployeeNumberByUserId(connection, userId) {
  const result = await connection.execute(
    `SELECT employee_number FROM xx_zrv_users WHERE user_id = :userId`,
    { userId: String(userId) },
    { outFormat: oracledb.OUT_FORMAT_OBJECT },
  );
  return result.rows[0]?.EMPLOYEE_NUMBER ?? null;
}

/**
 * Lists all currently locked accounts from USER_SECURITY_STATUS.
 */
export async function listLockedAccounts(connection) {
  const result = await connection.execute(
    LIST_LOCKED_ACCOUNTS_SQL,
    {},
    {
      outFormat: oracledb.OUT_FORMAT_OBJECT,
      fetchInfo: { USER_ID: ID_AS_STRING, UNLOCKED_BY: ID_AS_STRING },
    },
  );

  return result.rows.map((row) => ({
    securityId: row.SECURITY_ID,
    userId: row.USER_ID,
    employeeNumber: row.EMPLOYEE_NUMBER,
    username: row.USERNAME,
    employeeName: row.FULL_NAME ?? row.USERNAME,
    failedLoginAttempts: row.FAILED_LOGIN_ATTEMPTS,
    isLocked: row.IS_LOCKED,
    lastFailedLoginAt: row.LAST_FAILED_LOGIN_AT,
    lockedAt: row.LOCKED_AT,
    lockReason: row.LOCK_REASON,
    updatedAt: row.UPDATED_AT,
  }));
}

/**
 * Unlocks a locked account in USER_SECURITY_STATUS. Returns true if a locked row was updated.
 */
export async function unlockAccount(connection, { userId, unlockedBy, unlockReason }) {
  const row = await lockSecurityStatusRow(connection, { userId });
  if (!row || row.IS_LOCKED !== 'Y') {
    return false;
  }

  const result = await connection.execute(UNLOCK_ACCOUNT_SQL, {
    userId,
    unlockedBy,
    unlockReason,
  });

  return result.rowsAffected === 1;
}

export async function isAccountLocked(connection, userId) {
  if (typeof connection?.execute !== 'function') return false;
  try {
    const result = await connection.execute(
      `SELECT is_locked FROM user_security_status WHERE user_id = :userId`,
      { userId: String(userId) },
      { outFormat: oracledb.OUT_FORMAT_OBJECT },
    );
    return result?.rows?.[0]?.IS_LOCKED === 'Y';
  } catch (err) {
    if (err?.errorNum === undefined) return false;
    throw err;
  }
}

/**
 * Counts today's password reset requests (Asia/Riyadh calendar day) and locks the account
 * in USER_SECURITY_STATUS on the 5th request in the same day.
 */
export async function recordPasswordResetAttempt(
  connection,
  { userId, employeeNumber, username, maxDailyResets = 5 },
) {
  if (typeof connection?.execute !== 'function') return { count: 0, locked: false };
  try {
    const row = await lockSecurityStatusRow(connection, { userId, employeeNumber, username });
    if (!row || row.IS_LOCKED === 'Y') {
      return { count: maxDailyResets, locked: true };
    }

    const countRes = await connection.execute(
      `SELECT COUNT(*) AS cnt
         FROM user_activity_audit
        WHERE (user_id = :userId OR (:empNo IS NOT NULL AND employee_number = :empNo))
          AND action_type = 'PASSWORD_RESET_REQUESTED'
          AND TRUNC(CAST(created_at AT TIME ZONE 'Asia/Riyadh' AS DATE))
              = TRUNC(CAST(SYSTIMESTAMP AT TIME ZONE 'Asia/Riyadh' AS DATE))`,
      { userId: Number(userId), empNo: employeeNumber ?? null },
      { outFormat: oracledb.OUT_FORMAT_OBJECT },
    );

    const count = Number(countRes.rows[0]?.CNT ?? 0);
    if (count >= maxDailyResets) {
      await connection.execute(
        `UPDATE user_security_status
            SET is_locked = 'Y',
                locked_at = SYSTIMESTAMP,
                lock_reason = :lockReason,
                updated_at = SYSTIMESTAMP
          WHERE user_id = :userId`,
        {
          userId: String(userId),
          lockReason: `Account locked after ${maxDailyResets} password reset requests in a day`,
        },
      );
      return { count, locked: true };
    }
    return { count, locked: false };
  } catch (err) {
    if (err?.errorNum === undefined) return { count: 0, locked: false };
    throw err;
  }
}

/**
 * Records an unlock event in USER_ACTIVITY_AUDIT.
 */
export async function recordUserActivityAudit(
  connection,
  {
    userId,
    activityType,
    activityDescription,
    performedBy,
    ipAddress = null,
    userAgent = null,
    requestId = null,
  },
) {
  await connection.execute(INSERT_USER_ACTIVITY_AUDIT_SQL, {
    userId: Number(userId),
    eventCategory: 'SECURITY',
    actionType: activityType,
    actionDescription: activityDescription,
    moduleName: 'AUTH',
    entityType: 'USER_SECURITY_STATUS',
    recordId: String(userId),
    ipAddress,
    userAgent,
    requestId,
    status: 'SUCCESS',
    performedBy: Number(performedBy),
  });
}
