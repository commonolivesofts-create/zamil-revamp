// Contractors (XX_CONTRACTOR_INFO) and contractor employees (XX_CON_EMPLOYEE_INFO). CI3:
// Contractor_model, Con_employee_model (ported from the standalone modules/contractors).
// Decision D5 as refined in Phase 0: both tables are ADW-owned (one-time copy from EBS, then
// written only here and left out of the EBS -> ADW mirror sync). Their names come from ebsSource;
// the EBS objects are never named. Ids are identity columns (RETURNING ... INTO), not MAX + 1
// (server/database-changes/20261224_attendance_contractors_adw). Every write runs in db.tx();
// read-then-write rules (unique contractor number, next employee number, delete and
// number change refused while employees remain) lock the rows they depend on first.
import oracledb from 'oracledb';

import { AppError } from '../../../shared/errors/AppError.js';
import { toIsoDate } from '../attendance.format.js';
import { clean, num } from './attendance.db.js';
import { oracleReportRepository } from './report.repository.js';
import { containsCi, fromDay, toDay } from './sql.js';

const DUPLICATE_NUMBER = 'The Contractor Number already exists. Please use a unique value.';
const NO_CONTRACTOR = 'The selected Contractor does not exist.';
const CONTRACTOR_NOT_FOUND = 'Contractor not found.';
const EMPLOYEE_NOT_FOUND = 'Employee not found.';
/** Rows written before the identity fix can share an id (MAX + 1 race); never write them blind. */
const DUPLICATE_ID =
  'This record shares its id with another row (written before the id fix). Ask the administrator to run the contractor id fix, then try again.';

const fieldError = (field, message) =>
  new AppError(400, 'VALIDATION', 'Validation failed', [{ field, message }]);
const notFound = (message) => new AppError(404, 'NOT_FOUND', message);
const duplicateId = () => new AppError(409, 'INVALID_STATE', DUPLICATE_ID);

/** Oracle stores '' as NULL: compare both sides as "text or null". */
const same = (a, b) => String(a ?? '').trim() === String(b ?? '').trim();
const sameNumber = (a, b) =>
  (a === null || a === undefined || a === '' ? null : Number(a)) ===
  (b === null || b === undefined || b === '' ? null : Number(b));
const dateValue = (bind) =>
  `CASE WHEN :${bind} IS NULL THEN NULL ELSE TO_DATE(:${bind}, 'YYYY-MM-DD') END`;
const numberOrNull = (value) =>
  value === null || value === undefined || value === '' ? null : value;

/** CREATEB_BY / UPDATED_BY are NUMBER columns: the signed-in user's numeric id, else NULL. */
const userNumber = (userId) => (/^\d{1,18}$/.test(String(userId ?? '')) ? String(userId) : null);

/** CREATION_DATE / UPDATED_DATE: the server's calendar day (ADW's SYSDATE is UTC). */
const today = () => toIsoDate(new Date());

const outId = () => ({ dir: oracledb.BIND_OUT, type: oracledb.NUMBER });
const returnedId = (result, name = 'newId') => {
  const value = result?.outBinds?.[name];
  return Number(Array.isArray(value) ? value[0] : value);
};

/* ------------------------------ contractors ------------------------------ */

const contractorColumns = `CON_ID, TO_CHAR(CON_NUMBER) AS CON_NUMBER, CON_NAME, TO_CHAR(RATE) AS RATE,
  STATUS, TO_CHAR(START_DATE, 'YYYY-MM-DD') AS START_DATE, TO_CHAR(END_DATE, 'YYYY-MM-DD') AS END_DATE,
  TO_CHAR(CREATEB_BY) AS CREATEB_BY, TO_CHAR(CREATION_DATE, 'DD-MON-RR') AS CREATION_DATE,
  TO_CHAR(UPDATED_BY) AS UPDATED_BY, TO_CHAR(UPDATED_DATE, 'DD-MON-RR') AS UPDATED_DATE`;

