import { readFile } from 'node:fs/promises';
import Joi from 'joi';
import {
  POOLS,
  withConnection as defaultWithConnection,
  withTransaction as defaultWithTransaction,
} from '../../../database/oracle.js';
import { AppError } from '../../../shared/errors/AppError.js';
import { createDiskStorage } from '../../../shared/storage/diskStorage.js';
import {
  discardUploads,
  promoteUploads,
  stageUploads,
} from '../../../shared/storage/stagedUploads.js';
import { scanUploadedFile } from '../../../shared/storage/malwareScan.js';
import { validateUploadFile } from '../../../shared/storage/uploadValidation.js';
import * as defaultRepository from './materialDisposal.repository.js';
import { DISPOSAL } from './materialForms.js';

const draftSchema = (form) =>
  Joi.object({
    type: Joi.string()
      .valid(...form.types)
      .required(),
    division: Joi.string().valid('AAP', 'PKG').required(),
    lines: Joi.array()
      .min(1)
      .items(
        Joi.object({
          code: Joi.string().trim().min(1).max(500).required(),
          // Optional, as in CI3; when given, the quantity is checked against its stock.
          subinventory: Joi.string().trim().allow('').max(100).default(''),
          quantity: Joi.number().positive().precision(6).required(),
          remarks: Joi.string().trim().allow('').max(500),
        }).unknown(false),
      )
      .required(),
  }).unknown(false);

function parseDraft(value, form) {
  let draft;
  try {
    draft = JSON.parse(value);
  } catch {
    throw new AppError(400, 'VALIDATION_ERROR', `Invalid ${form.label.toLowerCase()} draft.`);
  }
  const { error, value: result } = draftSchema(form).validate(draft, {
    abortEarly: false,
    convert: true,
  });
  if (error) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Review the required material fields.', {
      fields: error.details.map((detail) => detail.path.join('.')),
    });
  }
  const keys = new Set();
  for (const line of result.lines) {
    const key = JSON.stringify([line.code, line.subinventory]);
    if (keys.has(key)) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Combine quantities for the same material and subinventory on one line.',
      );
    }
    keys.add(key);
  }
  return result;
}

async function checkFiles(files) {
  const totalBytes = files.reduce((total, file) => total + file.size, 0);
  if (totalBytes > 24 * 1024 * 1024) {
    throw new AppError(413, 'UPLOAD_TOO_LARGE', 'Attachments exceed the 24 MB total limit.');
  }
  for (const file of files) {
    const validation = await validateUploadFile(file);
    if (!validation.ok) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'One or more attachments have an unsupported format.',
      );
    }
    const buffer = file.buffer ?? (file.path ? await readFile(file.path) : null);
    await scanUploadedFile(buffer, { fileName: file.originalname });
  }
}

export function createMaterialDisposalService({
  repository = defaultRepository,
  withConnection = defaultWithConnection,
  withTransaction = defaultWithTransaction,
  storage = createDiskStorage(),
  form = DISPOSAL,
} = {}) {
  return {
    async saveDraft(auth, id, rawDraft, files = []) {
      const draft = parseDraft(rawDraft, form);
      const uploaded = Array.isArray(files) ? files : [];
      await checkFiles(uploaded);
      const staged = await stageUploads(
        storage,
        uploaded.map((file) => ({ buffer: file.buffer, fileName: file.originalname })),
      );
      let pendingFiles = [];
      try {
        const record = await withTransaction(POOLS.LOW, async (connection) => {
          const profile = await repository.requester(connection, auth.userId);
          if (!profile) {
            throw new AppError(403, 'FORBIDDEN', 'Employee mapping unavailable.');
          }
          const verified = await repository.verifiedLines(connection, draft);
          if (verified.error) {
            throw new AppError(422, 'VALIDATION_ERROR', verified.error, {
              field: verified.field,
            });
          }
          const owner = profile.OWNER_ID;
          let headerId;
          if (id) {
            const existing = await repository.lockDraft(connection, owner, id, form);
            if (!existing) {
              throw new AppError(404, 'NOT_FOUND', `${form.label} not found.`);
            }
            if (existing.status !== null && String(existing.status).trim() !== '') {
              throw new AppError(409, 'CONFLICT', 'Only an unsubmitted draft can be edited.');
            }
            headerId = existing.id;
            await repository.updateHeader(connection, {
              id: headerId,
              type: draft.type,
              division: draft.division,
              lines: verified.lines,
              form,
            });
          } else {
            headerId = await repository.insertHeader(connection, {
              owner,
              profile,
              type: draft.type,
              division: draft.division,
              lines: verified.lines,
              form,
            });
          }
          await repository.insertLines(connection, headerId, verified.lines);
          pendingFiles = [];
          for (const [index, file] of uploaded.entries()) {
            const fileName = file.originalname;
            const attachmentId = await repository.insertAttachment(connection, headerId, fileName);
            pendingFiles.push({ staged: staged[index], attachmentId, fileName });
          }
          return repository.detail(connection, owner, headerId, form);
        });
        await promoteUploads(storage, pendingFiles);
        return record;
      } catch (error) {
        await discardUploads(storage, staged);
        throw error;
      }
    },

    async readAttachment(auth, id, attachmentId) {
      const record = await withConnection(POOLS.LOW, async (connection) => {
        const owner = await repository.legacyOwner(connection, auth.userId);
        if (!owner) throw new AppError(403, 'FORBIDDEN', 'Employee mapping unavailable.');
        return repository.attachment(connection, owner, id, attachmentId, form);
      });
      if (!record) throw new AppError(404, 'NOT_FOUND', 'Attachment not found.');
      return {
        ...record,
        buffer: await storage.read({ attachmentId: record.id, fileName: record.fileName }),
      };
    },
  };
}
