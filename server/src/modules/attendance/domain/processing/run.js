// Attendance processing run (CI3 ProcessAttendanceModel::process_attendance_range; ported from the
// standalone processing/service.ts): every day of the range for every target employee, same rules,
// same summary. Employees are independent, so a few are processed at once; the summary keeps CI3's
// order. The repository is injected (data/processing.repository.js, or a fake in tests).
import { AppError } from '../../../../shared/errors/AppError.js';
import { daysBetween, processDay } from './day.js';

const CONCURRENCY = 4;

const COUNTER_KEYS = [
  'processedRows',
  'insertedRows',
  'updatedRows',
  'presentRows',
  'weeklyHolidayRows',
  'leaveRows',
  'absenceWithoutPermissionRows',
  'blankPunchRows',
  'errorRows',
];
const zeroCounts = () => Object.fromEntries(COUNTER_KEYS.map((key) => [key, 0]));

async function processEmployee(repo, employee, days, occasions) {
  const counts = zeroCounts();
  const rowErrors = [];
  const empNo = employee.employeeNumber.trim();
  const masterName = employee.fullName.trim();

  if (empNo === '') {
    counts.errorRows++;
    return {
      counts,
      rowErrors,
      employeeErrors: ['Skipped one employee because EMPLOYEE_NUMBER is empty.'],
    };
  }
  const from = days[0];
  const to = days[days.length - 1];
  counts.processedRows = days.length;

  const failRows = (error, rows) => {
    for (const { day, name } of rows) {
      counts.errorRows++;
      rowErrors.push({ employeeNumber: empNo, employeeName: name, attendanceDate: day, error });
    }
  };

  let results;
  let existing;
  try {
    const data = { ...(await repo.employeeData(empNo, from, to)), occasions };
    // CI3 looked up the profile only when both the master and the card had no name.
    const cardName = new Map(data.cards.map((c) => [c.day, c.empName]));
    const needsProfile = masterName === '' && days.some((day) => !cardName.get(day)?.trim());
    const profileName = needsProfile ? await repo.profileName(empNo) : '';
    results = days.map((day) => processDay(empNo, masterName, profileName, data, day));
    existing = await repo.existingDays(empNo, from, to);
  } catch {
    // CI3 caught the failure for each day and wrote nothing. The database text is not echoed.
    failRows(
      'Processing failed.',
      days.map((day) => ({ day, name: masterName })),
    );
    return { counts, rowErrors, employeeErrors: [] };
  }

  for (const result of results) for (const counter of result.counters) counts[counter]++;

  const rows = results.map((r) => r.row);
  const saved = (row) => {
    if (existing.has(row.ATT_DATE)) counts.updatedRows++;
    else counts.insertedRows++;
  };
  try {
    // Fast path: the employee's whole range in one transaction.
    await repo.saveRows(rows);
    rows.forEach(saved);
  } catch {
    // CI3 wrote day by day, so one bad row lost only that day ("Update failed." / "Insert
    // failed."). Retry the rows one at a time to end in the same state.
    for (const row of rows) {
      try {
        await repo.saveRows([row]);
        saved(row);
      } catch {
        failRows(existing.has(row.ATT_DATE) ? 'Update failed.' : 'Insert failed.', [
          { day: row.ATT_DATE, name: row.EMP_NAME ?? '' },
        ]);
      }
    }
  }
  return { counts, rowErrors, employeeErrors: [] };
}

/** Runs `work` over `items` with at most `limit` in flight; results keep the input order. */
export async function mapLimited(items, limit, work) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await work(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/**
 * @param {ReturnType<import('../../data/processing.repository.js').processingRepository>} repo
 * @param {{ department: string, employeeNumber: string, fromDate: string, toDate: string }} request
 */
export async function runProcessing(repo, request) {
  const department = request.department.trim();
  const employeeNumber = request.employeeNumber.trim().toUpperCase();
  const { fromDate, toDate } = request;

  const employees = await repo.targetEmployees(department, employeeNumber, fromDate, toDate);
  if (employees.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'No employees found for processing.');
  }

  const days = daysBetween(fromDate, toDate);
  const occasions = await repo.occasions(fromDate, toDate);
  const outcomes = await mapLimited(employees, CONCURRENCY, (employee) =>
    processEmployee(repo, employee, days, occasions),
  );

  const summary = {
    department,
    employeeNumber,
    dateFrom: fromDate,
    dateTo: toDate,
    totalEmployees: employees.length,
    ...zeroCounts(),
    employeeErrors: [],
    rowErrors: [],
  };
  for (const outcome of outcomes) {
    for (const key of COUNTER_KEYS) summary[key] += outcome.counts[key];
    summary.employeeErrors.push(...outcome.employeeErrors);
    summary.rowErrors.push(...outcome.rowErrors);
  }
  return summary;
}
