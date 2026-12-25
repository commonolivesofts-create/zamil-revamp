// Attendance Card (CI3 /report/attendance-card + Interface upload):
//   POST /attendance-card/list, /attendance-card/export   (ATTENDANCE_CARD:VIEW [+ EXPORT])
//   POST /attendance-card/upload  multipart: file, mode=preview|import   (ATTENDANCE_CARD:UPLOAD)
// The file stays in memory (one file, UPLOAD_MAX_BYTES); the permission check runs before the
// body is read, so callers without UPLOAD never get a file parsed.
import Joi from 'joi';
import multer from 'multer';

import { AppError } from '../../../shared/errors/AppError.js';
import { sendSuccess } from '../../../shared/responses/apiResponse.js';
import { PERMISSIONS } from '../attendance.constants.js';
import { dash, dMY } from '../attendance.format.js';
import { dateFilter, textFilter, validate } from '../attendance.validation.js';
import {
  parseAttendanceRows,
  readSheet,
  UPLOAD_MAX_BYTES,
  UPLOAD_PREVIEW_LIMIT,
} from '../data/cardFile.parser.js';
import { registerReportRoutes } from './report.js';

export const attendanceCardFilters = {
  empNo: textFilter,
  empName: textFilter,
  attDate: dateFilter,
};

/** CI3 export: readable headers, dates as d M Y, '-' for missing values. */
export const ATTENDANCE_CARD_EXPORT = Object.freeze({
  filePrefix: 'attendance_card_data',
  emptyMessage: 'No attendance card data found to export.',
  columns: [
    { label: 'Employee Number', value: (r) => r.empNo },
    { label: 'Employee Name', value: (r) => r.empName },
    { label: 'Attendance Date', value: (r) => dash(dMY(r.attDate)) },
    { label: 'Punch In', value: (r) => dash(r.punchIn) },
    { label: 'Punch Out', value: (r) => dash(r.punchOut) },
  ],
});

const uploadBodySchema = Joi.object({
  mode: Joi.string().valid('preview', 'import').default('preview'),
}).options({ stripUnknown: true });

const MULTER_MESSAGES = {
  LIMIT_FILE_SIZE: `The file is larger than ${UPLOAD_MAX_BYTES / 1024 / 1024} MB.`,
  LIMIT_FILE_COUNT: 'Upload one file at a time.',
  LIMIT_UNEXPECTED_FILE: 'Upload the attendance file in the "file" field.',
};

const multipart = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: UPLOAD_MAX_BYTES, files: 1, fields: 5, fieldSize: 1024, parts: 6 },
}).single('file');

/** multer with its errors as 400 VALIDATION (never a 500 with the library's text). */
const readFile = (req, res, next) =>
  multipart(req, res, (error) => {
    if (!error) return next();
    const message =
      error.name === 'MulterError'
        ? (MULTER_MESSAGES[error.code] ?? 'Invalid file upload.')
        : 'Invalid file upload.';
    return next(new AppError(400, 'VALIDATION', message));
  });

/**
 * @param {object} deps
 * @param {import('express').Router} deps.router
 * @param {Function} deps.authorize
 * @param {{ list: Function, exportRows: Function, importRows: Function }} deps.attendanceCard
 */
export function registerAttendanceCardRoutes({ router, authorize, attendanceCard }) {
  registerReportRoutes({
    router,
    authorize,
    path: '/attendance-card',
    permissions: {
      view: PERMISSIONS.ATTENDANCE_CARD_VIEW,
      export: PERMISSIONS.ATTENDANCE_CARD_EXPORT,
    },
    filters: attendanceCardFilters,
    repository: attendanceCard,
    csv: ATTENDANCE_CARD_EXPORT,
  });

  const upload = PERMISSIONS.ATTENDANCE_CARD_UPLOAD;
  router.post(
    '/attendance-card/upload',
    authorize(upload.resource, upload.action),
    readFile,
    validate({ body: uploadBodySchema }),
    async (req, res) => {
      if (!req.file?.buffer?.length)
        throw new AppError(400, 'VALIDATION', 'Please select an attendance CSV or XLSX file.');
      const parsed = parseAttendanceRows(await readSheet(req.file.buffer, req.file.originalname));

      if (req.body.mode === 'preview') {
        sendSuccess(res, {
          message: 'Attendance file validated successfully.',
          summary: {
            totalDataRows: parsed.totalDataRows,
            validRows: parsed.valid.length,
            invalidRows: parsed.errors.length,
          },
          rows: parsed.valid.slice(0, UPLOAD_PREVIEW_LIMIT),
          errors: parsed.errors.slice(0, UPLOAD_PREVIEW_LIMIT),
        });
        return;
      }

      if (parsed.valid.length === 0) {
        throw new AppError(
          400,
          'VALIDATION',
          'No valid attendance rows were found.',
          parsed.errors.slice(0, UPLOAD_PREVIEW_LIMIT),
        );
      }
      const outcome = await attendanceCard.importRows(parsed.valid);
      sendSuccess(res, {
        message: 'Attendance file imported successfully.',
        totalRows: parsed.valid.length,
        insertedRows: outcome.insertedRows,
        updatedRows: outcome.updatedRows,
        skippedRows: outcome.skipped.length,
        skipped: outcome.skipped.slice(0, UPLOAD_PREVIEW_LIMIT),
        invalidRows: parsed.errors.length,
        validationErrors: parsed.errors.slice(0, UPLOAD_PREVIEW_LIMIT),
      });
    },
  );
}
