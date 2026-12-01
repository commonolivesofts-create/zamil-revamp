import Joi from 'joi';
import { sendSuccess } from '../../../shared/responses/apiResponse.js';

/*
 * Record workflow routes, used by the shared form shell of every form page. Signing in is
 * enough to call them: access is the form's own RBAC resource, checked by the service (VIEW to
 * see the approval state, UPDATE to submit).
 */
export const recordWorkflowQuerySchema = Joi.object({
  path: Joi.string()
    .trim()
    .max(400)
    .pattern(/^\/[^?#\s]*$/)
    .required(),
});
const keyValue = Joi.alternatives().try(Joi.string().trim().max(200), Joi.number());
export const recordWorkflowSubmitSchema = Joi.object({
  formCode: Joi.string()
    .pattern(/^[A-Z][A-Z0-9_]*$/)
    .max(100)
    .required(),
  recordKey: Joi.object()
    .pattern(/^[A-Z][A-Z0-9_$#]*$/, keyValue)
    .min(1)
    .max(10)
    .required(),
});

export function registerRecordWorkflowRoutes(router, { signedIn, signedInWrite, service }) {
  router.get(
    '/record-workflow',
    ...signedIn({ query: recordWorkflowQuerySchema }),
    async (req, res) => {
      sendSuccess(res, await service.forPath(req.auth, req.query.path));
    },
  );
  router.post(
    '/record-workflow/submit',
    ...signedInWrite({ body: recordWorkflowSubmitSchema }),
    async (req, res) => {
      sendSuccess(res, await service.submit(req.auth, req.body));
    },
  );
}
