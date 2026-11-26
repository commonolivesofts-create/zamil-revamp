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
  tab: Joi.string()
    .valid('APPROVALS', 'INFO_REQUESTED', 'WAITING_INFO', 'REQUESTS', 'FYI', 'HISTORY')
    .default('APPROVALS'),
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

export const rfiIdParams = Joi.object({ rfiId: id.required() });
export const askInfoBodySchema = Joi.object({
  // Defaults to the requester.
  toUserId: id.allow(null).default(null),
  question: Joi.string().trim().min(1).max(4000).required(),
  rowVersion,
});
export const answerInfoBodySchema = Joi.object({
  answer: Joi.string().trim().min(1).max(4000).required(),
  rowVersion,
});
export const withdrawInfoBodySchema = Joi.object({ rowVersion, comment: optionalMultiline(4000) });

/** Requests for information and FYI read marks (E4). */
export function registerInformationRoutes(router, { write, P, service }) {
  const VIEW = [P.WORKLIST, 'VIEW'];
  router.post(
    '/tasks/:taskId/rfi',
    ...write(VIEW, { params: taskIdParams, body: askInfoBodySchema }),
    async (req, res) => {
      sendSuccess(res, await service.askInfo(req.auth, req.params.taskId, req.body), 201);
    },
  );
  router.post(
    '/rfis/:rfiId/answer',
    ...write(VIEW, { params: rfiIdParams, body: answerInfoBodySchema }),
    async (req, res) => {
      sendSuccess(res, await service.answerInfo(req.auth, req.params.rfiId, req.body));
    },
  );
  router.post(
    '/rfis/:rfiId/withdraw',
    ...write(VIEW, { params: rfiIdParams, body: withdrawInfoBodySchema }),
    async (req, res) => {
      sendSuccess(res, await service.cancelInfo(req.auth, req.params.rfiId, req.body));
    },
  );
  router.post(
    '/requests/:instanceId/fyi-read',
    ...write(VIEW, { params: instanceIdParams }),
    async (req, res) => {
      sendSuccess(res, await service.markFyiRead(req.auth, req.params.instanceId));
    },
  );
}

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