/** Contractors list: CI3 filters (number exact, name contains, status), CON_ID DESC. */
export const contractorListSpec = (tables) => ({
  from: tables.contractorInfo,
  select: contractorColumns,
  filters: {
    conNumber: (value, b) => `TO_CHAR(CON_NUMBER) = TRIM(${b.add(value)})`,
    conName: containsCi('CON_NAME'),
    status: (value, b) => `UPPER(TRIM(STATUS)) = UPPER(TRIM(${b.add(value)}))`,
  },
  search: ['TO_CHAR(CON_NUMBER)', 'CON_NAME', 'STATUS'],
  orderBy: 'CON_ID DESC',
});

export const mapContractorRow = (row) => ({
  id: num(row.CON_ID) ?? 0,
  conNumber: clean(row.CON_NUMBER),
  conName: clean(row.CON_NAME),
  rate: clean(row.RATE),
  status: clean(row.STATUS),
  startDate: clean(row.START_DATE),
  endDate: clean(row.END_DATE),
  createdBy: clean(row.CREATEB_BY),
  createdDate: clean(row.CREATION_DATE),
  updatedBy: clean(row.UPDATED_BY),
  updatedDate: clean(row.UPDATED_DATE),
});

/**
 * @param {ReturnType<import('./attendance.db.js').createAttendanceDb>} db
 * @param {ReturnType<import('./ebsSource.js').ebsSource>} ebs
 */
