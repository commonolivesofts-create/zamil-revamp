import oracledb from 'oracledb';

const STRING_FETCH = { type: oracledb.STRING };

const INSERT_ACTIVITY_AUDIT_SQL = `
  INSERT INTO user_activity_audit (
    user_id,
    employee_number,
    username,
    session_id,
    event_category,
    action_type,
    action_description,
    module_name,
    page_name,
    entity_type,
    record_id,
    old_values,
    new_values,
    additional_details,
    failed_login_attempts,
    session_duration_seconds,
    session_expires_at,
    ip_address,
    user_agent,
    device_type,
    browser_name,
    operating_system,
    request_id,
    request_method,
    request_path,
    http_status_code,
    execution_time_ms,
    status,
    error_message,
    performed_by,
    created_at
  ) VALUES (
    :userId,
    :employeeNumber,
    :username,
    :sessionId,
    :eventCategory,
    :actionType,
    :actionDescription,
    :moduleName,
    :pageName,
    :entityType,
    :recordId,
    :oldValues,
    :newValues,
    :additionalDetails,
    :failedLoginAttempts,
    :sessionDurationSeconds,
    :sessionExpiresAt,
    :ipAddress,
    :userAgent,
    :deviceType,
    :browserName,
    :operatingSystem,
    :requestId,
    :requestMethod,
    :requestPath,
    :httpStatusCode,
    :executionTimeMs,
    :status,
    :errorMessage,
    :performedBy,
    SYSTIMESTAMP
  )`;

const RESOLVE_EMP_BY_EMP_NO_SQL = `
  SELECT user_id, employee_number, user_name
    FROM xx_digi_emp_master
   WHERE employee_number = :employeeNumber
   FETCH FIRST 1 ROWS ONLY`;

const RESOLVE_EMP_BY_LOCAL_USER_SQL = `
  SELECT emp.user_id, emp.employee_number, emp.user_name
    FROM xx_zrv_users u
    JOIN xx_digi_emp_master emp ON emp.employee_number = u.employee_number
   WHERE u.user_id = :userId
   FETCH FIRST 1 ROWS ONLY`;

export async function insertActivityAudit(connection, entry) {
  if (typeof connection?.execute !== 'function') return;
  let resolvedUserId =
    entry.userId !== null && entry.userId !== undefined ? Number(entry.userId) : null;
  let resolvedEmployeeNumber = entry.employeeNumber ?? null;
  let resolvedUsername = entry.username ?? null;

  try {
    if (resolvedEmployeeNumber) {
      const empRes = await connection.execute(
        RESOLVE_EMP_BY_EMP_NO_SQL,
        { employeeNumber: String(resolvedEmployeeNumber) },
        { outFormat: oracledb.OUT_FORMAT_OBJECT, fetchInfo: { USER_ID: STRING_FETCH } },
      );
      const emp = empRes?.rows?.[0];
      if (emp) {
        if (emp.USER_ID) resolvedUserId = Number(emp.USER_ID);
        if (emp.EMPLOYEE_NUMBER) resolvedEmployeeNumber = emp.EMPLOYEE_NUMBER;
        if (emp.USER_NAME) resolvedUsername = emp.USER_NAME;
      }
    } else if (resolvedUserId !== null) {
      const empRes = await connection.execute(
        RESOLVE_EMP_BY_LOCAL_USER_SQL,
        { userId: resolvedUserId },
        { outFormat: oracledb.OUT_FORMAT_OBJECT, fetchInfo: { USER_ID: STRING_FETCH } },
      );
      const emp = empRes?.rows?.[0];
      if (emp) {
        if (emp.USER_ID) resolvedUserId = Number(emp.USER_ID);
        if (emp.EMPLOYEE_NUMBER) resolvedEmployeeNumber = emp.EMPLOYEE_NUMBER;
        if (emp.USER_NAME) resolvedUsername = emp.USER_NAME;
      }
    }
  } catch {
    // Fall back to the provided identity if EMP_MASTER is unavailable in a test stub.
  }

  await connection.execute(INSERT_ACTIVITY_AUDIT_SQL, {
    userId: resolvedUserId,
    employeeNumber: resolvedEmployeeNumber,
    username: resolvedUsername,
    sessionId: entry.sessionId ?? null,
    eventCategory: entry.eventCategory,
    actionType: entry.actionType,
    actionDescription: entry.actionDescription
      ? String(entry.actionDescription).slice(0, 2000)
      : null,
    moduleName: entry.moduleName ?? null,
    pageName: entry.pageName ?? null,
    entityType: entry.entityType ?? null,
    recordId:
      entry.recordId !== null && entry.recordId !== undefined
        ? String(entry.recordId).slice(0, 250)
        : null,
    oldValues: entry.oldValues ?? null,
    newValues: entry.newValues ?? null,
    additionalDetails: entry.additionalDetails ?? null,
    failedLoginAttempts:
      entry.failedLoginAttempts !== null && entry.failedLoginAttempts !== undefined
        ? Math.max(0, Number(entry.failedLoginAttempts))
        : null,
    sessionDurationSeconds:
      entry.sessionDurationSeconds !== null && entry.sessionDurationSeconds !== undefined
        ? Math.max(0, Math.round(Number(entry.sessionDurationSeconds)))
        : null,
    sessionExpiresAt: entry.sessionExpiresAt ?? null,
    ipAddress: entry.ipAddress ? String(entry.ipAddress).slice(0, 45) : null,
    userAgent: entry.userAgent ? String(entry.userAgent).slice(0, 1000) : null,
    deviceType: entry.deviceType ?? null,
    browserName: entry.browserName ?? null,
    operatingSystem: entry.operatingSystem ?? null,
    requestId: entry.requestId ?? null,
    requestMethod: entry.requestMethod ? String(entry.requestMethod).slice(0, 10) : null,
    requestPath: entry.requestPath ? String(entry.requestPath).slice(0, 1000) : null,
    httpStatusCode:
      entry.httpStatusCode !== null && entry.httpStatusCode !== undefined
        ? Number(entry.httpStatusCode)
        : null,
    executionTimeMs:
      entry.executionTimeMs !== null && entry.executionTimeMs !== undefined
        ? Math.max(0, Math.round(Number(entry.executionTimeMs)))
        : null,
    status: entry.status,
    errorMessage: entry.errorMessage ? String(entry.errorMessage).slice(0, 2000) : null,
    performedBy:
      entry.performedBy !== null && entry.performedBy !== undefined
        ? Number(entry.performedBy)
        : null,
  });
}

