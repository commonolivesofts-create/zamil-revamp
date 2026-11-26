import Joi from 'joi';
import { sendPaginated, sendSuccess } from '../../../shared/responses/apiResponse.js';
import {
  id,
  NO_CONTROL_CHARACTERS,
  optionalMultiline,
  page,
  pageSize,
  rowVersion,
} from '../wf2.validation.js';
import { DECISIONS, TRANSFERS } from './decisionModel.js';

/*
 * Approvals portal routes (E2). WORKLIST:VIEW opens the portal; every item is then checked
 * against the signed-in user (own lists, participants' requests, the task holder's decisions).
 */
export const worklistQuerySchema = Joi.object({
  tab: Joi.string().valid('APPROVALS', 'REQUESTS', 'FYI', 'HISTORY').default('APPROVALS'),
  page,
  pageSize,
});
export const instanceIdParams = Joi.object({ instanceId: id.required() });
export const taskIdParams = Joi.object({ taskId: id.required() });
export const decisionBodySchema = Joi.object({
  action: Joi.string()
    .valid(...DECISIONS)
    .required(),
  comment: optionalMultiline(4000),
  rowVersion,
});

export function registerApprovalRoutes(router, { read, write, P, service }) {
  const VIEW = [P.WORKLIST, 'VIEW'];
  router.get('/worklist', ...read(VIEW, { query: worklistQuerySchema }), async (req, res) => {
    const { total, items } = await service.worklist(req.auth, req.query);
    sendPaginated(res, items, { page: req.query.page, limit: req.query.pageSize, total });
  });
  router.get(
    '/requests/:instanceId',
    ...read(VIEW, { params: instanceIdParams }),
    async (req, res) => {
      sendSuccess(res, await service.getRequest(req.auth, req.params.instanceId));
    },
  );
  router.post(
    '/tasks/:taskId/decision',
    ...write(VIEW, { params: taskIdParams, body: decisionBodySchema }),
    async (req, res) => {
      sendSuccess(res, await service.decide(req.auth, req.params.taskId, req.body));
    },
  );
}

export const transferBodySchema = Joi.object({
  kind: Joi.string()
    .valid(...TRANSFERS)
    .required(),
  toUserId: id.required(),
  comment: optionalMultiline(4000),
  rowVersion,
});
export const peopleQuerySchema = Joi.object({
  search: Joi.string().trim().min(2).max(100).pattern(NO_CONTROL_CHARACTERS).required(),
});

/** Forward / Reassign (E3) and the people search used to pick the new holder. */
export function registerTransferRoutes(router, { read, write, P, service }) {
  const VIEW = [P.WORKLIST, 'VIEW'];
  router.get('/worklist/people', ...read(VIEW, { query: peopleQuerySchema }), async (req, res) => {
    sendSuccess(res, await service.searchPeople(req.auth, req.query.search));
  });
  router.post(
    '/tasks/:taskId/transfer',
    ...write(VIEW, { params: taskIdParams, body: transferBodySchema }),
    async (req, res) => {
      sendSuccess(res, await service.transfer(req.auth, req.params.taskId, req.body));
    },
  );
}