export function contractorRepository(db, ebs) {
  const CONTRACTOR = ebs.tables.contractorInfo;
  const EMPLOYEE = ebs.tables.conEmployeeInfo;

  const findOne = async (where, binds) => {
    const rows = await db.query(
      'low',
      `SELECT ${contractorColumns} FROM ${CONTRACTOR} WHERE ${where}`,
      binds,
    );
    return rows[0] ? mapContractorRow(rows[0]) : null;
  };
  const findById = (id) => findOne('CON_ID = :id', { id });

  /**
   * Serialises contractor writers (readers are not blocked) so the unique-number check and the
   * write cannot interleave; the table has legacy duplicate numbers, so no unique index exists.
   */
  const lockWriters = () => db.execute(`LOCK TABLE ${CONTRACTOR} IN SHARE ROW EXCLUSIVE MODE`);

  /** Employees that only this contractor row's number links to (no other row shares the number). */
  const dependentEmployees = async (conNumber, id) => {
    const [row] = await db.query(
      'low',
      `SELECT COUNT(1) AS TOTAL FROM ${EMPLOYEE} e
        WHERE e.CON_NUMBER = TO_NUMBER(:conNumber)
          AND NOT EXISTS (SELECT 1 FROM ${CONTRACTOR} c
                           WHERE c.CON_NUMBER = e.CON_NUMBER AND c.CON_ID <> :id)`,
      { conNumber, id },
    );
    return num(row?.TOTAL) ?? 0;
  };

  const numberTaken = async (conNumber, exceptId) => {
    const [row] = await db.query(
      'low',
      `SELECT COUNT(1) AS TOTAL FROM ${CONTRACTOR}
        WHERE CON_NUMBER = TO_NUMBER(:conNumber)${exceptId ? ' AND CON_ID <> :exceptId' : ''}`,
      exceptId ? { conNumber, exceptId } : { conNumber },
    );
    return (num(row?.TOTAL) ?? 0) > 0;
  };

  /** Locks the contractor's row(s) for this transaction; refuses an id held by several rows. */
  const lockById = async (id) => {
    const rows = await db.query(
      'low',
      `SELECT ${contractorColumns} FROM ${CONTRACTOR} WHERE CON_ID = :id FOR UPDATE`,
      { id },
    );
    if (rows.length === 0) throw notFound(CONTRACTOR_NOT_FOUND);
    if (rows.length > 1) throw duplicateId();
    return mapContractorRow(rows[0]);
  };

  return Object.freeze({
    findById,
    /** CI3 lookup_by_number (the employee form). */
    findByNumber: (conNumber) =>
      findOne('CON_NUMBER = TO_NUMBER(:conNumber) ORDER BY CON_ID DESC FETCH FIRST 1 ROWS ONLY', {
        conNumber,
      }),

    async insert(input, userId) {
      const id = await db.tx(async () => {
        await lockWriters();
        if (await numberTaken(input.conNumber)) throw fieldError('conNumber', DUPLICATE_NUMBER);
        const result = await db.execute(
          `INSERT INTO ${CONTRACTOR} (CON_NUMBER, CON_NAME, RATE, STATUS, START_DATE, END_DATE,
             CREATEB_BY, CREATION_DATE)
           VALUES (TO_NUMBER(:conNumber), :conName, :rate, :status, ${dateValue('startDate')},
             ${dateValue('endDate')}, :userId, TO_DATE(:today, 'YYYY-MM-DD'))
           RETURNING CON_ID INTO :newId`,
          {
            conNumber: input.conNumber,
            conName: input.conName,
            rate: numberOrNull(input.rate),
            status: input.status,
            startDate: input.startDate,
            endDate: input.endDate,
            userId: userNumber(userId),
            today: today(),
            newId: outId(),
          },
        );
        return returnedId(result);
      });
      const contractor = await findById(id);
      if (!contractor) throw new AppError(500, 'INTERNAL', 'Failed to add contractor.');
      return contractor;
    },

    /** Writes only the columns that changed; `changed: false` when nothing did (CI3). */
    async update(id, input, userId) {
      return db.tx(async () => {
        await lockWriters();
        const current = await lockById(id);
        // Checked only when the number changes: legacy rows that share a number stay editable
        // (CI3 refused every edit of them).
        if (!sameNumber(current.conNumber, input.conNumber)) {
          if (await numberTaken(input.conNumber, id))
            throw fieldError('conNumber', DUPLICATE_NUMBER);
          // Employees carry the contractor's number: changing it would orphan them (CI3 allowed it).
          const employees = await dependentEmployees(current.conNumber, id);
          if (employees > 0) {
            throw new AppError(
              409,
              'INVALID_STATE',
              `The Contractor Number cannot be changed: this contractor still has ${employees} employee${employees === 1 ? '' : 's'}. Delete or move ${employees === 1 ? 'that employee' : 'those employees'} first.`,
            );
          }
        }
        const columns = [
          [
            'CON_NUMBER',
            'conNumber',
            !sameNumber(current.conNumber, input.conNumber),
            'TO_NUMBER(:conNumber)',
          ],
          ['CON_NAME', 'conName', !same(current.conName, input.conName)],
          ['RATE', 'rate', !sameNumber(current.rate, input.rate)],
          ['STATUS', 'status', !same(current.status, input.status)],
          [
            'START_DATE',
            'startDate',
            !same(current.startDate, input.startDate),
            dateValue('startDate'),
          ],
          ['END_DATE', 'endDate', !same(current.endDate, input.endDate), dateValue('endDate')],
        ].filter(([, , changed]) => changed);
        if (columns.length === 0) return { contractor: current, changed: false };
        const binds = { id, userId: userNumber(userId), today: today() };
        for (const [, key] of columns)
          binds[key] = key === 'rate' ? numberOrNull(input.rate) : input[key];
        await db.execute(
          `UPDATE ${CONTRACTOR}
              SET ${columns.map(([column, key, , expr]) => `${column} = ${expr ?? `:${key}`}`).join(', ')},
                  UPDATED_BY = :userId, UPDATED_DATE = TO_DATE(:today, 'YYYY-MM-DD')
            WHERE CON_ID = :id`,
          binds,
        );
        return { contractor: (await findById(id)) ?? current, changed: true };
      });
    },

    /**
     * Deletes the contractor. Refused (409) while employees still carry its number and no other
     * contractor row has that number (they would be left without a contractor).
     */
    async remove(id) {
      await db.tx(async () => {
        // Also serialises deletes of rows that share a legacy duplicate number.
        await lockWriters();
        const current = await lockById(id);
        const employees = await dependentEmployees(current.conNumber, id);
        if (employees > 0) {
          throw new AppError(
            409,
            'INVALID_STATE',
            `This contractor still has ${employees} employee${employees === 1 ? '' : 's'}. Delete or move ${employees === 1 ? 'that employee' : 'those employees'} first, or set the contractor to Inactive.`,
          );
        }
        await db.execute(`DELETE FROM ${CONTRACTOR} WHERE CON_ID = :id`, { id });
      });
    },

    /** Contractor dropdown (employee form): one entry per number, the newest row first. */
    async choices() {
      const rows = await db.query(
        'low',
        `SELECT TO_CHAR(CON_NUMBER) AS CON_NUMBER, CON_NAME, STATUS, TO_CHAR(RATE) AS RATE
           FROM ${CONTRACTOR} WHERE CON_NUMBER IS NOT NULL ORDER BY CON_ID DESC`,
      );
      const seen = new Set();
      const out = [];
      for (const row of rows) {
        const conNumber = clean(row.CON_NUMBER) ?? '';
        if (!conNumber || seen.has(conNumber)) continue;
        seen.add(conNumber);
        out.push({
          conNumber,
          conName: clean(row.CON_NAME),
          status: clean(row.STATUS),
          rate: clean(row.RATE),
        });
      }
      return out;
    },
  });
}

