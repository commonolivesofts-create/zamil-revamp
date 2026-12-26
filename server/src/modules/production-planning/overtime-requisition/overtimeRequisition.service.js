import {
  POOLS,
  withConnection as defaultWithConnection,
  withTransaction as defaultWithTransaction,
} from '../../../database/oracle.js';
import { AppError } from '../../../shared/errors/AppError.js';
import * as defaultRepository from './overtimeRequisition.repository.js';
import { draftBody } from './overtimeRequisition.validation.js';

export const LABEL = 'Overtime requisition';

function parseDraft(body) {
  const { error, value } = draftBody.validate(body ?? {}, {
    abortEarly: false,
    convert: true,
    errors: { wrap: { label: false } },
  });
  if (error) {
    const duplicate = error.details.some((detail) => detail.type === 'array.unique');
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      duplicate
        ? 'Each employee can appear only once per overtime date.'
        : 'Review the required overtime fields.',
      { fields: [...new Set(error.details.map((detail) => detail.path.join('.')))] },
    );
  }
  return value;
}

export function createOvertimeRequisitionService({
  repository = defaultRepository,
  withConnection = defaultWithConnection,
  withTransaction = defaultWithTransaction,
} = {}) {
  const mapped = async (connection, auth) => {
    const profile = await repository.requester(connection, auth.userId);
    if (!profile) throw new AppError(403, 'FORBIDDEN', 'Employee mapping unavailable.');
    return profile;
  };

  return {
    /** Runs `read` with the caller's legacy identity; the identity always comes from the session. */
    scoped(auth, read) {
      return withConnection(POOLS.LOW, async (connection) => {
        const profile = await mapped(connection, auth);
        return read(connection, repository.viewerOf(profile), profile);
      });
    },

    /** Creates (id null) or replaces an owned draft. Names and departments come from Oracle. */
    async saveDraft(auth, id, body) {
      const draft = parseDraft(body);
      return withTransaction(POOLS.LOW, async (connection) => {
        const profile = await mapped(connection, auth);
        const viewer = repository.viewerOf(profile);
        const verified = await repository.verifiedLines(connection, draft.lines);
        if (verified.error) {
          throw new AppError(422, 'VALIDATION_ERROR', verified.error, { field: verified.field });
        }
        let headerId;
        if (id) {
          const existing = await repository.lockDraft(connection, viewer, id);
          if (!existing) throw new AppError(404, 'NOT_FOUND', `${LABEL} not found.`);
          if (existing.status !== null && String(existing.status).trim() !== '') {
            throw new AppError(409, 'CONFLICT', 'Only an unsubmitted draft can be edited.');
          }
          headerId = existing.id;
          await repository.updateHeader(connection, {
            id: headerId,
            division: draft.division,
            profile,
          });
        } else {
          headerId = await repository.insertHeader(connection, {
            profile,
            division: draft.division,
          });
        }
        await repository.insertLines(connection, {
          headerId,
          division: draft.division,
          profile,
          lines: verified.lines,
        });
        return repository.detail(connection, viewer, headerId);
      });
    },
  };
}
