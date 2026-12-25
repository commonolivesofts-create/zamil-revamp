// Implements: API §5 reports (Own; detail also for its approvers, and Finance and auditors of the
// business unit). Approving, rejecting, returning and withdrawing are Workflow Manager V2's.
import {
  reportCreateSchema,
  reportListQuerySchema,
  reportUpdateSchema,
  reportVersionSchema,
} from '../validation/schemas.js';
import { Router } from 'express';
import Joi from 'joi';
import { sendSuccess } from '../../../shared/responses/apiResponse.js';
import { schema, urlId } from '../validation/request.js';
import { authOf, requireAuth } from '../auth/rbac.js';
import { reportAccountingPreview } from './accounting.js';

const idParam = schema(Joi.object({ id: urlId() }));

export function reportRoutes({ data, reports }) {
  const router = Router();

  router.get('/reports', requireAuth, async (req, res) => {
    const { status } = reportListQuerySchema.parse(req.query);
    sendSuccess(res, { items: await reports.listOwn(authOf(req), status) });
  });

  router.post('/reports', requireAuth, async (req, res) => {
    const auth = authOf(req);
    const row = await reports.create(auth.personId, reportCreateSchema.parse(req.body));
    sendSuccess(res, await reports.detail(auth, row.reportId), 201);
  });

  router.get('/reports/:id', requireAuth, async (req, res) => {
    const { id } = idParam.parse(req.params);
    sendSuccess(res, await reports.detail(authOf(req), id));
  });

  // FR-ACC-01: same access as the report.
  router.get('/reports/:id/accounting-preview', requireAuth, async (req, res) => {
    const { id } = idParam.parse(req.params);
    const auth = authOf(req);
    sendSuccess(
      res,
      await data.read(async (r) =>
        reportAccountingPreview(r, await reports.getVisible(r, auth, id)),
      ),
    );
  });

  router.patch('/reports/:id', requireAuth, async (req, res) => {
    const auth = authOf(req);
    const { id } = idParam.parse(req.params);
    await reports.update(auth.personId, id, reportUpdateSchema.parse(req.body));
    sendSuccess(res, await reports.detail(auth, id));
  });

  router.delete('/reports/:id', requireAuth, async (req, res) => {
    const { id } = idParam.parse(req.params);
    await reports.delete(authOf(req).personId, id);
    res.status(204).end();
  });

  router.post('/reports/:id/submit', requireAuth, async (req, res) => {
    const auth = authOf(req);
    const { id } = idParam.parse(req.params);
    const { version } = reportVersionSchema.parse(req.body);
    await reports.submit(auth, id, version);
    sendSuccess(res, await reports.detail(auth, id));
  });

  router.post('/reports/:id/correct', requireAuth, async (req, res) => {
    const auth = authOf(req);
    const { id } = idParam.parse(req.params);
    const { version } = reportVersionSchema.parse(req.body);
    await reports.correct(auth.personId, id, version);
    sendSuccess(res, await reports.detail(auth, id));
  });

  return router;
}
