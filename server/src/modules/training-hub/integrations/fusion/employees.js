// Employees from Oracle Fusion HCM — the only Fusion integration TrainingHub has (ported from the
// hub's integrations/fusion/employees.ts). Sources: mock | live (BIP) | sql (an ADW table/view).
import { normalizeBusinessUnitCode } from '../../domain/context.js';
import { FusionError, runBipReport } from './bip.js';

const str = (v) => (v && v.trim() ? v.trim() : null);
const int = (v) => (v && /^\d+$/.test(v.trim()) ? Number(v.trim()) : null);

/** BIP row → employee, or null when id / number / name is missing. */
export function mapEmployeeRow(r) {
  const personId = int(r.PERSON_ID);
  const personNumber = str(r.PERSON_NUMBER);
  const fullName = str(r.FULL_NAME);
  if (!personId || !personNumber || !fullName) return null;
  return {
    personId,
    personNumber,
    fullName,
    email: str(r.EMAIL),
    mobile: str(r.MOBILE),
    assignmentId: int(r.ASSIGNMENT_ID),
    buCode: normalizeBusinessUnitCode(str(r.BU_CODE)),
    jobName: str(r.JOB_NAME),
    departmentName: str(r.DEPARTMENT_NAME),
    positionName: str(r.POSITION_NAME),
    gradeName: str(r.GRADE_NAME),
    locationCode: str(r.LOCATION_CODE),
    supervisorPersonId: int(r.SUPERVISOR_PERSON_ID),
    active: (r.ACTIVE_FLAG ?? 'Y').trim().toUpperCase() !== 'N',
  };
}

function mapAll(raw) {
  const mapped = raw.map(mapEmployeeRow);
  const rows = mapped.filter(Boolean);
  return { rows, skipped: mapped.length - rows.length };
}

export function createLiveEmployeeSource(fusion, { fetch: doFetch } = {}) {
  return {
    kind: 'live',
    async fetchEmployees(asOf) {
      const conn = {
        baseUrl: fusion.baseUrl,
        user: fusion.user,
        password: fusion.password,
        fetch: doFetch,
      };
      const reports = [fusion.employeeReport, fusion.employeeReportFallback].filter(
        (x, i, a) => x && a.indexOf(x) === i,
      );
      let last;
      for (const report of reports) {
        try {
          const res = await runBipReport(conn, report, { P_AS_OF_DATE: asOf });
          return { ...mapAll(res.body), report };
        } catch (error) {
          last = error;
          // Only a missing / inaccessible report is worth trying the fallback for.
          if (!(error instanceof FusionError) || error.retryable || error.httpStatus === 401) {
            throw error;
          }
        }
      }
      throw last ?? new FusionError('No employee report configured', null, false);
    },
  };
}

export function createMockEmployeeSource(people = []) {
  return {
    kind: 'mock',
    async fetchEmployees() {
      return { rows: structuredClone(people), report: 'mock', skipped: 0 };
    },
  };
}

/**
 * Employees from an existing ADW table or view, read on the main Oracle pool (no new pool). The
 * SELECT comes from server config (validated as a SELECT/WITH) and aliases its columns like the
 * BIP report: PERSON_ID, PERSON_NUMBER, FULL_NAME, EMAIL, JOB_NAME, … ACTIVE_FLAG.
 */
export function createSqlEmployeeSource({ withConnection, poolName, sql, outFormat }) {
  const statement = sql.trim().replace(/;\s*$/, '');
  return {
    kind: 'sql',
    async fetchEmployees() {
      const result = await withConnection(poolName, (connection) =>
        connection.execute(statement, {}, outFormat === undefined ? {} : { outFormat }),
      );
      const raw = (result.rows ?? []).map((r) =>
        Object.fromEntries(
          Object.entries(r).map(([k, v]) => [
            k.toUpperCase(),
            v === null || v === undefined ? '' : String(v),
          ]),
        ),
      );
      return { ...mapAll(raw), report: 'EMPLOYEE_SQL' };
    },
  };
}

/** The source for TRAINING_HUB_FUSION_MODE. */
export function createEmployeeSource(fusion, { withConnection, poolName, outFormat } = {}) {
  if (fusion.mode === 'live') return createLiveEmployeeSource(fusion);
  if (fusion.mode === 'sql') {
    return createSqlEmployeeSource({
      withConnection,
      poolName,
      sql: fusion.employeeSql,
      outFormat,
    });
  }
  return createMockEmployeeSource();
}
