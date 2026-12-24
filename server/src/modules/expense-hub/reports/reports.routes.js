// Implements: API §5 reports (Own; detail also for step assignees and Finance of the BU).
import {
  reasonSchema,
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
import { reportDetail, reportSummary } from './dto.js';

const idParam = schema(Joi.object({ id: urlId() }));

export function reportRoutes({ data, reports }) {
  const router = Router();

  const detail = (auth, reportId) =>
    data.read(async (r) => reportDetail(r, await reports.getVisible(r, auth, reportId), auth));

  router.get('/reports', requireAuth, async (req, res) => {
    const { status } = reportListQuerySchema.parse(req.query);
    const rows = await reports.listOwn(authOf(req).personId, status);
    sendSuccess(res, {
      items: await data.read((r) => Promise.all(rows.map((row) => reportSummary(r, row)))),
    });
  });

  router.post('/reports', requireAuth, async (req, res) => {
    const auth = authOf(req);
    const row = await reports.create(auth.personId, reportCreateSchema.parse(req.body));
    sendSuccess(res, await detail(auth, row.reportId), 201);
  });

  router.get('/reports/:id', requireAuth, async (req, res) => {
    const { id } = idParam.parse(req.params);
    sendSuccess(res, await detail(authOf(req), id));
  });

  // FR-ACC-01: Own, step assignees, Finance (same access as the report).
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
    sendSuccess(res, await detail(auth, id));
  });

  router.delete('/reports/:id', requireAuth, async (req, res) => {
    const { id } = idParam.parse(req.params);
    await reports.delete(authOf(req).personId, id);
    res.status(204).end();
  });

  for (const action of ['submit', 'withdraw', 'correct']) {
    router.post(`/reports/:id/${action}`, requireAuth, async (req, res) => {
      const auth = authOf(req);
      const { id } = idParam.parse(req.params);
      const { version } = reportVersionSchema.parse(req.body);
      await reports[action](auth.personId, id, version);
      sendSuccess(res, await detail(auth, id));
    });
  }

  router.post('/reports/:id/reply-info', requireAuth, async (req, res) => {
    const auth = authOf(req);
    const { id } = idParam.parse(req.params);
    const { comment } = reasonSchema.parse(req.body);
    await reports.replyInfo(auth.personId, id, comment);
    sendSuccess(res, await detail(auth, id));
  });

  return router;
}
