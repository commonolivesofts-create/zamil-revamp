// The attendance tables (CI3's XX_DIGI_* tables, kept as they are: decision D3) and the EBS mirror
// tables, schema-qualified once from configuration. SQL in this module names tables only through
// this map, never from input.

const ORACLE_IDENTIFIER = /^[A-Z][A-Z0-9_$#]{0,127}$/;

/** Attendance tables on ADW (same names as the standalone app and CI3). */
const ADW_TABLES = Object.freeze({
  empMaster: 'XX_DIGI_EMP_MASTER',
  empAbsenceType: 'XX_DIGI_EMP_ABSENCE_TYPE',
  attCard: 'XX_DIGI_ATT_ATT_CARD',
  attSheet: 'XX_DIGI_ATT_ATT_SHEET',
  occasions: 'XX_DIGI_ATT_OCCASIONS',
  timetable: 'XX_DIGI_TIMETABLE_PR',
  shift: 'XX_DIGI_SHIFT_PR',
  shiftDetail: 'XX_DIGI_SHIFT_PR_DTL',
  pyrlFileAdj: 'XX_DIGI_ATT_PYRL_FILE_ADJ',
});

/** Normalises and checks the owning schema name (configuration, but still never trusted raw). */
export function attendanceSchemaPrefix(schema) {
  if (!schema) return '';
  const owner = String(schema).trim().toUpperCase();
  if (!ORACLE_IDENTIFIER.test(owner)) throw new Error('Invalid ATTENDANCE_DB_SCHEMA');
  return `${owner}.`;
}

/**
 * @param {string|null} [schema] owner of the tables (null = the server's own schema)
 * @returns {Readonly<Record<keyof typeof ADW_TABLES, string>>}
 */
export function attendanceTables(schema = null) {
  const prefix = attendanceSchemaPrefix(schema);
  return Object.freeze(
    Object.fromEntries(Object.entries(ADW_TABLES).map(([key, name]) => [key, prefix + name])),
  );
}
