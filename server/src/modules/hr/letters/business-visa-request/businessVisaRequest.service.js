import { randomUUID } from 'node:crypto';

import {
  POOLS,
  withConnection as defaultWithConnection,
  withTransaction as defaultWithTransaction,
} from '../../../../database/oracle.js';
import { cachedLookup } from '../../../../shared/cache/cachedLookup.js';
import { AppError } from '../../../../shared/errors/AppError.js';
import { logger } from '../../../../shared/logger/index.js';
import { validateUploadFile } from '../../../../shared/storage/uploadValidation.js';
import { actorIdentifiers, assertRecordAccess } from '../letterOwnership.js';

import * as repo from './businessVisaRequest.repository.js';
import { CHECKS, DATE_COLUMNS, TEXT_COLUMNS } from './businessVisaRequest.repository.js';
import { DIVISIONS } from './businessVisaRequest.validation.js';

const missing = () => new AppError(404, 'RESOURCE_NOT_FOUND', 'Business visa request not found');
const locked = (status) =>
  new AppError(409, 'STATE_CONFLICT', `Request is ${status} and cannot be modified`);
const invalidFile = (message) =>
  new AppError(400, 'VALIDATION_ERROR', 'Validation failed', [{ field: 'file', message }]);

const safeName = (name) => name.replace(/[^A-Za-z0-9._-]/g, '_');

// Drafts and rejected requests can be changed; in-process and approved ones are read-only.
const status = (row) => String(row.STATUS ?? '').toUpperCase();
const editable = (row) => ['DRAFT', 'REJECTED'].includes(status(row));

const divisionName = (code) => DIVISIONS.find((item) => item.code === code)?.name ?? code ?? '';

export function toRequest(row) {
  const item = {
    id: String(row.HEADER_ID),
    requestNo: row.REQ_NO ?? '',
    status: status(row) || 'DRAFT',
    requestedBy: row.REQUESTED_BY ?? '',
    createdAt: row.CREATED_AT ?? null,
    divisionName: divisionName(row.DIVISION),
  };
  for (const [field, column] of Object.entries(TEXT_COLUMNS)) item[field] = row[column] ?? '';
  for (const [field, column] of Object.entries(DATE_COLUMNS)) item[field] = row[column] ?? null;
  for (const [field, [column, checked]] of Object.entries(CHECKS))
    item[field] = row[column] === checked;
  // Signature block (legacy: Noted by = DIR_NAME, Approved by = GM_NAME).
  item.notedBy = row.DIR_NAME ?? '';
  item.approvedBy = row.GM_NAME ?? '';
  return item;
}

const toDocument = (row) => ({
  lineId: String(row.LINE_ID),
  name: row.DOC_NAME ?? '',
  fileName: row.DOC_FILE_NAME ?? '',
  attachedOn: row.DOC_ATTACHED_ON ?? null,
});

