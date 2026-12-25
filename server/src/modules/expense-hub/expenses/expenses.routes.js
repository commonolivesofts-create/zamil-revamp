// Implements: API §4 expenses (Own in M4; Step / Fin read access arrives with reports in M5).
import {
  expenseInputSchema,
  expenseUpdateSchema,
  expenseValidateSchema,
} from '../validation/schemas.js';
import { Router } from 'express';
import Joi from 'joi';
import { sendSuccess } from '../../../shared/responses/apiResponse.js';
import { queryBool, schema, urlId } from '../validation/request.js';
import { authOf, requireAuth } from '../auth/rbac.js';
import { evaluationDto, toExpenseDto } from './dto.js';

const idParam = schema(Joi.object({ id: urlId() }));
const listQuery = schema(Joi.object({ unreported: queryBool() }));

const toDto = (r, row) => toExpenseDto(r, row);

export function expenseRoutes({ data, expenses }) {
  const router = Router();

  router.get('/expenses', requireAuth, async (req, res) => {
    const { personId } = authOf(req);
    // ?unreported=true is the only list until reports exist (M5 adds lines on reports).
    listQuery.parse(req.query);
    const items = await data.read(async (r) => {
      const rows = await r.expenses.listUnreported(personId);
      return Promise.all(rows.map((row) => toDto(r, row)));
    });
    sendSuccess(res, { items });
  });

  // Dry run for the live checklist (FR-POL-02). Declared before /:id.
  router.post('/expenses/validate', requireAuth, async (req, res) => {
    const { expenseId, ...input } = expenseValidateSchema.parse(req.body);
    const evaluated = await expenses.validate(authOf(req).personId, input, expenseId ?? null);
    sendSuccess(res, evaluationDto(evaluated));
  });

  router.post('/expenses', requireAuth, async (req, res) => {
    const input = expenseInputSchema.parse(req.body);
    const row = await expenses.create(authOf(req).personId, input);
    sendSuccess(res, await data.read((r) => toDto(r, row)), 201);
  });

  router.get('/expenses/:id', requireAuth, async (req, res) => {
    const { id } = idParam.parse(req.params);
    const row = await expenses.get(authOf(req).personId, id);
    sendSuccess(res, await data.read((r) => toDto(r, row)));
  });

  router.patch('/expenses/:id', requireAuth, async (req, res) => {
    const { id } = idParam.parse(req.params);
    const input = expenseUpdateSchema.parse(req.body);
    const row = await expenses.update(authOf(req).personId, id, input);
    sendSuccess(res, await data.read((r) => toDto(r, row)));
  });

  router.delete('/expenses/:id', requireAuth, async (req, res) => {
    const { id } = idParam.parse(req.params);
    await expenses.delete(authOf(req).personId, id);
    res.status(204).end();
  });

  return router;
}
