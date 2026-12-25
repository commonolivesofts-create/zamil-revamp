// Implements: API §10 setup endpoints (SETUP:VIEW to read, SETUP:MANAGE to change) and the
// FR-SET-02 report (PREREQUISITES:VIEW, for the business units it covers).
import {
  AUDIT_RULE_CODES,
  BUSINESS_UNITS,
  businessUnitsMatch,
  normalizeBusinessUnit,
  PERMISSIONS,
  RETIRED_OPTIONS,
} from '../shared/index.js';
import {
  auditRuleUpdateSchema,
  expenseTypeCreateSchema,
  expenseTypeUpdateSchema,
  prerequisitesQuerySchema,
  systemOptionUpdateSchema,
} from '../validation/schemas.js';
import { Router } from 'express';
import Joi from 'joi';
import { sendSuccess } from '../../../shared/responses/apiResponse.js';
import { oneOf, schema, urlId } from '../validation/request.js';
import { authOf, businessUnitsFor, requirePermission } from '../auth/rbac.js';
import { checkPrerequisites } from '../domain/prerequisites.js';
import { auditRuleDto, expenseTypeDto, systemOptionDto } from './dto.js';

const idParam = schema(Joi.object({ id: urlId() }));
const optionParams = schema(
  Joi.object({
    key: Joi.string().max(60).required(),
    bu: oneOf(['*', ...BUSINESS_UNITS]).required(),
  }),
);
const auditCodeParam = schema(Joi.object({ code: oneOf(AUDIT_RULE_CODES).required() }));

export function setupRoutes({ data, setup, managers = null }) {
  const router = Router();
  const admin = requirePermission(PERMISSIONS.SETUP_MANAGE);
  const viewer = requirePermission(PERMISSIONS.SETUP_VIEW, PERMISSIONS.SETUP_MANAGE);

  // ─── FR-SET-02 prerequisites ──────────────────────────────────────────────
  router.get(
    '/setup/prerequisites',
    requirePermission(PERMISSIONS.PREREQUISITES_VIEW),
    async (req, res) => {
      const auth = authOf(req);
      const query = prerequisitesQuerySchema.parse(req.query);
      const visible = businessUnitsFor(auth, PERMISSIONS.PREREQUISITES_VIEW);
      const units = query.bu ? visible.filter((bu) => bu === query.bu) : visible;

      const [everyone] = await Promise.all([
        data.read((r) => r.employees.list()),
        managers?.load(),
      ]);
      const employees = everyone.filter(
        (e) => e.active === 'Y' && units.some((unit) => businessUnitsMatch(unit, e.businessUnit)),
      );
      const lines = await managers?.check(employees);
      const items = employees
        .map((e) => ({
          personId: e.personId,
          personNumber: e.personNumber,
          fullName: e.fullName,
          businessUnit: normalizeBusinessUnit(e.businessUnit),
          jobName: e.jobName,
          ...checkPrerequisites(e, lines?.get(e.personNumber)),
        }))
        .filter((item) => !query.failingOnly || !item.ok)
        .sort((a, b) => a.personNumber.localeCompare(b.personNumber));
      const body = { items };
      sendSuccess(res, body);
    },
  );

  // ─── Expense types (FR-POL-01) ────────────────────────────────────────────
  router.get('/setup/expense-types', viewer, async (_req, res) => {
    const rows = await data.read((r) => r.expenseTypes.list());
    sendSuccess(res, { items: rows.map(expenseTypeDto) });
  });

  router.post('/setup/expense-types', admin, async (req, res) => {
    const input = expenseTypeCreateSchema.parse(req.body);
    const row = await setup.createExpenseType(input, authOf(req).personId);
    sendSuccess(res, expenseTypeDto(row), 201);
  });

  router.patch('/setup/expense-types/:id', admin, async (req, res) => {
    const { id } = idParam.parse(req.params);
    const input = expenseTypeUpdateSchema.parse(req.body);
    sendSuccess(
      res,
      expenseTypeDto(await setup.updateExpenseType(id, input, authOf(req).personId)),
    );
  });

  // ─── System options (FR-SET-01) ───────────────────────────────────────────
  router.get('/setup/options', viewer, async (_req, res) => {
    const stored = await data.read((r) => r.systemOptions.list());
    const rows = stored.filter((row) => !RETIRED_OPTIONS.includes(row.optionKey));
    rows.sort(
      (a, b) =>
        a.optionKey.localeCompare(b.optionKey) || a.businessUnit.localeCompare(b.businessUnit),
    );
    sendSuccess(res, { items: rows.map(systemOptionDto) });
  });

  router.patch('/setup/options/:key/:bu', admin, async (req, res) => {
    const { key, bu } = optionParams.parse(req.params);
    const { optionValue, version } = systemOptionUpdateSchema.parse(req.body);
    const row = await setup.updateOption(
      { optionKey: key, businessUnit: bu },
      optionValue,
      version,
      authOf(req).personId,
    );
    sendSuccess(res, systemOptionDto(row));
  });

  // ─── Audit rules (FR-AUD-01) ──────────────────────────────────────────────
  router.get('/setup/audit-rules', viewer, async (_req, res) => {
    const rows = await data.read((r) => r.auditRules.list());
    rows.sort(
      (a, b) => AUDIT_RULE_CODES.indexOf(a.ruleCode) - AUDIT_RULE_CODES.indexOf(b.ruleCode),
    );
    sendSuccess(res, { items: rows.map(auditRuleDto) });
  });

  router.patch('/setup/audit-rules/:code', admin, async (req, res) => {
    const { code } = auditCodeParam.parse(req.params);
    const input = auditRuleUpdateSchema.parse(req.body);
    sendSuccess(res, auditRuleDto(await setup.updateAuditRule(code, input, authOf(req).personId)));
  });

  return router;
}
