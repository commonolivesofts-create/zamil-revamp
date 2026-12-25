// Contractor Summary (CI3 /report/contractor-summary; standalone modules/contractors, routes 55-57):
//   GET  /contractor-summary/options -> { departments, contractors, ebsAvailable, ebsMessage }
//   POST /contractor-summary/run     { filters: { from?, to?, dept?, cont?, div? } }
//        -> { filters, summary, stats, records, ebsAvailable, ebsMessage }
//   POST /contractor-summary/export  { filters, format?, view? }
//        format 'csv' (default): the 11 CI3 columns of the summary, contractor_summary_<stamp>.csv;
//        format 'xlsx': the table of `view` (summary | report | group) as CI3's "Export Excel".
// ATTENDANCE.CONTRACTOR_SUMMARY:VIEW (+ :EXPORT for the export). Read only, so it follows
// ATTENDANCE_MODULE_ENABLED and not the contractors write switch. The punches and the department
// and job names come from the ADW mirror (decision D4-B): until it exists (ORA-00942), run answers
// ebsAvailable: false with empty lists and the export a 503 with the same message, never a 500.
import ExcelJS from 'exceljs';
import Joi from 'joi';

import { AppError } from '../../../shared/errors/AppError.js';
import { sendSuccess } from '../../../shared/responses/apiResponse.js';
import { PERMISSIONS } from '../attendance.constants.js';
import { toIsoDate } from '../attendance.format.js';
import { dateFilter, validate } from '../attendance.validation.js';
import { isMissingMirror } from '../data/ebsSource.js';
import { contractorSummaryTable, SUMMARY_VIEWS } from '../domain/contractorSummary.js';
import { formulaSafe, sendCsv } from './report.js';

export const CONTRACTOR_SUMMARY_UNAVAILABLE_MESSAGE =
  'Biometric punches are not available on this server yet, so Contractor Summary cannot be shown. Please try again later or contact the HR systems team.';

/** Names are compared as a whole, so the limit is the longest name (CON_NAME: 250). */
const nameFilter = Joi.string().trim().max(250).empty('');
const filters = Joi.object({
  // Any text here: a value that is not a date gets the CI3 message (resolveContractorSummaryQuery).
  from: Joi.string().trim().max(40).empty(''),
  to: Joi.string().trim().max(40).empty(''),
  dept: nameFilter,
  cont: nameFilter,
  div: nameFilter,
})
  .default({})
  .options({ stripUnknown: true });

export const contractorSummaryRunSchema = Joi.object({ filters }).options({ stripUnknown: true });
export const contractorSummaryExportSchema = Joi.object({
  filters,
  format: Joi.string().valid('csv', 'xlsx').default('csv'),
  view: Joi.string()
    .valid(...Object.keys(SUMMARY_VIEWS))
    .default('summary'),
}).options({ stripUnknown: true });

const isDate = (value) => !dateFilter.validate(value).error;

/** CI3 resolveSummaryFilters: the current month by default, valid dates, range in order. */
export function resolveContractorSummaryQuery(input, now = new Date()) {
  const from = input.from ?? toIsoDate(new Date(now.getFullYear(), now.getMonth(), 1));
  const to = input.to ?? toIsoDate(new Date(now.getFullYear(), now.getMonth() + 1, 0));
  if (!isDate(from) || !isDate(to))
    throw new AppError(400, 'VALIDATION', 'From/To must be valid dates.');
  if (from > to)
    throw new AppError(400, 'VALIDATION', 'From date must be less than or equal to To date.');
  return { from, to, dept: input.dept ?? '', cont: input.cont ?? '', div: input.div ?? '' };
}

/** CI3 get_summary column names, in order. */
export const CONTRACTOR_SUMMARY_EXPORT = Object.freeze({
  filePrefix: 'contractor_summary',
  emptyMessage: 'No summary data found to export.',
  columns: [
    { label: 'DIVISION', value: (r) => r.division },
    { label: 'CON_NO', value: (r) => r.conNo },
    { label: 'CON_NAME', value: (r) => r.conName },
    { label: 'DEP', value: (r) => r.dep },
    { label: 'JOB_NM', value: (r) => r.jobNm },
    { label: 'EMPLOYEE_NUMBER', value: (r) => r.employeeNumber },
    { label: 'EMPLOYEE_NAME', value: (r) => r.employeeName },
    { label: 'IQAMAH', value: (r) => r.iqamah },
    { label: 'RATE', value: (r) => r.rate },
    { label: 'TOT_HRS', value: (r) => r.totHrs },
    { label: 'TOT_COST', value: (r) => r.totCost },
  ],
});

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const ROWS_PER_TURN = 1000;

