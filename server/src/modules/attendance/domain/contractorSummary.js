// The three CI3 Contractor Summary tables (contractor_summary/summary.js: renderSummaryTab,
// renderReportTab, renderGroupwiseTab) for the Excel files: headers, rows, subtotals and totals.
// The page shows the same tables (client/src/features/attendance/attContractorSummary.js); a
// client test compares the two. Pure: no Express, no database.

/** View name (as sent by the page) -> CI3 file name. */
export const SUMMARY_VIEWS = Object.freeze({
  summary: 'Contractor_Summary',
  report: 'Contractor_Report',
  group: 'Contractor_Group_Summary',
});

const number = (value) => parseFloat(value ?? '') || 0;
/** CI3 formatNumber: always two decimals, 0.00 for anything that is not a number. */
const fixed = (value) => number(value).toFixed(2);

/** One row per employee, with a subtotal each time the contractor or division changes. */
function summaryTable(rows) {
  const out = [];
  const total = { hrs: 0, cost: 0 };
  let group = null;
  const flush = () => {
    if (!group) return;
    out.push({
      subtotal: true,
      cells: [
        ...['', '', '', '', 'Employees:', group.employees, '', 'Subtotal', ''],
        fixed(group.hrs),
        fixed(group.cost),
      ],
    });
  };
  rows.forEach((r, index) => {
    if (!group || group.conNo !== r.conNo || group.division !== r.division) {
      flush();
      group = { conNo: r.conNo, division: r.division, employees: 0, hrs: 0, cost: 0 };
    }
    const hrs = number(r.totHrs);
    const cost = number(r.totCost);
    group.employees += 1;
    group.hrs += hrs;
    group.cost += cost;
    total.hrs += hrs;
    total.cost += cost;
    out.push({
      cells: [
        ...[index + 1, r.conNo, r.conName, r.division, r.dep, r.employeeNumber, r.employeeName],
        ...[r.iqamah, r.rate, fixed(hrs), fixed(cost)],
      ],
    });
  });
  flush();
  return {
    head: [
      ...['#', 'Con No', 'Contractor Name', 'Div', 'Department', 'Emp No', 'Emp Name'],
      ...['Iqamah', 'Rate', 'Tot Hrs', 'Tot Cost'],
    ],
    rows: out,
    foot: ['', '', '', '', '', '', '', '', 'Total', fixed(total.hrs), fixed(total.cost)],
    amounts: [8, 9, 10],
  };
}

const reportTable = (rows) => ({
  head: [
    ...['#', 'Date', 'Con #', 'Con Name', 'Dep ID', 'Dept', 'Emp #', 'Emp Name'],
    ...['Punch In', 'Punch Out', 'Act Hrs'],
  ],
  rows: rows.map((r, index) => ({
    cells: [
      ...[index + 1, r.tDate, r.conNo, r.conName, r.depId, r.dep, r.empNo, r.employeeName],
      ...[r.innPIn, r.outtPOut, fixed(r.actHrs)],
    ],
  })),
  foot: [
    ...['', '', '', '', '', '', '', '', '', 'Total'],
    fixed(rows.reduce((sum, r) => sum + number(r.actHrs), 0)),
  ],
  amounts: [10],
});

const employees = (row) => parseInt(row.totalEmp ?? '', 10) || 0;
const groupTable = (rows) => ({
  head: ['#', 'Con No', 'Contractor Name', 'Total Employees', 'Total Cost'],
  rows: rows.map((r, index) => ({
    cells: [index + 1, r.conNo, r.conName, employees(r), fixed(r.totalCost)],
  })),
  foot: [
    ...['', '', 'Total', rows.reduce((sum, r) => sum + employees(r), 0)],
    fixed(rows.reduce((sum, r) => sum + number(r.totalCost), 0)),
  ],
  amounts: [4],
});

const BUILDERS = Object.freeze({ summary: summaryTable, report: reportTable, group: groupTable });

/**
 * @param {keyof typeof SUMMARY_VIEWS} view
 * @param {readonly object[]} rows the repository rows of that view
 * @returns {{ head: string[], rows: { cells: (string|number|null)[], subtotal?: boolean }[],
 *   foot: (string|number)[], amounts: number[] }} `amounts`: indexes of the decimal columns
 */
export const contractorSummaryTable = (view, rows) => BUILDERS[view](rows);