/* --------------------------- contractor employees --------------------------- */

/**
 * DIVISION holds the Fusion business-unit id in ADW and the CI3 code in rows from EBS. Both forms
 * are the same two divisions (as in Contractor Summary and the HR modules).
 */
const DIVISION_FORMS = Object.freeze([
  Object.freeze(['300000003618177', 'IBM']),
  Object.freeze(['300000003618190', 'Z3P']),
]);

const employeeColumns = `EMP_ID, DIVISION AS DIVISION_CODE,
  DECODE(DIVISION, 'IBM', 'AAP', '300000003618177', 'AAP', 'Z3P', 'PKG', '300000003618190', 'PKG',
    DIVISION) AS DIVISION,
  TO_CHAR(CON_NUMBER) AS CON_NUMBER, CON_NAME, TO_CHAR(EMPLOYEE_NUMBER) AS EMPLOYEE_NUMBER,
  EMPLOYEE_NAME, TO_CHAR(IQAMAH) AS IQAMAH, DEPARTMENT, TO_CHAR(PROD_DEP) AS PROD_DEP, DIRECT_BOSS,
  TO_CHAR(DIRECT_BOSS_ID) AS DIRECT_BOSS_ID, TO_CHAR(JOB) AS JOB, JOB_TITLE, PLACE,
  TO_CHAR(REPLACEMENT) AS REPLACEMENT, TO_CHAR(RATE) AS RATE,
  TO_CHAR(START_DATE, 'YYYY-MM-DD') AS START_DATE, TO_CHAR(END_DATE, 'YYYY-MM-DD') AS END_DATE,
  STATUS, AJEER, SFDA, BLACKLIST, REMARK,
  TO_CHAR(CREATEB_BY) AS CREATEB_BY, TO_CHAR(CREATION_DATE, 'DD-MON-RR') AS CREATION_DATE,
  TO_CHAR(UPDATED_BY) AS UPDATED_BY, TO_CHAR(UPDATED_DATE, 'DD-MON-RR') AS UPDATED_DATE`;

/** CI3's "ALL" choice means no filter. */
const exactUnlessAll = (expr) => (value, b) =>
  value.toUpperCase() === 'ALL' ? '1 = 1' : `${expr} = ${b.add(value)}`;

