import { randomUUID } from 'node:crypto';

import {
  POOLS,
  withConnection as defaultRead,
  withTransaction as defaultWrite,
} from '../../../../database/oracle.js';

import { cachedLookup } from '../../../../shared/cache/cachedLookup.js';
import { AppError } from '../../../../shared/errors/AppError.js';
import {
  discardUploads,
  promoteUploads,
  stageUploads,
} from '../../../../shared/storage/stagedUploads.js';
import { validateUploadFile } from '../../../../shared/storage/uploadValidation.js';
import * as repo from './sickLeave.repository.js';
import { SICK_LEAVE_TYPE } from './sickLeave.validation.js';

const bad = (msg) =>
  new AppError(400, 'VALIDATION_ERROR', 'Validation failed', [{ field: 'dates', message: msg }]);

const conflict = (status) =>
  new AppError(409, 'STATE_CONFLICT', `Request is ${status} and cannot be modified`);

const missing = () => new AppError(404, 'RESOURCE_NOT_FOUND', 'Sick leave request not found');

const deny = () => new AppError(403, 'FORBIDDEN', 'Access denied');

function requireSupportedDayTypes(capability, body) {
  const dayTypeColumns = capability?.dayTypes !== false;
  const fractionalDays = capability?.fractional !== false;
  const requestsHalfDay = body.fromDayType === 'HALF' || body.toDayType === 'HALF';
  if (requestsHalfDay && (!dayTypeColumns || !fractionalDays)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', [
      {
        field: 'fromDayType',
        message:
          'Half-day requests require fractional LEAVE_DAYS storage and both day-type columns.',
      },
      {
        field: 'toDayType',
        message:
          'Half-day requests require fractional LEAVE_DAYS storage and both day-type columns.',
      },
    ]);
  }
  return dayTypeColumns;
}

// Both endpoints inclusive.
// Each endpoint can independently be FULL or HALF.
export function calculateDays({ fromDate, toDate, fromDayType, toDayType }) {
  const start = Date.parse(`${fromDate}T00:00:00Z`);
  const end = Date.parse(`${toDate}T00:00:00Z`);

  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) {
    throw bad('toDate must not be before fromDate');
  }

  if (!['FULL', 'HALF'].includes(fromDayType) || !['FULL', 'HALF'].includes(toDayType)) {
    throw bad('Invalid day type');
  }

  // One date: count only one portion.
  if (start === end) {
    if (fromDayType !== toDayType) {
      throw bad('Single-date day types must match');
    }

    return fromDayType === 'HALF' ? 0.5 : 1;
  }

  return (
    Math.round((end - start) / 86400000) +
    1 -
    (fromDayType === 'HALF' ? 0.5 : 0) -
    (toDayType === 'HALF' ? 0.5 : 0)
  );
}

const allowed = new Set(['Draft', 'REJECTED']);

const validFiles = async (files) => {
  if (!files?.length) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', [
      {
        field: 'files',
        message: 'At least one attachment is required',
      },
    ]);
  }

  for (const f of files) {
    const check = await validateUploadFile(f);
    if (!check.ok) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', [
        {
          field: 'files',
          message: 'Invalid attachment',
        },
      ]);
    }
  }
};

// Map Oracle row to API response.
const toItem = (r) => ({
  headerId: r.HEADER_ID,
  empId: r.EMP_ID,
  empName: r.EMP_NAME,
  leaveType: r.LEAVE_TYPE,
  fromDate: r.FROM_DATE_ISO,
  toDate: r.TO_DATE_ISO,
  days: r.LEAVE_DAYS,
  status: r.STATUS,
  createdAt: r.CREATED_AT,
  pendingAt: null,
});

// A DATE column arrives as local midnight of the Node process: its local
// calendar parts are the stored date (YYYY-MM-DD, never shifted to UTC).
export const dateOnly = (value) => {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) return value ?? null;
  const pad = (n) => String(n).padStart(2, '0');
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
};

// Attachment row in the same camelCase shape as the create/upload responses.
const toAttachment = (r) => ({
  attachmentId: r.ATTACHMENT_ID,
  fileName: r.FILE_NAME,
  attachedOn: dateOnly(r.ATTACHED_ON),
});

