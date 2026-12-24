// Trainer workspace & exams, learner assessments, skills library, setup, Fusion integration and
// the audit trail (ported from the hub's routes.ts). Function permissions are checked in the
// domain exactly as the hub did; the setup / integration gates the hub kept in routes are here.
import { createRateLimiter } from '../../../middleware/rateLimit.js';
import { sendSuccess } from '../../../shared/responses/apiResponse.js';
import { ELIGIBILITY_RULES, SETTINGS } from '../trainingHub.constants.js';
import { notFound } from '../trainingHub.errors.js';
import { idParams } from '../trainingHub.validation.js';
import { PERMISSIONS, requireCan, settings } from '../domain/context.js';
import { loadRules, saveRule } from '../domain/eligibility.js';
import * as admin from '../domain/admin.js';
import * as training from '../domain/training.js';
import { integrationFor } from '../integrations/fusion/index.js';
import { syncEmployees, syncRuns } from '../integrations/fusion/sync.js';
import {
  assessmentParams,
  attendanceBodySchema,
  auditQuerySchema,
  categoryBodySchema,
  employeePositionBodySchema,
  employeesQuerySchema,
  examBodySchema,
  examSubmitBodySchema,
  forceBodySchema,
  practicalBodySchema,
  publishBodySchema,
  questionBodySchema,
  questionParams,
  ruleBodySchema,
  ruleParams,
  settingsBodySchema,
  skillBodySchema,
} from '../validation/training.validation.js';

const ok = sendSuccess;

/**
 * @param {{ router, read, write, handle, store, integration?, syncRateLimit? }} slice
 *   `integration` ({ fusion, source }) defaults to the one trainingHub.module.js configured.
 */
