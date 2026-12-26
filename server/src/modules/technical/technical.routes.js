import { Router } from 'express';
import multer from 'multer';
import { createRequireCsrfToken } from '../../middleware/csrf.js';
import { validate } from '../../middleware/validate.js';
import { AppError } from '../../shared/errors/AppError.js';
import { incomingDiskStorage, removeLeftoverUploads } from '../../shared/storage/stagedUploads.js';
import { createTechnicalController } from './technical.controller.js';
import {
  bodySchema,
  consumptionSchema,
  emptySchema,
  fileParams,
  idParams,
  listQuerySchema,
  uploadSchema,
} from './technical.validation.js';
import { TECHNICAL_MODULE } from './technical.workflow.js';

const MAX_FILE_BYTES = 10 * 1024 * 1024;

/** The routes of one form; the three forms have the same endpoints under their own path. */
export function createTechnicalRouter({ form, service, authenticate, authorize, auditService }) {
  const router = Router();
  const controller = createTechnicalController(service);
  const requireCsrfToken = createRequireCsrfToken({ auditService });
  const resource = `${TECHNICAL_MODULE}.${form.resource}`;
  const read = (schemas = {}) => [
    authenticate,
    authorize(resource, 'VIEW'),
    validate({ query: emptySchema, ...schemas }),
  ];
  const guard = (action) => [authenticate, requireCsrfToken, authorize(resource, action)];
  const write = (action, schemas = {}) => [
    ...guard(action),
    validate({ query: emptySchema, body: emptySchema, ...schemas }),
  ];
  // One file per request, streamed to a temporary file after the permission check.
  const upload = multer({
    storage: incomingDiskStorage(),
    limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 2, fieldSize: 200 },
    defParamCharset: 'utf8',
  }).single('file');
  const receiveFile = (req, res, next) => {
    removeLeftoverUploads(req, res, () => {});
    upload(req, res, (error) => {
      if (!error) return next();
      if (error.name !== 'MulterError') return next(error);
      const message =
        error.code === 'LIMIT_FILE_SIZE' ? 'A file can be at most 10 MB' : 'File upload failed';
      return next(
        new AppError(400, 'VALIDATION_ERROR', 'Request validation failed', [
          { field: 'file', message },
        ]),
      );
    });
  };

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  const id = { params: idParams };
  router.get('/lookups', ...read(), controller.lookups);
  router.get('/', ...read({ query: listQuerySchema(form) }), controller.list);
  router.post('/', ...write('CREATE', { body: bodySchema(form) }), controller.create);
  router.get('/:id', ...read(id), controller.get);
  router.put('/:id', ...write('UPDATE', { ...id, body: bodySchema(form) }), controller.update);
  router.post('/:id/submit', ...write('UPDATE', id), controller.submit);
  router.post('/:id/revisions', ...write('CREATE', id), controller.revise);
  router.put(
    '/:id/consumption',
    ...write('UPDATE', { ...id, body: consumptionSchema(form) }),
    controller.saveConsumption,
  );
  router.post(
    '/:id/files',
    ...guard('UPDATE'),
    receiveFile,
    validate({ ...id, query: emptySchema, body: uploadSchema(form) }),
    controller.addFile,
  );
  router.get('/:id/files/:fileId', ...read({ params: fileParams }), controller.downloadFile);
  router.delete(
    '/:id/files/:fileId',
    ...write('UPDATE', { params: fileParams }),
    controller.removeFile,
  );
  return router;
}
