// Employee Details (CI3 Employee_model::get_employee_details): current employees from
// XX_DIGI_EMP_MASTER, newest first. Only the displayed fields leave the database (CI3 returned
// SELECT d.*, salaries included).
import { oracleReportRepository } from './report.repository.js';
import { num, str } from './attendance.db.js';
import { containsCi, onDay } from './sql.js';

/** @returns {import('./sql.js').ListSpec} */
export const employeeListSpec = (tables) => ({
  from: `${tables.empMaster} d`,
  select: `d.USER_ID, d.EMPLOYEE_NUMBER, d.FULL_NAME, d.EMAIL_ADDRESS, d.JOB_TITLE, d.DEPARTMENT,
    TO_CHAR(d.JOINING_DATE, 'YYYY-MM-DD') AS JOINING_DATE`,
  where: ["d.CURRENT_EMP_FLAG = 'Y'"],
  filters: {
    fullName: containsCi('d.FULL_NAME'),
    userId: containsCi('TO_CHAR(d.USER_ID)'),
    employeeNumber: containsCi('d.EMPLOYEE_NUMBER'),
    email: containsCi('d.EMAIL_ADDRESS'),
    jobTitle: containsCi('d.JOB_TITLE'),
    department: containsCi('d.DEPARTMENT'),
    joiningDate: onDay('d.JOINING_DATE'),
  },
  search: [
    'TO_CHAR(d.USER_ID)',
    'd.FULL_NAME',
    'd.EMPLOYEE_NUMBER',
    'd.EMAIL_ADDRESS',
    'd.JOB_TITLE',
    'd.DEPARTMENT',
  ],
  // HEADER_ID DESC as in CI3; EMPLOYEE_NUMBER keeps paging stable.
  orderBy: 'd.HEADER_ID DESC, d.EMPLOYEE_NUMBER',
});

export const mapEmployeeRow = (row) => ({
  userId: num(row.USER_ID),
  employeeNumber: str(row.EMPLOYEE_NUMBER),
  fullName: str(row.FULL_NAME),
  email: str(row.EMAIL_ADDRESS),
  jobTitle: str(row.JOB_TITLE),
  department: str(row.DEPARTMENT),
  joiningDate: str(row.JOINING_DATE),
});

export const employeeRepository = (db) =>
  oracleReportRepository(db, employeeListSpec(db.tables), mapEmployeeRow);