export function registerTrainingRoutes({ router, read, write, handle, store, ...rest }) {
  const integration = () => rest.integration ?? integrationFor(store);
  // A sync reads the whole HCM extract: a few per minute per client is plenty.
  const syncLimit = createRateLimiter(rest.syncRateLimit ?? { max: 5, windowMs: 60_000 });
  const th = (req) => req.trainingHub;
  const sessionId = (req) => req.params.id;

  /* ------------------------------ trainer ------------------------------ */
  router.get(
    '/trainer/sessions',
    ...read(),
    handle(async (req, res) => ok(res, await training.trainerSessions(th(req)))),
  );
  router.get(
    '/trainer/sessions/:id/roster',
    ...read({ params: idParams }),
    handle(async (req, res) => ok(res, await training.roster(th(req), sessionId(req)))),
  );
  router.put(
    '/trainer/sessions/:id/attendance',
    ...write({ params: idParams, body: attendanceBodySchema }),
    handle(async (req, res) => {
      await training.saveAttendance(th(req), sessionId(req), req.body.marks);
      ok(res, await training.roster(th(req), sessionId(req)));
    }),
  );
  router.post(
    '/trainer/sessions/:id/lock',
    ...write({ params: idParams }),
    handle(async (req, res) => ok(res, await training.lockAttendance(th(req), sessionId(req)))),
  );
  router.get(
    '/trainer/sessions/:id/exam',
    ...read({ params: idParams }),
    handle(async (req, res) => ok(res, await training.getExam(th(req), sessionId(req)))),
  );
  router.post(
    '/trainer/sessions/:id/exam',
    ...write({ params: idParams }),
    handle(async (req, res) => ok(res, await training.createExam(th(req), sessionId(req)), 201)),
  );
  router.put(
    '/trainer/sessions/:id/exam',
    ...write({ params: idParams, body: examBodySchema }),
    handle(async (req, res) =>
      ok(res, await training.updateExam(th(req), sessionId(req), req.body)),
    ),
  );
  router.post(
    '/trainer/sessions/:id/exam/questions',
    ...write({ params: idParams, body: questionBodySchema }),
    handle(async (req, res) =>
      ok(res, await training.saveQuestion(th(req), sessionId(req), req.body), 201),
    ),
  );
  router.put(
    '/trainer/sessions/:id/exam/questions/:qid',
    ...write({ params: questionParams, body: questionBodySchema }),
    handle(async (req, res) =>
      ok(res, await training.saveQuestion(th(req), sessionId(req), req.body, req.params.qid)),
    ),
  );
  router.delete(
    '/trainer/sessions/:id/exam/questions/:qid',
    ...write({ params: questionParams }),
    handle(async (req, res) =>
      ok(res, await training.deleteQuestion(th(req), sessionId(req), req.params.qid)),
    ),
  );
  router.post(
    '/trainer/sessions/:id/exam/publish',
    ...write({ params: idParams, body: publishBodySchema }),
    handle(async (req, res) =>
      ok(res, await training.publishExam(th(req), sessionId(req), req.body.publish)),
    ),
  );
  router.put(
    '/trainer/sessions/:id/practical',
    ...write({ params: idParams, body: practicalBodySchema }),
    handle(async (req, res) => {
      await training.savePractical(th(req), sessionId(req), req.body.marks);
      ok(res, await training.roster(th(req), sessionId(req)));
    }),
  );
  router.post(
    '/trainer/sessions/:id/release',
    ...write({ params: idParams, body: forceBodySchema }),
    handle(async (req, res) =>
      ok(res, await training.releaseResults(th(req), sessionId(req), req.body.force)),
    ),
  );

  /* ------------------------------ learner ------------------------------ */
  router.get(
    '/assessments',
    ...read(),
    handle(async (req, res) => ok(res, await training.myAssessments(th(req)))),
  );
  router.post(
    '/assessments/:sessionId/submit',
    ...write({ params: assessmentParams, body: examSubmitBodySchema }),
    handle(async (req, res) =>
      ok(res, await training.submitExam(th(req), req.params.sessionId, req.body.answers)),
    ),
  );

  /* ------------------------------ skills library ------------------------------ */
  const library = (req, res, status) =>
    admin.library(th(req)).then((data) => ok(res, data, status));
  router.get(
    '/library',
    ...read(),
    handle((req, res) => library(req, res)),
  );
  router.post(
    '/library/categories',
    ...write({ body: categoryBodySchema }),
    handle(async (req, res) => {
      await admin.saveCategory(th(req), req.body);
      await library(req, res, 201);
    }),
  );
  router.put(
    '/library/categories/:id',
    ...write({ params: idParams, body: categoryBodySchema }),
    handle(async (req, res) => {
      await admin.saveCategory(th(req), req.body, req.params.id);
      await library(req, res);
    }),
  );
  router.delete(
    '/library/categories/:id',
    ...write({ params: idParams }),
    handle(async (req, res) => {
      await admin.deleteCategory(th(req), req.params.id);
      await library(req, res);
    }),
  );
  router.post(
    '/library/skills',
    ...write({ body: skillBodySchema }),
    handle(async (req, res) => {
      await admin.saveSkill(th(req), req.body);
      await library(req, res, 201);
    }),
  );
  router.put(
    '/library/skills/:id',
    ...write({ params: idParams, body: skillBodySchema }),
    handle(async (req, res) => {
      await admin.saveSkill(th(req), req.body, req.params.id);
      await library(req, res);
    }),
  );
  router.delete(
    '/library/skills/:id',
    ...write({ params: idParams }),
    handle(async (req, res) => {
      await admin.deleteSkill(th(req), req.params.id);
      await library(req, res);
    }),
  );

  /* ------------------------------ setup ------------------------------ */
  const setupView = (req) => requireCan(th(req), PERMISSIONS.SETUP_VIEW, PERMISSIONS.SETUP_MANAGE);
  const settingsPayload = async (req) => ({
    definitions: SETTINGS,
    values: await settings(th(req)),
  });

  router.get(
    '/setup/rules',
    ...read(),
    handle(async (req, res) => {
      setupView(req);
      ok(res, await loadRules(th(req)));
    }),
  );
  router.put(
    '/setup/rules/:code',
    ...write({ params: ruleParams, body: ruleBodySchema }),
    handle(async (req, res) => {
      requireCan(th(req), PERMISSIONS.SETUP_MANAGE);
      if (!Object.hasOwn(ELIGIBILITY_RULES, req.params.code)) throw notFound('Rule');
      await saveRule(th(req), req.params.code, req.body);
      ok(res, await loadRules(th(req)));
    }),
  );
  router.get(
    '/setup/settings',
    ...read(),
    handle(async (req, res) => {
      setupView(req);
      ok(res, await settingsPayload(req));
    }),
  );
  router.put(
    '/setup/settings',
    ...write({ body: settingsBodySchema }),
    handle(async (req, res) => {
      await admin.saveSettings(th(req), req.body.values);
      ok(res, await settingsPayload(req));
    }),
  );
  router.get(
    '/setup/employees',
    ...read({ query: employeesQuerySchema }),
    handle(async (req, res) =>
      ok(res, await admin.listEmployees(th(req), req.query.q, req.query.inactive === '1')),
    ),
  );
  router.put(
    '/setup/employees/:id/position',
    ...write({ params: idParams, body: employeePositionBodySchema }),
    handle(async (req, res) => {
      await admin.setEmployeePosition(th(req), req.params.id, req.body.positionId);
      ok(res, { ok: true });
    }),
  );

  /* ------------------------------ integration & audit ------------------------------ */
  router.get(
    '/integration/status',
    ...read(),
    handle(async (req, res) => {
      const ctx = th(req);
      requireCan(ctx, PERMISSIONS.INTEGRATION_VIEW, PERMISSIONS.INTEGRATION_RUN);
      const { fusion } = integration();
      const [runs, total, active] = await Promise.all([
        syncRuns(ctx),
        ctx.store.count('employees'),
        ctx.store.count('employees', { activeFlag: true }),
      ]);
      ok(res, {
        fusionMode: fusion.mode,
        dataMode: 'oracle',
        fusionUrl: fusion.baseUrl ?? null,
        employeeReport: fusion.employeeReport,
        fallbackReport: fusion.employeeReportFallback,
        syncHour: fusion.syncHour,
        employees: { total, active },
        runs,
      });
    }),
  );
  router.post(
    '/integration/sync',
    ...write({ body: forceBodySchema }),
    syncLimit,
    handle(async (req, res) => {
      requireCan(th(req), PERMISSIONS.INTEGRATION_RUN);
      const { fusion, source } = integration();
      ok(
        res,
        await syncEmployees(th(req), source, { force: req.body.force, maxDrop: fusion.maxDrop }),
      );
    }),
  );
  router.get(
    '/audit',
    ...read({ query: auditQuerySchema }),
    handle(async (req, res) => ok(res, await admin.auditLog(th(req), req.query.q))),
  );
}
