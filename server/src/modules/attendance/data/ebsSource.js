// Where the EBS data comes from (docs/EBS-CONNECTIVITY.md, decision D4-B). The main server stays in
// Oracle Thin mode, so it never connects to EBS: it reads the copies of the EBS objects that the
// sync job keeps in ADW (Option B). Repositories never name EBS objects directly; they use this map.
// EBS_SOURCE=ebs (a direct connection) exists only in the standalone attendance app.
import { attendanceSchemaPrefix } from './tables.js';

const ADW_MIRROR = Object.freeze({
  iclockTransaction: 'XX_EBS_ICLOCK_TRANSACTION',
  personnelEmployee: 'XX_EBS_PERSONNEL_EMPLOYEE',
  attPayloadbase: 'XX_EBS_ATT_PAYLOADBASE',
  xxTimetable: 'XX_EBS_XX_TIMETABLE',
  // ADW-owned (Phase 0 finding): contractors are written here, not mirrored.
  contractorInfo: 'XX_CONTRACTOR_INFO',
  conEmployeeInfo: 'XX_CON_EMPLOYEE_INFO',
  hrOrganizationUnits: 'XX_EBS_HR_ORGANIZATION_UNITS',
  perJobsTl: 'XX_EBS_PER_JOBS_TL',
  perPeopleX: 'XX_EBS_PER_PEOPLE_X',
  perAssignmentsX: 'XX_EBS_PER_ASSIGNMENTS_X',
});

/**
 * @param {string} mode only 'adw'
 * @param {string|null} [schema] owner of the mirror tables (ATTENDANCE_DB_SCHEMA)
 * @returns {{ mode: 'adw', tables: Readonly<Record<keyof typeof ADW_MIRROR, string>> }}
 */
export function ebsSource(mode = 'adw', schema = null) {
  if (mode !== 'adw') {
    throw new Error(
      `Unsupported attendance EBS source "${mode}": the main server reads EBS only through the ADW mirror tables`,
    );
  }
  const prefix = attendanceSchemaPrefix(schema);
  return Object.freeze({
    mode: 'adw',
    tables: Object.freeze(
      Object.fromEntries(Object.entries(ADW_MIRROR).map(([key, name]) => [key, prefix + name])),
    ),
  });
}
