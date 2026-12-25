// Reads a biometric attendance export (CSV or XLSX) and turns it into validated rows (ported from
// the standalone attendanceCard/fileParser.ts; CI3 Attendance_file_reader + buildAttendanceRows).
//
// The file is untrusted: the type is checked from its first bytes (not only the name), the row
// count is capped, XLSX is read with exceljs (no formulas evaluated, no macros) and every value is
// normalised to a plain string before it reaches SQL (as binds). CI3 rules kept: header row found
// by its column names, both punches required, duplicate employee + date in the file rejected
// (first wins), same error texts. Fixed as in the standalone app: '8.30' and '0830' read as times,
// real file row numbers, unpadded day-first dates, first visible worksheet, no strtotime guessing.
import ExcelJS from 'exceljs';
import { parse } from 'csv-parse/sync';

import { AppError } from '../../../shared/errors/AppError.js';

/** Upload limits (CI3 had none; the standalone app used 10 MB). */
export const UPLOAD_MAX_BYTES = 10 * 1024 * 1024;
/** Data rows accepted in one file (a month of punches for ~1 500 employees is ~45 000). */
export const UPLOAD_MAX_ROWS = 50_000;
/** Rows and errors returned to the browser for the preview and the import result. */
export const UPLOAD_PREVIEW_LIMIT = 100;

const fail = (message) => new AppError(400, 'VALIDATION', message);

/* ---------------- Reading ---------------- */

const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04];

/** 'csv' | 'xlsx' from the name, confirmed by the content (an XLSX is a ZIP; a CSV is text). */
export function detectFileType(buffer, fileName) {
  const extension = String(fileName ?? '')
    .split('.')
    .pop()
    ?.toLowerCase();
  const isZip = buffer.length >= 4 && ZIP_MAGIC.every((byte, i) => buffer[i] === byte);
  if (extension === 'xlsx' && isZip) return 'xlsx';
  if (extension === 'csv' && !isZip && !buffer.subarray(0, 4096).includes(0)) return 'csv';
  throw fail('Only CSV and XLSX files are supported. Please save old XLS files as XLSX.');
}

/** @returns {Promise<{ row: number, cells: (string|number|Date|null)[] }[]>} */
export async function readSheet(buffer, fileName) {
  return detectFileType(buffer, fileName) === 'csv' ? readCsv(buffer) : readXlsx(buffer);
}

const tooMany = () =>
  fail(
    `The file has more than ${UPLOAD_MAX_ROWS.toLocaleString('en-US')} rows. Split it and upload each part.`,
  );

function readCsv(buffer) {
  let records;
  try {
    records = parse(buffer, {
      bom: true,
      relax_column_count: true,
      relax_quotes: true,
      info: true,
      skip_empty_lines: false,
      to_line: UPLOAD_MAX_ROWS + 2,
    });
  } catch {
    throw fail('Unable to read the CSV file. Check that it is a valid comma-separated file.');
  }
  if (records.length > UPLOAD_MAX_ROWS + 1) throw tooMany();
  return records.map(({ record, info }) => ({ row: info.lines, cells: record }));
}

function cellValue(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' || typeof value === 'number' || value instanceof Date) return value;
  if (typeof value === 'boolean') return String(value);
  if (typeof value !== 'object') return null;
  if (Array.isArray(value.richText)) return value.richText.map((part) => part.text).join('');
  if ('result' in value) return cellValue(value.result);
  if ('text' in value) return String(value.text);
  return null;
}

async function readXlsx(buffer) {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer);
  } catch {
    throw fail('Unable to open XLSX file.');
  }
  const sheet = workbook.worksheets.find((ws) => ws.state === 'visible') ?? workbook.worksheets[0];
  if (!sheet) throw fail('The first worksheet could not be read.');
  if (sheet.rowCount > UPLOAD_MAX_ROWS + 1) throw tooMany();
  const rows = [];
  for (let r = 1; r <= sheet.rowCount; r++) {
    const row = sheet.getRow(r);
    const cells = [];
    for (let c = 1; c <= Math.min(row.cellCount, 50); c++)
      cells.push(cellValue(row.getCell(c).value));
    rows.push({ row: r, cells });
  }
  return rows;
}

/* ---------------- Normalising values ---------------- */

const pad = (n) => String(n).padStart(2, '0');
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function validDate(year, month, day) {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return `${year}-${pad(month)}-${pad(day)}`;
}

function validTime(hours, minutes) {
  if (hours > 23 || minutes > 59) return null;
  return `${pad(hours)}:${pad(minutes)}`;
}

/**
 * A time of day as 'HH:MM' (24 h) from 'H:MM', 'HH:MM', 'HH:MM:SS', 'HMM'/'HHMM', '8.30' or
 * 'hh:mm AM/PM'; null when unreadable (standalone shared formatPunch).
 */
export function formatPunch(value) {
  const text = String(value ?? '').trim();
  if (!text) return null;
  const digits = /^(\d{3,4})$/.exec(text);
  if (digits) {
    const padded = digits[1].padStart(4, '0');
    return validTime(+padded.slice(0, 2), +padded.slice(2));
  }
  const match = /^(\d{1,2})[:.](\d{2})(?:[:.]\d{2})?\s*([AaPp][Mm])?$/.exec(text);
  if (!match) return null;
  let hours = +match[1];
  const minutes = +match[2];
  const meridiem = match[3]?.toUpperCase();
  if (meridiem) {
    if (hours < 1 || hours > 12) return null;
    hours = (hours % 12) + (meridiem === 'PM' ? 12 : 0);
  }
  return validTime(hours, minutes);
}