export async function queryActivityAudits(
  connection,
  {
    userId,
    employeeNumber,
    username,
    eventCategory,
    actionType,
    moduleName,
    status,
    sessionId,
    dateFrom,
    dateTo,
    page = 1,
    pageSize = 25,
  } = {},
) {
  const conditions = [];
  const binds = {};

  if (userId) {
    conditions.push('uaa.user_id = :userId');
    binds.userId = Number(userId);
  }
  if (employeeNumber) {
    conditions.push(
      'UPPER(COALESCE(uaa.employee_number, u.employee_number)) LIKE UPPER(:employeeNumber)',
    );
    binds.employeeNumber = `%${String(employeeNumber).trim()}%`;
  }
  if (username) {
    const term = String(username).trim();
    const empPrefixMatch = term.match(/^([A-Za-z0-9_-]+)\s+-\s+/);
    if (empPrefixMatch) {
      conditions.push(
        'UPPER(COALESCE(uaa.employee_number, u.employee_number)) = UPPER(:usernameEmp)',
      );
      binds.usernameEmp = empPrefixMatch[1];
    } else {
      conditions.push(
        '(UPPER(COALESCE(uaa.username, emp.user_name)) LIKE UPPER(:username) OR UPPER(emp.full_name) LIKE UPPER(:username) OR UPPER(COALESCE(uaa.employee_number, u.employee_number)) LIKE UPPER(:username))',
      );
      binds.username = `%${term}%`;
    }
  }
  if (eventCategory) {
    conditions.push('uaa.event_category = :eventCategory');
    binds.eventCategory = String(eventCategory).trim();
  }
  if (actionType) {
    conditions.push('UPPER(uaa.action_type) = UPPER(:actionType)');
    binds.actionType = String(actionType).trim();
  }
  if (moduleName) {
    conditions.push('UPPER(uaa.module_name) LIKE UPPER(:moduleName)');
    binds.moduleName = `%${String(moduleName).trim()}%`;
  }
  if (status) {
    conditions.push('uaa.status = :status');
    binds.status = String(status).trim();
  }
  if (sessionId) {
    conditions.push('uaa.session_id = :sessionId');
    binds.sessionId = String(sessionId).trim();
  }
  if (dateFrom) {
    conditions.push('uaa.created_at >= :dateFrom');
    binds.dateFrom = new Date(`${String(dateFrom).slice(0, 10)}T00:00:00.000Z`);
  }
  if (dateTo) {
    conditions.push('uaa.created_at <= :dateTo');
    binds.dateTo = new Date(`${String(dateTo).slice(0, 10)}T23:59:59.999Z`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const safePage = Math.max(1, Number(page) || 1);
  const safePageSize = Math.min(100, Math.max(1, Number(pageSize) || 25));
  const offset = (safePage - 1) * safePageSize;

  const countResult = await connection.execute(
    `SELECT COUNT(*) AS total
       FROM user_activity_audit uaa
       LEFT JOIN xx_zrv_users u ON u.user_id = uaa.user_id
       LEFT JOIN xx_digi_emp_master emp ON emp.employee_number = COALESCE(uaa.employee_number, u.employee_number)
       ${whereClause}`,
    binds,
    { outFormat: oracledb.OUT_FORMAT_OBJECT },
  );
  const total = Number(countResult.rows[0]?.TOTAL ?? 0);

  const dataResult = await connection.execute(
    `SELECT uaa.audit_id,
            uaa.user_id,
            COALESCE(uaa.employee_number, u.employee_number) AS employee_number,
            COALESCE(uaa.username, emp.user_name) AS username,
            emp.full_name,
            uaa.session_id,
            uaa.event_category,
            uaa.action_type,
            uaa.action_description,
            uaa.module_name,
            uaa.page_name,
            uaa.entity_type,
            uaa.record_id,
            uaa.old_values,
            uaa.new_values,
            uaa.additional_details,
            uaa.failed_login_attempts,
            uaa.session_duration_seconds,
            uaa.session_expires_at,
            uaa.ip_address,
            uaa.user_agent,
            uaa.device_type,
            uaa.browser_name,
            uaa.operating_system,
            uaa.request_id,
            uaa.request_method,
            uaa.request_path,
            uaa.http_status_code,
            uaa.execution_time_ms,
            uaa.status,
            uaa.error_message,
            uaa.performed_by,
            uaa.created_at
       FROM user_activity_audit uaa
       LEFT JOIN xx_zrv_users u ON u.user_id = uaa.user_id
       LEFT JOIN xx_digi_emp_master emp ON emp.employee_number = COALESCE(uaa.employee_number, u.employee_number)
       ${whereClause}
      ORDER BY uaa.created_at DESC, uaa.audit_id DESC
     OFFSET :offset ROWS FETCH NEXT :limit ROWS ONLY`,
    { ...binds, offset, limit: safePageSize },
    {
      outFormat: oracledb.OUT_FORMAT_OBJECT,
      fetchInfo: {
        USER_ID: STRING_FETCH,
        PERFORMED_BY: STRING_FETCH,
        OLD_VALUES: STRING_FETCH,
        NEW_VALUES: STRING_FETCH,
        ADDITIONAL_DETAILS: STRING_FETCH,
      },
    },
  );

  const items = dataResult.rows.map((row) => ({
    auditId: row.AUDIT_ID,
    userId: row.USER_ID,
    employeeNumber: row.EMPLOYEE_NUMBER,
    username: row.USERNAME,
    fullName: row.FULL_NAME,
    sessionId: row.SESSION_ID,
    eventCategory: row.EVENT_CATEGORY,
    actionType: row.ACTION_TYPE,
    actionDescription: row.ACTION_DESCRIPTION,
    moduleName: row.MODULE_NAME,
    pageName: row.PAGE_NAME,
    entityType: row.ENTITY_TYPE,
    recordId: row.RECORD_ID,
    oldValues: safeParseJson(row.OLD_VALUES),
    newValues: safeParseJson(row.NEW_VALUES),
    additionalDetails: safeParseJson(row.ADDITIONAL_DETAILS),
    failedLoginAttempts: row.FAILED_LOGIN_ATTEMPTS,
    sessionDurationSeconds: row.SESSION_DURATION_SECONDS,
    sessionExpiresAt: row.SESSION_EXPIRES_AT,
    ipAddress: row.IP_ADDRESS,
    userAgent: row.USER_AGENT,
    deviceType: row.DEVICE_TYPE,
    browserName: row.BROWSER_NAME,
    operatingSystem: row.OPERATING_SYSTEM,
    requestId: row.REQUEST_ID,
    requestMethod: row.REQUEST_METHOD,
    requestPath: row.REQUEST_PATH,
    httpStatusCode: row.HTTP_STATUS_CODE,
    executionTimeMs: row.EXECUTION_TIME_MS,
    status: row.STATUS,
    errorMessage: row.ERROR_MESSAGE,
    performedBy: row.PERFORMED_BY,
    createdAt: row.CREATED_AT,
  }));

  const totalPages = Math.max(1, Math.ceil(total / safePageSize));
  return {
    items,
    pagination: {
      page: safePage,
      pageSize: safePageSize,
      total,
      totalPages,
      hasPreviousPage: safePage > 1,
      hasNextPage: safePage < totalPages,
    },
  };
}

function safeParseJson(value) {
  if (!value) return null;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

export async function listAuditEmployees(connection) {
  const result = await connection.execute(
    `SELECT e.employee_number, e.full_name, e.user_name
       FROM xx_digi_emp_master e
      WHERE EXISTS (SELECT 1 FROM xx_zrv_users u WHERE u.employee_number = e.employee_number)
      ORDER BY e.full_name ASC, e.employee_number ASC`,
    {},
    { outFormat: oracledb.OUT_FORMAT_OBJECT },
  );
  return result.rows.map((r) => ({
    employeeNumber: r.EMPLOYEE_NUMBER,
    fullName: r.FULL_NAME,
    username: r.USER_NAME,
  }));
}