export function createBusinessVisaRequestService({
  repository = repo,
  withConnection = defaultWithConnection,
  withTransaction = defaultWithTransaction,
  storage,
  // The department list, shared by every user.
  lookupCache = null,
  // Optional HR-wide visibility override; when false, callers access only their own requests.
  hrCheck = async () => false,
} = {}) {
  const read = (work) => withConnection(POOLS.LOW, work);
  const write = (work) => withTransaction(POOLS.LOW, work);
  // On a cache hit no connection is needed; `connection` is used when the caller has one.
  const departments = (connection) =>
    cachedLookup(lookupCache, 'business-visa-request:departments', () =>
      connection ? repository.departments(connection) : read((c) => repository.departments(c)),
    );

  async function editableHeader(connection, id, actor, isHr) {
    const row = await repository.header(connection, id, { lock: true });
    if (!row) throw missing();
    assertRecordAccess(actor, [row.CREATED_BY], isHr);
    if (!editable(row)) throw locked(status(row));
    return row;
  }

  // Best effort once the rows are gone: a leftover file is only logged.
  async function removeStoredFile(target) {
    if (!storage) return;
    try {
      await storage.remove(target);
    } catch (removeError) {
      logger.warn(
        { err: removeError, attachmentId: target.attachmentId },
        'Failed to remove business visa document file after record deletion',
      );
    }
  }

  async function assertDepartment(connection, dept) {
    if (!dept) return;

    const names = await departments(connection);

    if (!names.some((name) => String(name).toUpperCase() === String(dept).toUpperCase())) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', [
        { field: 'dept', message: 'Choose a department from the list' },
      ]);
    }
  }

  return {
    async options() {
      return { divisions: DIVISIONS, departments: [...(await departments(null))] };
    },

    async list(actor, query) {
      const isHr = Boolean(actor && (await hrCheck(actor)));
      const filters = isHr ? query : { ...query, createdByCandidates: actorIdentifiers(actor) };
      return read(async (connection) => {
        const { total, items } = await repository.list(connection, filters);
        return { items: items.map(toRequest), page: query.page, pageSize: query.pageSize, total };
      });
    },

    async get(actor, id) {
      const isHr = Boolean(actor && (await hrCheck(actor)));
      return read(async (connection) => {
        const row = await repository.header(connection, id);
        if (!row) throw missing();
        assertRecordAccess(actor, [row.CREATED_BY], isHr);
        const documents = await repository.documents(connection, id);
        return { ...toRequest(row), editable: editable(row), documents: documents.map(toDocument) };
      });
    },

    async create(actor, body) {
      return write(async (connection) => {
        await assertDepartment(connection, body.dept);

        const requestedBy = await repository.requester(connection, actor.employeeNumber);

        if (!requestedBy) {
          throw new AppError(400, 'REQUESTER_NOT_FOUND', 'Requester employee record not found', [
            { field: 'requestedBy', message: 'Your employee record could not be resolved' },
          ]);
        }

        const id = await repository.insertHeader(connection, body, {
          uuid: randomUUID(),
          requestedBy,
          createdBy: actor.employeeNumber ?? actor.userId,
        });
        return { id };
      });
    },

    async update(actor, id, body) {
      const isHr = Boolean(actor && (await hrCheck(actor)));
      return write(async (connection) => {
        await editableHeader(connection, id, actor, isHr);
        await assertDepartment(connection, body.dept);
        await repository.updateHeader(connection, id, body, {
          updatedBy: actor.employeeNumber ?? actor.userId,
        });
        return { id: String(id) };
      });
    },

    // Only an editable (Draft/Rejected) request can be deleted, under the same row lock as edits.
    // Stored files are removed only after the delete has committed: removing them inside the
    // transaction lost them for good whenever the commit then failed and the rows came back.
    async remove(actor, id) {
      const isHr = Boolean(actor && (await hrCheck(actor)));
      const documents = await write(async (connection) => {
        await editableHeader(connection, id, actor, isHr);
        const rows = await repository.documents(connection, id);
        await repository.deleteDocuments(connection, id);
        await repository.deleteHeader(connection, id);
        return rows;
      });
      await Promise.all(
        documents.map((document) =>
          removeStoredFile({
            attachmentId: String(document.LINE_ID),
            fileName: document.DOC_FILE_NAME ?? '',
          }),
        ),
      );
      return { id: String(id) };
    },

    // One document per call (legacy title + attach rows); unnamed ones get "Document - n".
    async addDocument(actor, id, file, name) {
      const check = await validateUploadFile(file);
      if (!check.ok) {
        throw invalidFile(
          check.reason === 'EMPTY' ? 'Choose a file to attach' : 'This file type is not allowed',
        );
      }
      const isHr = Boolean(actor && (await hrCheck(actor)));
      const fileName = safeName(file.originalname);
      let saved = null;
      try {
        return await write(async (connection) => {
          await editableHeader(connection, id, actor, isHr);
          const count = (await repository.documents(connection, id)).length;
          const docName = name || `Document - ${count + 1}`;
          const lineId = await repository.insertDocument(connection, {
            id,
            uuid: randomUUID(),
            name: docName,
            fileName,
          });
          saved = { attachmentId: lineId, fileName };
          await storage.save({ ...saved, buffer: file.buffer });
          return { lineId, name: docName, fileName };
        });
      } catch (error) {
        if (saved) {
          try {
            await storage.remove(saved);
          } catch (removeError) {
            logger.warn(
              { err: removeError, attachmentId: saved.attachmentId },
              'Failed to roll back uploaded business visa document file',
            );
          }
        }
        throw error;
      }
    },

    async downloadDocument(actor, id, lineId) {
      const isHr = Boolean(actor && (await hrCheck(actor)));
      return read(async (connection) => {
        const header = await repository.header(connection, id);
        if (!header) throw missing();
        assertRecordAccess(actor, [header.CREATED_BY], isHr);
        const row = await repository.document(connection, id, lineId);
        if (!row) throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Document not found');
        const buffer = await storage.read({
          attachmentId: String(row.LINE_ID),
          fileName: row.DOC_FILE_NAME ?? '',
        });
        return {
          lineId: String(lineId),
          fileName: row.DOC_FILE_NAME ?? '',
          buffer,
        };
      });
    },

    async removeDocument(actor, id, lineId) {
      const isHr = Boolean(actor && (await hrCheck(actor)));
      const row = await write(async (connection) => {
        await editableHeader(connection, id, actor, isHr);
        const document = await repository.document(connection, id, lineId);
        if (!document || !(await repository.deleteDocument(connection, id, lineId))) {
          throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Document not found');
        }
        return document;
      });
      // After commit, for the same reason as remove().
      await removeStoredFile({
        attachmentId: String(row.LINE_ID),
        fileName: row.DOC_FILE_NAME ?? '',
      });
      return { lineId: String(lineId) };
    },
  };
}
