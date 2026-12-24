// The generic "filtered, paginated list + CSV export" helper (ported from the standalone
// modules/report.ts). Each CI3 report is a ListSpec (allow-listed SQL), a row mapper and one call
// to registerReportRoutes(): POST <path>/list and POST <path>/export. Listing needs the report's
// VIEW permission; exporting needs VIEW and EXPORT. Lists answer inside sendSuccess ({ data }).
import { AppError } from '../../../shared/errors/AppError.js';
import { sendSuccess } from '../../../shared/responses/apiResponse.js';
import { csvFileName } from '../attendance.format.js';
import { exportQuerySchema, listQuerySchema, validate } from '../attendance.validation.js';

/* ---- CSV (CI3 fputcsv: header row, "\n" line endings, optional BOM) ---- */

/**
 * Text a spreadsheet would run as a formula (= + - @ tab CR LF at the start) gets an apostrophe.
 * A lone '-' (CI3's empty-value dash) cannot start a formula and is left as it is.
 */
export function formulaSafe(value) {
  const raw = String(value);
  return raw !== '-' && /^[=+\-@\t\r\n]/.test(raw) ? `'${raw}` : raw;
}

/**
 * One CSV cell, written like CI3's fputcsv so exported files stay byte-compatible: quoted only
 * when it contains a comma, quote, backslash or white space. Text goes through formulaSafe; real
 * numbers are left alone.
 */
export function csvCell(value) {
  if (value === null || value === undefined) return '';
  const text = typeof value === 'number' ? String(value) : formulaSafe(value);
  return /[",\s\\]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** One CSV line (with its "\n"). */
export const csvLine = (columns, row) => `${columns.map((c) => csvCell(c.value(row))).join(',')}\n`;

/**
 * @typedef {object} CsvExport
 * @property {string} filePrefix CI3 file name prefix, e.g. 'employee_data'
 * @property {{ label: string, value: (row: any) => unknown }[]} columns
 * @property {string} emptyMessage CI3 message when nothing matches
 * @property {boolean} [allowEmpty] CI3 wrote a header-only file instead of an error (Alerts)
 * @property {boolean} [bom] CI3 started the file with a UTF-8 byte order mark (Alerts)
 */

const ROWS_PER_WRITE = 500;

/**
 * Streams the rows as a CSV attachment, a block of lines per write so a large export is never
 * built as one string. An empty result is 404 with CI3's message unless `allowEmpty`.
 * @param {import('express').Response} res
 * @param {CsvExport} spec
 * @param {readonly object[]} rows
 */
export function sendCsv(res, spec, rows, fileName) {
  if (rows.length === 0 && !spec.allowEmpty)
    throw new AppError(404, 'NOT_FOUND', spec.emptyMessage);
  res
    .status(200)
    .type(spec.bom ? 'text/csv; charset=UTF-8' : 'text/csv')
    .attachment(fileName ?? csvFileName(spec.filePrefix));
  res.write(`${spec.bom ? '\uFEFF' : ''}${spec.columns.map((c) => csvCell(c.label)).join(',')}\n`);
  for (let start = 0; start < rows.length; start += ROWS_PER_WRITE) {
    let block = '';
    for (const row of rows.slice(start, start + ROWS_PER_WRITE))
      block += csvLine(spec.columns, row);
    res.write(block);
  }
  res.end();
}

/**
 * Registers POST <path>/list and, when `csv` is given, POST <path>/export.
 * @param {object} options
 * @param {import('express').Router} options.router
 * @param {string} options.path e.g. '/employees'
 * @param {(...args: any[]) => any} options.authorize main `authorize(resource, action)`
 * @param {{ view: { resource: string, action: string }, export?: { resource: string, action: string } }} options.permissions
 * @param {Record<string, import('joi').Schema>} options.filters filter keys and their schemas
 * @param {{ list: Function, exportRows: Function }} options.repository
 * @param {CsvExport} [options.csv]
 */
export function registerReportRoutes({
  router,
  path,
  authorize,
  permissions,
  filters,
  repository,
  csv,
}) {
  const { view, export: exportPermission } = permissions;
  const canView = authorize(view.resource, view.action);

  router.post(
    `${path}/list`,
    canView,
    validate({ body: listQuerySchema(filters) }),
    async (req, res) => {
      sendSuccess(res, await repository.list(req.body));
    },
  );

  if (!csv) return;
  if (!exportPermission) throw new Error(`${path}: a CSV export needs an export permission`);
  router.post(
    `${path}/export`,
    canView,
    authorize(exportPermission.resource, exportPermission.action),
    validate({ body: exportQuerySchema(filters) }),
    async (req, res) => {
      sendCsv(res, csv, await repository.exportRows(req.body));
    },
  );
}