/** Contractor employees list: CI3 filters and search, EMP_ID DESC. */
export const conEmployeeListSpec = (tables) => ({
  from: tables.conEmployeeInfo,
  select: employeeColumns,
  filters: {
    division: (value, b) => {
      const forms = DIVISION_FORMS.find((pair) => pair.includes(value));
      return forms
        ? `DIVISION IN (${forms.map((form) => b.add(form)).join(', ')})`
        : exactUnlessAll('DIVISION')(value, b);
    },
    department: exactUnlessAll('DEPARTMENT'),
    status: (value, b) =>
      value.toUpperCase() === 'ALL'
        ? '1 = 1'
        : `UPPER(TRIM(STATUS)) = UPPER(TRIM(${b.add(value)}))`,
    conNumber: (value, b) => `TO_CHAR(CON_NUMBER) = TRIM(${b.add(value)})`,
    // CI3 legacy semantics: from <= START_DATE and END_DATE <= to.
    startDate: fromDay('START_DATE'),
    endDate: toDay('END_DATE'),
  },
  search: ['EMPLOYEE_NAME', 'TO_CHAR(EMPLOYEE_NUMBER)', 'CON_NAME', 'DEPARTMENT'],
  orderBy: 'EMP_ID DESC',
});

export const mapConEmployeeRow = (row) => ({
  id: num(row.EMP_ID) ?? 0,
  divisionCode: clean(row.DIVISION_CODE),
  division: clean(row.DIVISION),
  conNumber: clean(row.CON_NUMBER),
  conName: clean(row.CON_NAME),
  employeeNumber: clean(row.EMPLOYEE_NUMBER),
  employeeName: clean(row.EMPLOYEE_NAME),
  iqamah: clean(row.IQAMAH),
  department: clean(row.DEPARTMENT),
  prodDep: clean(row.PROD_DEP),
  directBoss: clean(row.DIRECT_BOSS),
  directBossId: clean(row.DIRECT_BOSS_ID),
  job: clean(row.JOB),
  jobTitle: clean(row.JOB_TITLE),
  place: clean(row.PLACE),
  replacement: clean(row.REPLACEMENT),
  rate: clean(row.RATE),
  startDate: clean(row.START_DATE),
  endDate: clean(row.END_DATE),
  status: clean(row.STATUS),
  ajeer: clean(row.AJEER),
  sfda: clean(row.SFDA),
  blacklist: clean(row.BLACKLIST),
  remark: clean(row.REMARK),
  createdBy: clean(row.CREATEB_BY),
  createdDate: clean(row.CREATION_DATE),
  updatedBy: clean(row.UPDATED_BY),
  updatedDate: clean(row.UPDATED_DATE),
});

/** Text columns written from the form (CI3 update_con_employee columnMap; the contractor is fixed). */
const EMPLOYEE_TEXT = [
  ['DIVISION', 'division'],
  ['EMPLOYEE_NAME', 'employeeName'],
  ['IQAMAH', 'iqamah'],
  ['DEPARTMENT', 'department'],
  ['PROD_DEP', 'prodDep'],
  ['DIRECT_BOSS', 'directBoss'],
  ['DIRECT_BOSS_ID', 'directBossId'],
  ['JOB', 'job'],
  ['JOB_TITLE', 'jobTitle'],
  ['PLACE', 'place'],
  ['STATUS', 'status'],
  ['AJEER', 'ajeer'],
  ['SFDA', 'sfda'],
  ['BLACKLIST', 'blacklist'],
  ['REMARK', 'remark'],
];

/**
 * @param {ReturnType<import('./attendance.db.js').createAttendanceDb>} db
 * @param {ReturnType<import('./ebsSource.js').ebsSource>} ebs
 */