/** YYYY-MM-DD, or null when the value is not a readable date. */
export function normalizeDate(cell) {
  if (cell === null || cell === undefined) return null;
  if (cell instanceof Date) {
    return cell.getUTCFullYear() < 1900 || Number.isNaN(cell.getTime())
      ? null
      : cell.toISOString().slice(0, 10);
  }
  const text = String(cell).trim();
  if (!text || text.length > 40) return null;
  if (/^\d{8}$/.test(text))
    return validDate(+text.slice(0, 4), +text.slice(4, 6), +text.slice(6, 8));
  if (/^\d+(\.\d+)?$/.test(text)) {
    // Excel serial date (days since 1899-12-30), e.g. 45306 = 2024-01-15.
    const serial = Math.floor(Number(text));
    if (serial < 20000 || serial > 99999) return null;
    return new Date(Date.UTC(1899, 11, 30) + serial * 86_400_000).toISOString().slice(0, 10);
  }
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(text);
  if (m) return validDate(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text);
  if (m) return validDate(+m[3], +m[2], +m[1]) ?? validDate(+m[3], +m[1], +m[2]);
  const month = (name) => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;
  m = /^(\d{1,2})[\s-]([A-Za-z]{3,9})[\s-,]+(\d{4})$/.exec(text);
  if (m && month(m[2])) return validDate(+m[3], month(m[2]), +m[1]);
  m = /^([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})$/.exec(text);
  if (m && month(m[1])) return validDate(+m[3], month(m[1]), +m[2]);
  return null;
}

/** HH:MM (24 h), or null when the value is not a readable time. */
export function normalizeTime(cell) {
  if (cell === null || cell === undefined) return null;
  if (cell instanceof Date) {
    return Number.isNaN(cell.getTime())
      ? null
      : `${pad(cell.getUTCHours())}:${pad(cell.getUTCMinutes())}`;
  }
  if (typeof cell === 'number' || (/^\d*\.\d+$/.test(String(cell).trim()) && Number(cell) < 1)) {
    // Excel time: a fraction of a day (date-times keep only their fraction).
    const value = Number(cell);
    if (!Number.isFinite(value) || value < 0) return null;
    const minutes = Math.round((value % 1) * 1440) % 1440;
    return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
  }
  return formatPunch(cell);
}

/* ---------------- Rows ---------------- */

const REQUIRED = ['employee id', 'date', 'first punch', 'last punch'];
const normalizeHeader = (value) =>
  String(value ?? '')
    .replace(/[_-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
/** Text cell, trimmed and bounded (XX_DIGI_ATT_ATT_CARD columns are short). */
const textOf = (value, max) =>
  String(value ?? '')
    .trim()
    .slice(0, max);

/**
 * @param {{ row: number, cells: unknown[] }[]} rows
 * @returns {{ totalDataRows: number, valid: { row: number, empNo: string, empName: string, attDate: string, punchIn: string, punchOut: string }[], errors: { row: number, employeeId: string, errors: string }[] }}
 */
export function parseAttendanceRows(rows) {
  if (rows.every((r) => r.cells.every((c) => c === null || String(c).trim() === ''))) {
    throw fail('The uploaded file is empty.');
  }
  const headerIndex = rows.findIndex((r) => {
    const names = r.cells.map(normalizeHeader);
    return REQUIRED.every((name) => names.includes(name));
  });
  if (headerIndex < 0) {
    throw fail(
      'Required columns not found. Expected: Employee ID, Date, First Punch and Last Punch (First Name is optional).',
    );
  }
  const columns = new Map();
  rows[headerIndex].cells.forEach((cell, index) => {
    const name = normalizeHeader(cell);
    if (!columns.has(name)) columns.set(name, index);
  });
  const at = (cells, name) => {
    const index = columns.get(name);
    return index === undefined ? null : (cells[index] ?? null);
  };

  const valid = [];
  const errors = [];
  const seen = new Set();
  const dataRows = rows.slice(headerIndex + 1);

  for (const { row, cells } of dataRows) {
    const rawEmpNo = textOf(at(cells, 'employee id'), 200);
    const empNo = rawEmpNo.slice(0, 30);
    const empName = textOf(at(cells, 'first name'), 240);
    const attDate = normalizeDate(at(cells, 'date'));
    const punchIn = normalizeTime(at(cells, 'first punch'));
    const punchOut = normalizeTime(at(cells, 'last punch'));
    const blank = (name) => String(at(cells, name) ?? '').trim() === '';
    if (!empNo && blank('date') && blank('first punch') && blank('last punch')) continue;

    const problems = [];
    if (!empNo) problems.push('Employee ID is empty');
    else if (rawEmpNo.length > 30 || !/^[A-Za-z0-9-]+$/.test(empNo))
      problems.push('Invalid Employee ID');
    if (!attDate) problems.push('Invalid date');
    if (!punchIn) problems.push('Invalid First Punch');
    if (!punchOut) problems.push('Invalid Last Punch');
    const key = `${empNo.toUpperCase()}|${attDate}`;
    if (problems.length === 0 && seen.has(key))
      problems.push('Duplicate employee/date in uploaded file');

    if (problems.length) {
      errors.push({ row, employeeId: empNo, errors: problems.join(', ') });
      continue;
    }
    seen.add(key);
    valid.push({ row, empNo, empName, attDate, punchIn, punchOut });
  }

  return { totalDataRows: dataRows.length, valid, errors };
}