/**
 * Streams the table as an .xlsx attachment (CI3 sheet name "sheet-1"). Hours, rates and costs are
 * numbers; everything else is text, guarded against formulas like the CSV cells.
 */
async function sendTableXlsx(res, table, fileName) {
  const amounts = new Set(table.amounts);
  const cell = (value, index) => {
    if (value === null || value === undefined || value === '') return null;
    if (typeof value === 'number') return value;
    if (amounts.has(index) && Number.isFinite(Number(value))) return Number(value);
    return formulaSafe(value);
  };
  res.status(200).type(XLSX_TYPE).attachment(fileName);
  const book = new ExcelJS.stream.xlsx.WorkbookWriter({ stream: res, useStyles: true });
  const sheet = book.addWorksheet('sheet-1');
  // The rate is shown as stored; hours and costs always with two decimals.
  const fixed = table.amounts.filter((index) => table.head[index] !== 'Rate');
  const add = (cells) => {
    const row = sheet.addRow(cells.map(cell));
    for (const index of fixed) row.getCell(index + 1).numFmt = '0.00';
    row.commit();
  };
  sheet.addRow(table.head).commit();
  let written = 0;
  for (const row of table.rows) {
    add(row.cells);
    written += 1;
    // A month of punches is tens of thousands of rows: let other requests run in between.
    if (written % ROWS_PER_TURN === 0) await new Promise((resolve) => setImmediate(resolve));
  }
  add(table.foot);
  sheet.commit();
  await book.commit();
}

/** View -> repository method that loads its rows. */
const LOADERS = Object.freeze({ summary: 'summary', report: 'detail', group: 'stats' });

/**
 * @param {object} deps
 * @param {import('express').Router} deps.router
 * @param {Function} deps.authorize
 * @param {ReturnType<typeof import('../data/contractorSummary.repository.js').contractorSummaryRepository>} deps.contractorSummary
 * @param {() => Date} [deps.now]
 */
export function registerContractorSummaryRoutes({
  router,
  authorize,
  contractorSummary,
  now = () => new Date(),
}) {
  const { CONTRACTOR_SUMMARY_VIEW: view, CONTRACTOR_SUMMARY_EXPORT: exp } = PERMISSIONS;
  const canView = authorize(view.resource, view.action);
  const availability = (ebsAvailable) => ({
    ebsAvailable,
    ebsMessage: ebsAvailable ? null : CONTRACTOR_SUMMARY_UNAVAILABLE_MESSAGE,
  });

  router.get('/contractor-summary/options', canView, async (_req, res) => {
    const { departments, contractors, ebsAvailable } = await contractorSummary.options();
    sendSuccess(res, { departments, contractors, ...availability(ebsAvailable) });
  });

  router.post(
    '/contractor-summary/run',
    canView,
    validate({ body: contractorSummaryRunSchema }),
    async (req, res) => {
      const query = resolveContractorSummaryQuery(req.body.filters, now());
      try {
        const [summary, stats, records] = await Promise.all([
          contractorSummary.summary(query),
          contractorSummary.stats(query),
          contractorSummary.detail(query),
        ]);
        sendSuccess(res, { filters: query, summary, stats, records, ...availability(true) });
      } catch (error) {
        if (!isMissingMirror(error)) throw error;
        req.log?.warn?.({ err: error }, 'attendance contractor summary: EBS mirror missing');
        const empty = { summary: [], stats: [], records: [] };
        sendSuccess(res, { filters: query, ...empty, ...availability(false) });
      }
    },
  );

  router.post(
    '/contractor-summary/export',
    canView,
    authorize(exp.resource, exp.action),
    validate({ body: contractorSummaryExportSchema }),
    async (req, res) => {
      const { format, view: tab } = req.body;
      const query = resolveContractorSummaryQuery(req.body.filters, now());
      const load = format === 'csv' ? 'summary' : LOADERS[tab];
      let rows;
      try {
        rows = await contractorSummary[load](query);
      } catch (error) {
        if (!isMissingMirror(error)) throw error;
        throw new AppError(
          503,
          'EBS_MIRROR_UNAVAILABLE',
          CONTRACTOR_SUMMARY_UNAVAILABLE_MESSAGE,
          undefined,
          { cause: error },
        );
      }
      if (format === 'csv') sendCsv(res, CONTRACTOR_SUMMARY_EXPORT, rows);
      else
        await sendTableXlsx(res, contractorSummaryTable(tab, rows), `${SUMMARY_VIEWS[tab]}.xlsx`);
    },
  );
}