export function conEmployeeRepository(db, ebs) {
  const t = ebs.tables;
  const EMPLOYEE = t.conEmployeeInfo;
  const CONTRACTOR = t.contractorInfo;

  const findById = async (id) => {
    const rows = await db.query(
      'low',
      `SELECT ${employeeColumns} FROM ${EMPLOYEE} WHERE EMP_ID = :id`,
      {
        id,
      },
    );
    return rows[0] ? mapConEmployeeRow(rows[0]) : null;
  };

  /**
   * Locks the contractor row(s) of `conNumber` for this transaction: employee inserts of one
   * contractor queue here (next employee number), and a contractor delete cannot run in between.
   */
  const lockContractor = async (conNumber) => {
    const rows = await db.query(
      'low',
      `SELECT CON_ID FROM ${CONTRACTOR} WHERE CON_NUMBER = TO_NUMBER(:conNumber) FOR UPDATE`,
      { conNumber },
    );
    if (rows.length === 0) throw fieldError('conNumber', NO_CONTRACTOR);
  };

  const lockById = async (id) => {
    const rows = await db.query(
      'low',
      `SELECT ${employeeColumns} FROM ${EMPLOYEE} WHERE EMP_ID = :id FOR UPDATE`,
      { id },
    );
    if (rows.length === 0) throw notFound(EMPLOYEE_NOT_FOUND);
    if (rows.length > 1) throw duplicateId();
    return mapConEmployeeRow(rows[0]);
  };

  return Object.freeze({
    findById,

    async insert(input, userId) {
      const id = await db.tx(async () => {
        await lockContractor(input.conNumber);
        // CI3: the contractor's next employee number, or the contractor number for the first one.
        const [next] = await db.query(
          'low',
          `SELECT TO_CHAR(NVL(MAX(EMPLOYEE_NUMBER) + 1, TO_NUMBER(:conNumber))) AS NUM
             FROM ${EMPLOYEE} WHERE CON_NUMBER = TO_NUMBER(:conNumber)`,
          { conNumber: input.conNumber },
        );
        const binds = {
          conNumber: input.conNumber,
          conName: input.conName,
          employeeNumber: clean(next?.NUM) ?? input.conNumber,
          replacement: numberOrNull(input.replacement),
          rate: numberOrNull(input.rate),
          startDate: input.startDate,
          endDate: input.endDate,
          userId: userNumber(userId),
          today: today(),
          newId: outId(),
        };
        for (const [, key] of EMPLOYEE_TEXT) binds[key] = input[key] ?? null;
        const result = await db.execute(
          `INSERT INTO ${EMPLOYEE} (DIVISION, CON_NUMBER, CON_NAME, EMPLOYEE_NUMBER, EMPLOYEE_NAME,
             IQAMAH, DEPARTMENT, PROD_DEP, DIRECT_BOSS, DIRECT_BOSS_ID, JOB, JOB_TITLE, PLACE,
             REPLACEMENT, RATE, START_DATE, END_DATE, STATUS, AJEER, SFDA, BLACKLIST, REMARK,
             CREATEB_BY, CREATION_DATE)
           VALUES (:division, TO_NUMBER(:conNumber), :conName, TO_NUMBER(:employeeNumber),
             :employeeName, :iqamah, :department, :prodDep, :directBoss, :directBossId, :job,
             :jobTitle, :place, :replacement, :rate, ${dateValue('startDate')},
             ${dateValue('endDate')}, :status, :ajeer, :sfda, :blacklist, :remark, :userId,
             TO_DATE(:today, 'YYYY-MM-DD'))
           RETURNING EMP_ID INTO :newId`,
          binds,
        );
        return returnedId(result);
      });
      const employee = await findById(id);
      if (!employee) throw new AppError(500, 'INTERNAL', 'Failed to add employee.');
      return employee;
    },

    /** Writes only the columns that changed; `changed: false` when nothing did (CI3). */
    async update(id, input, userId) {
      return db.tx(async () => {
        await lockContractor(input.conNumber);
        const current = await lockById(id);
        const sets = [];
        const binds = { id };
        for (const [column, key] of EMPLOYEE_TEXT) {
          // CI3 compared the stored division code with the posted one.
          const existing = key === 'division' ? current.divisionCode : current[key];
          if (!same(existing, input[key])) {
            sets.push(`${column} = :${key}`);
            binds[key] = input[key] ?? null;
          }
        }
        for (const key of ['replacement', 'rate']) {
          if (!sameNumber(current[key], input[key])) {
            sets.push(`${key.toUpperCase()} = :${key}`);
            binds[key] = numberOrNull(input[key]);
          }
        }
        for (const [column, key] of [
          ['START_DATE', 'startDate'],
          ['END_DATE', 'endDate'],
        ]) {
          if (!same(current[key], input[key])) {
            sets.push(`${column} = ${dateValue(key)}`);
            binds[key] = input[key];
          }
        }
        if (sets.length === 0) return { employee: current, changed: false };
        await db.execute(
          `UPDATE ${EMPLOYEE} SET ${sets.join(', ')}, UPDATED_BY = :userId,
             UPDATED_DATE = TO_DATE(:today, 'YYYY-MM-DD') WHERE EMP_ID = :id`,
          { ...binds, userId: userNumber(userId), today: today() },
        );
        return { employee: (await findById(id)) ?? current, changed: true };
      });
    },

    async remove(id) {
      await db.tx(async () => {
        await lockById(id);
        await db.execute(`DELETE FROM ${EMPLOYEE} WHERE EMP_ID = :id`, { id });
      });
    },

    /** Departments of the list filter (ADW-owned table). */
    async departments() {
      const rows = await db.query(
        'low',
        `SELECT DISTINCT DEPARTMENT FROM ${EMPLOYEE} WHERE DEPARTMENT IS NOT NULL ORDER BY 1`,
      );
      return rows.map((r) => clean(r.DEPARTMENT)).filter(Boolean);
    },

    /** Jobs (CI3 PER_JOBS_TL) through the ADW mirror. */
    async jobs() {
      const rows = await db.query(
        'low',
        `SELECT DISTINCT JOB_ID, NAME FROM ${t.perJobsTl} WHERE LANGUAGE = 'US' ORDER BY 1`,
      );
      return rows.map((r) => ({ value: clean(r.JOB_ID) ?? '', label: clean(r.NAME) ?? '' }));
    },

    /** Direct bosses (CI3: production managers on payrolls 21/22/61, plus two fixed people). */
    async bosses() {
      const rows = await db.query(
        'low',
        `SELECT DISTINCT PERSON_ID, FULL_NAME FROM ${t.perPeopleX}
          WHERE PERSON_ID IN (SELECT PERSON_ID FROM ${t.perAssignmentsX}
                               WHERE ORGANIZATION_ID IN (SELECT ORGANIZATION_ID FROM ${t.hrOrganizationUnits}
                                                          WHERE NAME LIKE '%Prod%')
                                 AND PAYROLL_ID IN (21, 22, 61) AND ASSIGNMENT_STATUS_TYPE_ID = 1)
         UNION SELECT 1190, 'AL ESSA, SAAD' FROM DUAL
         UNION SELECT 2519, 'ALGHAMDI, TURKY' FROM DUAL
         ORDER BY 1`,
      );
      return rows.map((r) => ({
        value: clean(r.PERSON_ID) ?? '',
        label: clean(r.FULL_NAME) ?? '',
      }));
    },

    /** Production departments (CI3 HR_ORGANIZATION_UNITS of type SEC) through the ADW mirror. */
    async productionDepartments() {
      const rows = await db.query(
        'low',
        `SELECT DISTINCT ORGANIZATION_ID, NAME FROM ${t.hrOrganizationUnits} WHERE TYPE = 'SEC' ORDER BY 1`,
      );
      return rows.map((r) => ({
        value: clean(r.ORGANIZATION_ID) ?? '',
        label: clean(r.NAME) ?? '',
      }));
    },
  });
}

export const contractorListRepository = (db, ebs) =>
  oracleReportRepository(db, contractorListSpec(ebs.tables), mapContractorRow);
export const conEmployeeListRepository = (db, ebs) =>
  oracleReportRepository(db, conEmployeeListSpec(ebs.tables), mapConEmployeeRow);
