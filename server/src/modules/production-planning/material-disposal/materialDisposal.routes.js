import { Router } from 'express';
import Joi from 'joi';
import multer from 'multer';
import { createRequireCsrfToken } from '../../../middleware/csrf.js';
import { validate } from '../../../middleware/validate.js';
import { POOLS, withConnection as defaultWithConnection } from '../../../database/oracle.js';
import { AppError } from '../../../shared/errors/AppError.js';
import { sendPaginated, sendSuccess } from '../../../shared/responses/apiResponse.js';
import {
  incomingDiskStorage,
  removeLeftoverUploads,
} from '../../../shared/storage/stagedUploads.js';
import {
  emptySchema,
  positiveIdSchema,
  isoDateSchema,
} from '../../../shared/validation/common.validation.js';
import * as repository from './materialDisposal.repository.js';
import { createMaterialDisposalController } from './materialDisposal.controller.js';
import { createMaterialDisposalService } from './materialDisposal.service.js';
import { DISPOSAL } from './materialForms.js';

export const MATERIAL_DISPOSAL_FORM_CODE = DISPOSAL.formCode;

/** True when the user requested or acted on this record's Workflow Manager V2 approval. */
export async function isApprovalParticipant(
  runtime,
  connection,
  { userId, headerId, formCode = MATERIAL_DISPOSAL_FORM_CODE },
) {
  if (!runtime || userId === null || userId === undefined) return false;
  let cycles;
  try {
    cycles = await runtime.timeline(connection, {
      formCode,
      recordKey: { HEADER_ID: String(headerId) },
    });
  } catch (error) {
    if (error?.statusCode === 404) return false; // form not registered in Workflow Manager V2
    throw error;
  }
  const actor = String(userId);
  return cycles.some(
    (cycle) =>
      String(cycle.requesterUserId) === actor ||
      (cycle.tasks ?? []).some((task) =>
        [task.holderUserId, task.originalUserId].some((id) => String(id) === actor),
      ),
  );
}
const draftBody = Joi.object({
  draft: Joi.string()
    .trim()
    .min(2)
    .max(1024 * 1024)
    .required(),
});
const draftParams = Joi.object({ headerId: positiveIdSchema.required() });
const attachmentParams = Joi.object({
  headerId: positiveIdSchema.required(),
  attachmentId: positiveIdSchema.required(),
});

const reportQuery = (form) =>
  Joi.object({
    page: Joi.number().integer().min(1).max(1000000).default(1),
    limit: Joi.number().integer().min(1).max(100).default(25),
    q: Joi.string().trim().max(100),
    type: Joi.string().valid(...form.types),
    division: Joi.string().valid('AAP', 'PKG'),
    status: Joi.string().valid('Draft', 'Inprocess', 'Accepted', 'Approved', 'Rejected'),
    dateFrom: isoDateSchema(),
    dateTo: isoDateSchema(),
  }).custom((value, helpers) =>
    value.dateFrom && value.dateTo && value.dateFrom > value.dateTo
      ? helpers.error('any.invalid')
      : value,
  );

export function materialDisposalRoutes({
  authenticate,
  authorize,
  auditService,
  db,
  wf2Runtime = null,
  form = DISPOSAL,
  service = createMaterialDisposalService({ form }),
}) {
  const RESOURCE = form.resource;
  const query = reportQuery(form);
  const router = Router();
  router.use(
    authenticate,
    authorize(RESOURCE, 'VIEW'),
    removeLeftoverUploads,
    (_req, res, next) => {
      res.set('Cache-Control', 'no-store');
      next();
    },
  );
  const withConnection = db.withConnection ?? defaultWithConnection;
  const csrf = createRequireCsrfToken({ auditService });
  const controller = createMaterialDisposalController(service);
  const receiveFiles = multer({
    storage: incomingDiskStorage(),
    limits: { fileSize: 24 * 1024 * 1024, files: 5, fields: 1, fieldSize: 1024 * 1024 },
  }).array('files', 5);
  const upload = (req, res, next) =>
    receiveFiles(req, res, (error) => {
      if (!error) return next();
      const tooLarge = error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE';
      return next(
        new AppError(
          tooLarge ? 413 : 400,
          tooLarge ? 'UPLOAD_TOO_LARGE' : 'VALIDATION_ERROR',
          tooLarge ? 'An attachment exceeds the 24 MB file limit.' : 'Invalid attachment upload.',
        ),
      );
    });
  const scoped = (auth, read) =>
    withConnection(POOLS.LOW, async (connection) => {
      const owner = await repository.legacyOwner(connection, auth.userId);
      if (!owner) throw new AppError(403, 'FORBIDDEN', 'Employee mapping unavailable.');
      return read(connection, owner);
    });
  const inventoryQuery = Joi.object({
    division: query.extract('division').required(),
    q: Joi.string().trim().allow('').max(100),
    code: Joi.string().trim().max(100),
  }).oxor('q', 'code');
  router.get(
    '/inventory',
    authorize(RESOURCE, 'CREATE'),
    validate({ query: inventoryQuery }),
    async (req, res) => {
      const rows = await scoped(req.auth, (connection) =>
        repository.inventory(connection, req.query),
      );
      return sendSuccess(res, rows);
    },
  );
  router.get('/', validate({ query }), async (req, res) => {
    const result = await scoped(req.auth, (connection, owner) =>
      repository.report(connection, owner, req.query, form),
    );
    return sendPaginated(res, result.items, result);
  });
  router.post(
    '/',
    csrf,
    authorize(RESOURCE, 'CREATE'),
    upload,
    validate({ body: draftBody, query: emptySchema }),
    controller.create,
  );
  router.get(
    '/:headerId',
    validate({ params: Joi.object({ headerId: positiveIdSchema.required() }), query: emptySchema }),
    async (req, res) => {
      const { headerId } = req.params;
      const record = await scoped(
        req.auth,
        async (connection, owner) =>
          (await repository.detail(connection, owner, headerId, form)) ??
          ((await isApprovalParticipant(wf2Runtime, connection, {
            userId: req.auth.userId,
            headerId,
            formCode: form.formCode,
          }))
            ? repository.detail(connection, null, headerId, form)
            : null),
      );
      if (!record) throw new AppError(404, 'NOT_FOUND', `${form.label} not found.`);
      return sendSuccess(res, record);
    },
  );
  router.put(
    '/:headerId',
    csrf,
    authorize(RESOURCE, 'UPDATE'),
    upload,
    validate({ params: draftParams, body: draftBody, query: emptySchema }),
    controller.update,
  );
  router.get(
    '/:headerId/attachments/:attachmentId',
    validate({ params: attachmentParams, query: emptySchema }),
    controller.attachment,
  );
  return router;
}
