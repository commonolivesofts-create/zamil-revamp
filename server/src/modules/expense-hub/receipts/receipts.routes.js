// Implements: API §4 receipts — upload (Own), file (Own, or whoever may see its report).
import { Router } from 'express';
import multer from 'multer';
import Joi from 'joi';
import { createRateLimiter } from '../../../middleware/rateLimit.js';
import { sendSuccess } from '../../../shared/responses/apiResponse.js';
import { schema, urlId } from '../validation/request.js';
import { authOf, canViewReceipt, requireAuth } from '../auth/rbac.js';
import { EhError } from '../expenseHub.errors.js';

const idParam = schema(Joi.object({ id: urlId() }));

export function receiptRoutes({ config, data, receipts, workflow, uploadRateLimit }) {
  const router = Router();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: config.receipts.maxUploadBytes, files: 1, fields: 5, parts: 6 },
  }).single('file');
  // Too large, several files, or a body that is not proper multipart: always the client's mistake.
  const receiveFile = (req, res, next) =>
    upload(req, res, (error) => {
      if (!error) return next();
      const maxMb = Math.floor(config.receipts.maxUploadBytes / (1024 * 1024));
      return next(
        new EhError(
          'VALIDATION',
          error.code === 'LIMIT_FILE_SIZE'
            ? `The file is too large (maximum ${maxMb} MB).`
            : 'Upload one receipt file.',
        ),
      );
    });
  // Each upload is decoded, scanned for a QR code and read by OCR.
  const uploadLimit = createRateLimiter(uploadRateLimit ?? { max: 60, windowMs: 60_000 });

  router.post('/receipts', requireAuth, uploadLimit, receiveFile, async (req, res) => {
    if (!req.file) throw new EhError('VALIDATION', 'Choose a receipt file to upload.');
    const result = await receipts.upload(authOf(req).personId, req.file);
    sendSuccess(res, result, 201);
  });

  router.get('/receipts/:id/file', requireAuth, async (req, res, next) => {
    const auth = authOf(req);
    const { id } = idParam.parse(req.params);
    const receipt = await data.read(async (r) => {
      const row = await r.receipts.get(id);
      if (!row) return undefined;
      const expense = row.expenseId ? await r.expenses.get(row.expenseId) : undefined;
      const report = expense?.reportId ? await r.reports.get(expense.reportId) : undefined;
      const visible = await canViewReceipt(auth, row, report, () =>
        workflow.isParticipant(r, report.reportId, auth.userId),
      );
      return visible ? row : undefined;
    });
    // Not found and not allowed look the same (no probing of receipt ids).
    if (!receipt) throw new EhError('NOT_FOUND', 'Receipt not found');
    res.set({
      'Content-Type': receipt.mime,
      'Content-Disposition': `inline; filename="${encodeURIComponent(receipt.originalName)}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.sendFile(receipts.absolutePath(receipt), { dotfiles: 'allow' }, (error) => {
      if (!error || res.headersSent) return;
      // The JSON error must not go out under the picture's headers.
      res.removeHeader('Content-Type');
      res.removeHeader('Content-Disposition');
      next(new EhError('NOT_FOUND', 'Receipt file not found'));
    });
  });

  return router;
}
