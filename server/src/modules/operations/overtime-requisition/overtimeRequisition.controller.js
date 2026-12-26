import { AppError } from '../../../shared/errors/AppError.js';
import { sendPaginated, sendSuccess } from '../../../shared/responses/apiResponse.js';
import * as defaultRepository from './overtimeRequisition.repository.js';
import { LABEL } from './overtimeRequisition.service.js';

/**
 * @param {object} service Overtime requisition service.
 * @param {(connection: object, input: { userId: unknown, headerId: string }) => Promise<boolean>} isParticipant
 *   True when the caller takes part in the record's Workflow Manager V2 approval.
 */
export function createOvertimeRequisitionController(
  service,
  isParticipant,
  repository = defaultRepository,
) {
  return {
    list: async (req, res) => {
      const result = await service.scoped(req.auth, (connection, viewer) =>
        repository.report(connection, viewer, req.query),
      );
      return sendPaginated(res, result.items, result);
    },
    employees: async (req, res) =>
      sendSuccess(
        res,
        await service.scoped(req.auth, (connection) => repository.employees(connection, req.query)),
      ),
    detail: async (req, res) => {
      const { headerId } = req.params;
      const record = await service.scoped(
        req.auth,
        async (connection, viewer) =>
          (await repository.detail(connection, viewer, headerId)) ??
          ((await isParticipant(connection, { userId: req.auth.userId, headerId }))
            ? repository.detail(connection, viewer, headerId, { scoped: false })
            : null),
      );
      if (!record) throw new AppError(404, 'NOT_FOUND', `${LABEL} not found.`);
      return sendSuccess(res, record);
    },
    create: async (req, res) =>
      sendSuccess(res, await service.saveDraft(req.auth, null, req.body), 201),
    update: async (req, res) =>
      sendSuccess(res, await service.saveDraft(req.auth, req.params.headerId, req.body)),
  };
}
