// Implements: API §10 setup endpoints (Adm) and the FR-SET-02 report (for the user's BU scope).
// Adm = EXPENSE_HUB.SETUP:VIEW to read, SETUP:MANAGE to change (Security Administration).
import {
  APPROVAL_CHAINS,
  AUDIT_RULE_CODES,
  BUSINESS_UNITS,
  businessUnitsMatch,
  normalizeBusinessUnit,
  PERMISSIONS,
} from '../shared/index.js';
import {
  approvalRuleCreateSchema,
  approvalRuleUpdateSchema,
  auditRuleUpdateSchema,
  buScopeCreateSchema,
  expenseTypeCreateSchema,
  expenseTypeUpdateSchema,
  prerequisitesQuerySchema,
  roleAssignmentCreateSchema,
  systemOptionUpdateSchema,
} from '../validation/schemas.js';
import { Router } from 'express';
import Joi from 'joi';
import { sendSuccess } from '../../../shared/responses/apiResponse.js';
import { oneOf, schema, urlId } from '../validation/request.js';
import { authOf, requirePermission } from '../auth/rbac.js';
import { checkPrerequisites } from '../domain/prerequisites.js';
import { riyadhDate } from '../lib/dates.js';
import {
  approvalRuleDto,
  auditRuleDto,
  buScopeDto,
  expenseTypeDto,
  roleAssignmentDto,
  systemOptionDto,
} from './dto.js';

const idParam = schema(Joi.object({ id: urlId() }));
const optionParams = schema(
  Joi.object({
    key: Joi.string().max(60).required(),
    bu: oneOf(['*', ...BUSINESS_UNITS]).required(),
  }),
);
const auditCodeParam = schema(Joi.object({ code: oneOf(AUDIT_RULE_CODES).required() }));

export function setupRoutes({ data, setup, clock }) {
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
      const visible = auth.businessUnits;
      const units = query.bu ? visible.filter((bu) => bu === query.bu) : visible;

      const items = await data.read(async (r) => {
        const ceoIds = new Set(
          (await r.roleAssignments.listByRole('APPROVER_CEO')).map((a) => a.personId),
        );
        return (await r.employees.list())
          .filter(
            (e) =>
              e.active === 'Y' && units.some((unit) => businessUnitsMatch(unit, e.businessUnit)),
          )
          .map((e) => ({
            personId: e.personId,
            personNumber: e.personNumber,
            fullName: e.fullName,
            businessUnit: normalizeBusinessUnit(e.businessUnit),
            jobName: e.jobName,
            ...checkPrerequisites(e, { needsLineManager: !ceoIds.has(e.personId) }),
          }))
          .filter((item) => !query.failingOnly || !item.ok)
          .sort((a, b) => a.personNumber.localeCompare(b.personNumber));
      });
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
    const rows = await data.read((r) => r.systemOptions.list());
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

  // ─── Approval rules (FR-APR-01) ───────────────────────────────────────────
  router.get('/setup/approval-rules', viewer, async (_req, res) => {
    const rows = await data.read((r) => r.approvalRules.list());
    rows.sort(
      (a, b) =>
        APPROVAL_CHAINS.indexOf(a.chainCode) - APPROVAL_CHAINS.indexOf(b.chainCode) ||
        a.seq - b.seq,
    );
    sendSuccess(res, { items: rows.map(approvalRuleDto) });
  });

  router.post('/setup/approval-rules', admin, async (req, res) => {
    const input = approvalRuleCreateSchema.parse(req.body);
    sendSuccess(
      res,
      approvalRuleDto(await setup.createApprovalRule(input, authOf(req).personId)),
      201,
    );
  });

  router.patch('/setup/approval-rules/:id', admin, async (req, res) => {
    const { id } = idParam.parse(req.params);
    const input = approvalRuleUpdateSchema.parse(req.body);
    sendSuccess(
      res,
      approvalRuleDto(await setup.updateApprovalRule(id, input, authOf(req).personId)),
    );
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

  // ─── Role assignments (FR-SET-04) ─────────────────────────────────────────
  router.get('/setup/role-assignments', viewer, async (_req, res) => {
    const today = riyadhDate(clock());
    const items = await data.read(async (r) => {
      const rows = await r.roleAssignments.list();
      const out = [];
      for (const row of rows)
        out.push(roleAssignmentDto(row, await r.employees.get(row.personId), today));
      return out.sort(
        (a, b) => a.roleCode.localeCompare(b.roleCode) || a.fullName.localeCompare(b.fullName),
      );
    });
    sendSuccess(res, { items });
  });

  router.post('/setup/role-assignments', admin, async (req, res) => {
    const input = roleAssignmentCreateSchema.parse(req.body);
    const row = await setup.createRoleAssignment(input, authOf(req).personId);
    const employee = await data.read((r) => r.employees.get(row.personId));
    sendSuccess(res, roleAssignmentDto(row, employee, riyadhDate(clock())), 201);
  });

  router.delete('/setup/role-assignments/:id', admin, async (req, res) => {
    const { id } = idParam.parse(req.params);
    const row = await setup.endRoleAssignment(id, authOf(req).personId);
    const employee = await data.read((r) => r.employees.get(row.personId));
    sendSuccess(res, roleAssignmentDto(row, employee, riyadhDate(clock())));
  });

  // ─── Business-unit scope (2026-12-16) ─────────────────────────────────────
  router.get('/setup/bu-scope', viewer, async (_req, res) => {
    const items = await data.read(async (r) => {
      const out = [];
      for (const row of await r.buScopes.list())
        out.push(buScopeDto(row, await r.employees.get(row.personId)));
      return out.sort(
        (a, b) =>
          a.fullName.localeCompare(b.fullName) ||
          (a.businessUnit ?? '').localeCompare(b.businessUnit ?? ''),
      );
    });
    sendSuccess(res, { items });
  });

  router.post('/setup/bu-scope', admin, async (req, res) => {
    const input = buScopeCreateSchema.parse(req.body);
    const row = await setup.createBuScope(input, authOf(req).personId);
    const employee = await data.read((r) => r.employees.get(row.personId));
    sendSuccess(res, buScopeDto(row, employee), 201);
  });

  router.delete('/setup/bu-scope/:id', admin, async (req, res) => {
    const { id } = idParam.parse(req.params);
    const row = await setup.deleteBuScope(id, authOf(req).personId);
    const employee = await data.read((r) => r.employees.get(row.personId));
    sendSuccess(res, buScopeDto(row, employee));
  });

  return router;
}
