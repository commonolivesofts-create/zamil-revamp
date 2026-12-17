import {
  POOLS,
  withConnection as defaultWithConnection,
  withTransaction as defaultWithTransaction,
} from '../../database/oracle.js';
import { PRIVILEGE_CLASSIFICATION } from '../auth/auth.policy.js';
import * as defaultRepo from './userActivityAudit.repository.js';

/**
 * Only the pinned Super Administrator (protected employee number) may review every user's
 * activity. Every other authenticated account is scoped to its own audit rows.
 */
export function isSuperAdministrator(auth) {
  const employeeNumber = auth?.employeeNumber;
  if (employeeNumber === null || employeeNumber === undefined) return false;
  return PRIVILEGE_CLASSIFICATION.protectedEmployeeNumbers.includes(String(employeeNumber).trim());
}

const SENSITIVE_KEYS = new Set([
  'password',
  'passwordhash',
  'currentpassword',
  'newpassword',
  'token',
  'csrftoken',
  'secret',
  'mfasecret',
  'mfatotpsecretencrypted',
  'authorization',
  'cookie',
  'set-cookie',
]);

export function parseUserAgent(ua) {
  if (!ua || typeof ua !== 'string') {
    return { browserName: null, operatingSystem: null, deviceType: null };
  }
  let browserName = 'Other';
  if (ua.includes('Edg/')) browserName = 'Edge';
  else if (ua.includes('Chrome/')) browserName = 'Chrome';
  else if (ua.includes('Firefox/')) browserName = 'Firefox';
  else if (ua.includes('Safari/') && !ua.includes('Chrome/')) browserName = 'Safari';

  let operatingSystem = 'Other';
  if (ua.includes('Windows')) operatingSystem = 'Windows';
  else if (ua.includes('Mac OS X')) operatingSystem = 'macOS';
  else if (ua.includes('Linux')) operatingSystem = 'Linux';
  else if (ua.includes('Android')) operatingSystem = 'Android';
  else if (ua.includes('iPhone') || ua.includes('iPad')) operatingSystem = 'iOS';

  let deviceType = 'Desktop';
  if (/bot|crawl|spider/i.test(ua)) deviceType = 'Bot';
  else if (/ipad|tablet/i.test(ua)) deviceType = 'Tablet';
  else if (/mobile|iphone|android/i.test(ua)) deviceType = 'Mobile';

  return { browserName, operatingSystem, deviceType };
}

function redactSensitive(value, depth = 0) {
  if (depth > 6 || value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map((v) => redactSensitive(v, depth + 1));
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_KEYS.has(k.toLowerCase())) continue;
      out[k] = redactSensitive(v, depth + 1);
    }
    return out;
  }
  return value;
}

export function serializeAuditJson(value) {
  if (value === null || value === undefined) return null;
  const cleaned = redactSensitive(value);
  return JSON.stringify(cleaned);
}

export function createUserActivityAuditService({
  repo = defaultRepo,
  withConnection = defaultWithConnection,
  withTransaction = defaultWithTransaction,
  logger = console,
} = {}) {
  async function logActivity(entry, { connection = null, critical = false } = {}) {
    const uaInfo = parseUserAgent(entry.userAgent);
    const payload = {
      ...uaInfo,
      ...entry,
      oldValues: serializeAuditJson(entry.oldValues),
      newValues: serializeAuditJson(entry.newValues),
      additionalDetails: serializeAuditJson(entry.additionalDetails),
    };

    try {
      if (connection) {
        await repo.insertActivityAudit(connection, payload);
      } else {
        await withTransaction(POOLS.LOW, (conn) => repo.insertActivityAudit(conn, payload));
      }
    } catch (err) {
      logger?.error?.(
        { errName: err?.name, actionType: entry.actionType },
        'Failed to write USER_ACTIVITY_AUDIT',
      );
      if (critical) throw err;
    }
  }

  return {
    logActivity,

    async listAudits(filters) {
      return withConnection(POOLS.LOW, (conn) => repo.queryActivityAudits(conn, filters));
    },

    async listEmployees() {
      return withConnection(POOLS.LOW, (conn) => repo.listAuditEmployees(conn));
    },
  };
}

export const userActivityAuditService = createUserActivityAuditService();
