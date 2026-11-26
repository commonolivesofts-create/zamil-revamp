import Joi from 'joi';
import { sendPaginated, sendSuccess } from '../../../shared/responses/apiResponse.js';
import { id, optionalMultiline, page, pageSize, rowVersion } from '../wf2.validation.js';
import { DECISIONS } from './decisionModel.js';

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
