import { createSubmissionService } from '../runtime/submission.service.js';
import { formHandlerRegistry } from './formHandlers.js';

/*
 * The Workflow Manager V2 integration contract for form modules
 * (docs/workflow-manager-v2/guides/08-FORM-INTEGRATION.md):
 *
 *   import { formHandlerRegistry, workflowRuntime } from '<path>/workflow-manager-v2/integration/index.js';
 *
 *   formHandlerRegistry.register({ formCode, canView, applyStatus });   // once, at start-up
 *   if (await workflowRuntime.isLive(connection, formCode)) {
 *     await workflowRuntime.submit(connection, { formCode, eventCode, recordKey, actorUserId });
 *   }
 *   await workflowRuntime.timeline(connection, { formCode, recordKey });
 *
 * submit() runs inside the caller's transaction; the caller commits or rolls back.
 */
export { formHandlerRegistry } from './formHandlers.js';
export const workflowRuntime = createSubmissionService({ handlers: formHandlerRegistry });
