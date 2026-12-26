// Skills, team & gaps, the Job Skills Matrix, Fusion job mapping and reports. Function
// permissions (SKILLS, POSITIONS, SETUP, REPORTS, ownership, management line) are checked in
// the domain exactly as the hub did; every write goes through `write()` (CSRF).
import { sendSuccess } from '../../../shared/responses/apiResponse.js';
import * as insight from '../domain/insight.js';
import * as jsm from '../domain/positions.js';
import { personSkills, saveAssessment } from '../domain/profiles.js';
import { idParams } from '../trainingHub.validation.js';
import {
  assessmentBodySchema,
  gapsQuerySchema,
  jobImportBodySchema,
  jobMapBodySchema,
  positionBodySchema,
  positionCopyBodySchema,
  positionDecisionBodySchema,
  positionSkillBodySchema,
  positionSkillParams,
  positionSkillReplaceBodySchema,
  positionSkillUpdateBodySchema,
} from '../validation/skills.validation.js';

/** Runs a JSM change, then answers with the position's fresh detail. */
const thenPosition =
  (change, status = 200) =>
  async (req, res) => {
    const ctx = req.trainingHub;
    await change(ctx, req);
    sendSuccess(res, await jsm.getPosition(ctx, req.params.id), status);
  };

/** @param {{ router, read, write, handle }} slice */
export function registerSkillsRoutes({ router, read, write, handle }) {
  /* ------------------------------ skills ------------------------------ */
  router.get(
    '/skills/me',
    ...read(),
    handle(async (req, res) => {
      sendSuccess(res, await personSkills(req.trainingHub, req.trainingHub.actor));
    }),
  );
  router.get(
    '/skills/person/:id',
    ...read({ params: idParams }),
    handle(async (req, res) => {
      sendSuccess(res, await personSkills(req.trainingHub, req.params.id));
    }),
  );
  router.post(
    '/skills/assess',
    ...write({ body: assessmentBodySchema }),
    handle(async (req, res) => {
      const { personId, levels, note } = req.body;
      sendSuccess(res, await saveAssessment(req.trainingHub, personId, levels, note));
    }),
  );
  router.get(
    '/team',
    ...read(),
    handle(async (req, res) => {
      sendSuccess(res, await insight.team(req.trainingHub));
    }),
  );
  router.get(
    '/gaps',
    ...read({ query: gapsQuerySchema }),
    handle(async (req, res) => {
      sendSuccess(res, await insight.gaps(req.trainingHub, req.query.positionId || undefined));
    }),
  );

  /* ------------------------------ Job Skills Matrix ------------------------------ */
  router.get(
    '/positions',
    ...read(),
    handle(async (req, res) => {
      sendSuccess(res, await jsm.listPositions(req.trainingHub));
    }),
  );
  router.get(
    '/positions/:id',
    ...read({ params: idParams }),
    handle(async (req, res) => {
      sendSuccess(res, await jsm.getPosition(req.trainingHub, req.params.id));
    }),
  );
  router.post(
    '/positions',
    ...write({ body: positionBodySchema }),
    handle(async (req, res) => {
      const p = await jsm.createPosition(req.trainingHub, req.body);
      sendSuccess(res, await jsm.getPosition(req.trainingHub, p.id), 201);
    }),
  );
  router.put(
    '/positions/:id',
    ...write({ params: idParams, body: positionBodySchema }),
    handle(thenPosition((ctx, req) => jsm.updatePosition(ctx, req.params.id, req.body))),
  );
  router.delete(
    '/positions/:id',
    ...write({ params: idParams }),
    handle(async (req, res) => {
      await jsm.deletePosition(req.trainingHub, req.params.id);
      sendSuccess(res, { ok: true });
    }),
  );
  router.post(
    '/positions/:id/skills',
    ...write({ params: idParams, body: positionSkillBodySchema }),
    handle(thenPosition((ctx, req) => jsm.addSkill(ctx, req.params.id, req.body), 201)),
  );
  // Registered before /:id/skills/:skillId so "replace" is never read as a skill id.
  router.post(
    '/positions/:id/skills/replace',
    ...write({ params: idParams, body: positionSkillReplaceBodySchema }),
    handle(thenPosition((ctx, req) => jsm.replaceSkill(ctx, req.params.id, req.body))),
  );
  router.put(
    '/positions/:id/skills/:skillId',
    ...write({ params: positionSkillParams, body: positionSkillUpdateBodySchema }),
    handle(
      thenPosition((ctx, req) =>
        jsm.updateSkill(ctx, req.params.id, { ...req.body, skillId: req.params.skillId }),
      ),
    ),
  );
  router.delete(
    '/positions/:id/skills/:skillId',
    ...write({ params: positionSkillParams }),
    handle(thenPosition((ctx, req) => jsm.removeSkill(ctx, req.params.id, req.params.skillId))),
  );
  router.post(
    '/positions/:id/copy',
    ...write({ params: idParams, body: positionCopyBodySchema }),
    handle(
      thenPosition((ctx, req) =>
        jsm.copyProfile(ctx, req.params.id, req.body.fromPositionId, req.body.mode),
      ),
    ),
  );
  router.post(
    '/positions/:id/submit',
    ...write({ params: idParams }),
    handle(thenPosition((ctx, req) => jsm.submitPosition(ctx, req.params.id))),
  );
  router.post(
    '/positions/:id/decision',
    ...write({ params: idParams, body: positionDecisionBodySchema }),
    handle(
      thenPosition((ctx, req) =>
        jsm.decidePosition(ctx, req.params.id, req.body.action, req.body.comment),
      ),
    ),
  );
  router.get(
    '/matrix',
    ...read(),
    handle(async (req, res) => {
      sendSuccess(res, await insight.matrix(req.trainingHub));
    }),
  );

  /* ------------------------------ Fusion job mapping ------------------------------ */
  router.get(
    '/jobs',
    ...read(),
    handle(async (req, res) => {
      sendSuccess(res, await jsm.jobMapping(req.trainingHub));
    }),
  );
  router.put(
    '/jobs',
    ...write({ body: jobMapBodySchema }),
    handle(async (req, res) => {
      await jsm.mapJob(req.trainingHub, req.body.jobName, req.body.positionId);
      sendSuccess(res, await jsm.jobMapping(req.trainingHub));
    }),
  );
  router.post(
    '/jobs/import',
    ...write({ body: jobImportBodySchema }),
    handle(async (req, res) => {
      sendSuccess(res, await jsm.importJobsAsPositions(req.trainingHub, req.body.jobNames));
    }),
  );

  /* ------------------------------ reports ------------------------------ */
  router.get(
    '/reports',
    ...read(),
    handle(async (req, res) => {
      sendSuccess(res, await insight.reports(req.trainingHub));
    }),
  );
  router.get(
    '/reports/requests.csv',
    ...read(),
    handle(async (req, res) => {
      // Built before any header is set, so a refusal is still answered as the JSON error.
      const csv = await insight.requestsCsv(req.trainingHub);
      res.set('Content-Type', 'text/csv; charset=utf-8');
      res.set('Content-Disposition', 'attachment; filename="training-requests.csv"');
      res.set('X-Content-Type-Options', 'nosniff');
      res.send(`\uFEFF${csv}`);
    }),
  );
}