export function createSickLeaveService({
  repository = repo,
  withConnection = defaultRead,
  withTransaction = defaultWrite,
  storage,
  hrCheck = async () => false,
  // Caches the data-dictionary capability read (ALL_TAB_COLUMNS), the same for every user.
  lookupCache = null,
} = {}) {
  const read = (cb) => withConnection(POOLS.LOW, cb);

  const capabilities = (connection) =>
    lookupCache
      ? cachedLookup(lookupCache, 'sick-leave:capabilities', () =>
          repository.capabilities(connection),
        )
      : repository.capabilities(connection);
  const ensureWriteSchema = async (connection) =>
    lookupCache
      ? repository.ensureWriteSchema(connection, await capabilities(connection))
      : repository.ensureWriteSchema(connection);

  const write = (cb) => withTransaction(POOLS.LOW, cb);

  // Resolve authenticated user's employee number.
  async function identity(connection, actor) {
    const self = await repository.resolveSelf(connection, actor.userId);

    if (!self) throw deny();

    return self;
  }

  // Employee or creator can access record.
  // HR privilege is determined by existing RBAC. `hr` is resolved by the caller BEFORE it takes a
  // connection: the RBAC check opens a pool connection of its own, and asking for a second one
  // while holding the first (and the header's row lock) can exhaust the pool.
  async function permitted(connection, actor, header, hr) {
    const self = await identity(connection, actor);

    if (
      !hr &&
      String(header.EMP_ID) !== self &&
      String(header.CREATED_BY) !== String(actor.userId) &&
      String(header.CREATED_BY) !== String(actor.employeeNumber)
    ) {
      throw missing();
    }

    return hr;
  }

  // Recompute all server-owned fields.
  async function prepare(connection, actor, body) {
    const days = calculateDays(body);

    const self = await identity(connection, actor);

    const emp = await repository.findEmployee(connection, body.empNumber, self);

    if (!emp) {
      throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Employee not found');
    }

    return {
      ...body,
      leaveType: SICK_LEAVE_TYPE,
      empName: emp.empName,
      days,
      createdBy: actor.employeeNumber ?? actor.userId,
    };
  }

  // Insert the attachment rows (inside the transaction); the files themselves are staged before
  // it and finalised after it committed (withUploads), never written while it is open.
  async function persistFiles(connection, headerId, files, staged, pending) {
    for (const [index, f] of files.entries()) {
      const fileName = f.originalname.replace(/[^A-Za-z0-9._-]/g, '_');

      const attachmentId = await repository.addAttachment(connection, {
        headerId,
        uuid: randomUUID(),
        fileName,
      });

      pending.push({ staged: staged[index], attachmentId, fileName });
    }
  }

  // Stages the files on disk (a failure saves nothing), runs `work(staged, pending)` (its
  // transaction inserts the rows), then gives the files their final names after commit.
  // Anything failing before that deletes the staged files.
  async function withUploads(files, work) {
    const staged = await stageUploads(
      storage,
      files.map((f) => ({ buffer: f.buffer, path: f.path })),
    );
    const pending = [];
    let result;
    try {
      result = await work(staged, pending);
    } catch (error) {
      await discardUploads(storage, staged);
      throw error;
    }
    await promoteUploads(storage, pending);
    return result;
  }

  return {
    async capabilities() {
      return read(async (connection) => {
        const { dayTypes, fractional } = await capabilities(connection);
        return { halfDays: Boolean(dayTypes && fractional) };
      });
    },

    // CREATE SICK LEAVE
    async create(actor, body, files) {
      await validFiles(files);

      return withUploads(files, (staged, pending) =>
        write(async (connection) => {
          const capability = await ensureWriteSchema(connection);
          const dayTypes = requireSupportedDayTypes(capability, body);

          const data = await prepare(connection, actor, body);

          const headerId = await repository.insert(
            connection,
            {
              ...data,
              uuid: randomUUID(),
            },
            { dayTypes },
          );

          await persistFiles(connection, headerId, files, staged, pending);

          return {
            headerId,
            days: data.days,
            attachments: pending.map(({ attachmentId, fileName }) => ({ attachmentId, fileName })),
          };
        }),
      );
    },

    // GET SICK LEAVE
    async get(actor, id) {
      const hr = await hrCheck(actor);
      return read(async (connection) => {
        const header = await repository.header(connection, id);

        if (!header) throw missing();

        await permitted(connection, actor, header, hr);

        // Half-day columns are optional in older schemas. When absent, legacy
        // full-day records load normally and the form hides unsupported choices.
        const capability = await capabilities(connection);
        const detail = await repository.header(connection, id, false, capability.dayTypes);

        return {
          ...toItem(detail),
          comments: detail.COMMENTS,
          fromDayType: capability.dayTypes ? detail.FROM_DAY_TYPE : 'FULL',
          toDayType: capability.dayTypes ? detail.TO_DAY_TYPE : 'FULL',
          attachments: (await repository.attachments(connection, id)).map(toAttachment),
        };
      });
    },

    // UPDATE SICK LEAVE
    async update(actor, id, body) {
      const hr = await hrCheck(actor);
      return write(async (connection) => {
        const capability = await ensureWriteSchema(connection);
        const dayTypes = requireSupportedDayTypes(capability, body);

        const header = await repository.header(connection, id, true);

        if (!header) throw missing();

        await permitted(connection, actor, header, hr);

        if (!allowed.has(header.STATUS)) {
          throw conflict(header.STATUS);
        }

        const data = await prepare(connection, actor, body);

        const changed = await repository.update(
          connection,
          {
            ...data,
            headerId: id,
          },
          { dayTypes },
        );

        if (!changed) {
          throw conflict(header.STATUS);
        }

        return {
          headerId: Number(id),
          days: data.days,
        };
      });
    },

    // DELETE SICK LEAVE
    async remove(actor, id) {
      const deleted = [];
      const hr = await hrCheck(actor);

      const result = await write(async (connection) => {
        const header = await repository.header(connection, id, true);

        if (!header) throw missing();

        await permitted(connection, actor, header, hr);

        // Delete allowed for HR or creator only.
        if (
          !hr &&
          String(header.CREATED_BY) !== String(actor.userId) &&
          String(header.CREATED_BY) !== String(actor.employeeNumber)
        ) {
          throw deny();
        }

        if (!allowed.has(header.STATUS)) {
          throw conflict(header.STATUS);
        }

        deleted.push(...(await repository.attachments(connection, id)));

        await repository.deleteHeader(connection, id);

        return {
          headerId: Number(id),
          deleted: true,
        };
      });

      // Remove files after committed database transaction.
      await Promise.allSettled(
        deleted.map((file) =>
          storage.remove({
            attachmentId: file.ATTACHMENT_ID,
            fileName: file.FILE_NAME,
          }),
        ),
      );

      return result;
    },

    // LIST SICK LEAVES
    async list(actor, query) {
      if (query.from && query.to && query.to < query.from) {
        throw bad('Invalid listing date range');
      }

      const privileged = await hrCheck(actor);

      return read(async (connection) => {
        const self = await identity(connection, actor);

        const { items, total } = await repository.list(connection, {
          self,
          userId: actor.userId,
          employeeNumber: actor.employeeNumber,
          privileged,
          q: query,
        });

        return {
          items: items.map((item) => ({
            ...toItem(item),
            totalLeaveDays: privileged ? item.TOTAL_LEAVE_DAYS : null,
          })),
          page: query.page,
          pageSize: query.pageSize,
          total,
        };
      });
    },

    // EMPLOYEE LOOKUP
    async employees(actor, query) {
      return read(async (connection) =>
        repository.employees(connection, await identity(connection, actor), query),
      );
    },

    // EMPLOYEE AUTOFILL
    async employee(actor, number) {
      return read(async (connection) => {
        const employee = await repository.findEmployee(
          connection,
          number,
          await identity(connection, actor),
        );

        if (!employee) {
          throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Employee not found');
        }

        return employee;
      });
    },

    // UPLOAD ATTACHMENTS
    async upload(actor, id, files) {
      await validFiles(files);
      const hr = await hrCheck(actor);

      return withUploads(files, (staged, pending) =>
        write(async (connection) => {
          await ensureWriteSchema(connection);

          const header = await repository.header(connection, id, true);

          if (!header) throw missing();

          await permitted(connection, actor, header, hr);

          if (!allowed.has(header.STATUS)) {
            throw conflict(header.STATUS);
          }

          await persistFiles(connection, id, files, staged, pending);

          return {
            attachments: pending.map(({ attachmentId, fileName }) => ({ attachmentId, fileName })),
          };
        }),
      );
    },

    // DELETE AN ATTACHMENT
    async removeAttachment(actor, id, attachmentId) {
      let file;
      const hr = await hrCheck(actor);

      const data = await write(async (connection) => {
        const header = await repository.header(connection, id, true);

        if (!header) throw missing();

        await permitted(connection, actor, header, hr);

        if (!allowed.has(header.STATUS)) {
          throw conflict(header.STATUS);
        }

        file = await repository.attachment(connection, id, attachmentId);

        if (!file) {
          throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Attachment not found');
        }

        await repository.deleteAttachment(connection, id, attachmentId);

        return {
          attachmentId: Number(attachmentId),
          deleted: true,
        };
      });

      await storage.remove({
        attachmentId,
        fileName: file.FILE_NAME,
      });

      return data;
    },

    // DOWNLOAD AN ATTACHMENT (returns the stored file bytes).
    async downloadAttachment(actor, id, attachmentId) {
      return read(async (connection) => {
        const header = await repository.header(connection, id);

        if (!header) throw missing();

        await permitted(connection, actor, header);

        const file = await repository.attachment(connection, id, attachmentId);

        if (!file) {
          throw new AppError(404, 'NOT_FOUND', 'Attachment not found');
        }

        const buffer = await storage.read({
          attachmentId,
          fileName: file.FILE_NAME,
        });

        return {
          attachmentId: Number(attachmentId),
          fileName: file.FILE_NAME,
          buffer,
        };
      });
    },
  };
}
