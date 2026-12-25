// Memory implementations of every repository, bound to one transaction context. The interface was
// designed in expensehub/apps/api/src/data/ports.ts; data/oracle/repos.js must behave the same.
import { randomUUID } from 'node:crypto';
import { businessUnitsMatch, legacyBusinessUnitFor } from '../../shared/index.js';
import { EhError } from '../../expenseHub.errors.js';
import { MemoryEntityRepo, MemoryMirrorRepo, withoutUndefined } from './base.js';
import { MemoryTable, key, nextSequence } from './table.js';

const byNumber = (pick) => (a, b) => pick(a) - pick(b);

const inDateRange = (on, from, to) => (from === null || from <= on) && (to === null || on <= to);

// ─── Mirrors ────────────────────────────────────────────────────────────────

class Employees extends MemoryMirrorRepo {
  constructor(ctx) {
    super(
      ctx,
      {
        name: 'employees',
        key: (r) => key(r.personId),
        unique: [{ name: 'eh_employees_number_uk', key: (r) => r.personNumber }],
        checks: [
          {
            name: 'eh_employees_bu_ck',
            test: (r) => ['AAP', 'PKG', 'APP', 'IPP', 'FPP'].includes(r.businessUnit),
          },
        ],
      },
      (id) => key(id),
    );
  }
  async getByPersonNumber(personNumber) {
    return this.table.find((r) => r.personNumber === personNumber);
  }
  async listBySupervisor(supervisorId) {
    return this.table.filter((r) => r.supervisorId === supervisorId);
  }
}

class CoaValues extends MemoryMirrorRepo {
  constructor(ctx) {
    super(ctx, { name: 'coaValues', key: (r) => key(r.segment, r.value) }, (k) =>
      key(k.segment, k.value),
    );
  }
  async listBySegment(segment) {
    return this.table
      .filter((r) => r.segment === segment)
      .sort((a, b) => a.value.localeCompare(b.value));
  }
}

class BusinessTrips extends MemoryMirrorRepo {
  constructor(ctx) {
    super(ctx, { name: 'businessTrips', key: (r) => key(r.tripId) }, (id) => key(id));
  }
  async listByPerson(personId) {
    return this.table
      .filter((r) => r.personId === personId)
      .sort((a, b) => b.startDate.localeCompare(a.startDate));
  }
}

class QuickPays {
  table;
  constructor(ctx) {
    this.table = new MemoryTable(ctx, {
      name: 'quickPays',
      key: (r) => key(r.quickPayId),
      identity: 'quickPayId',
      unique: [
        { name: 'eh_quick_pays_fusion_uk', key: (r) => key(r.payrollActionId, r.runResultId) },
      ],
    });
  }
  async get(quickPayId) {
    return this.table.get(key(quickPayId));
  }
  async getForUpdate(quickPayId) {
    this.table.assertWritable();
    return this.get(quickPayId);
  }
  async list() {
    return this.table.all();
  }
  async listForUpdate() {
    this.table.assertWritable();
    return this.list();
  }
  async count() {
    return this.table.count();
  }
  async listByPerson(personId) {
    return this.table.filter((r) => r.personId === personId);
  }
  async getByFusionKey(payrollActionId, runResultId) {
    return this.table.find(
      (r) => r.payrollActionId === payrollActionId && r.runResultId === runResultId,
    );
  }
  async upsertByFusionKey(row) {
    const existing = await this.getByFusionKey(row.payrollActionId, row.runResultId);
    if (!existing) return this.table.insert(row);
    return this.table.replace(key(existing.quickPayId), {
      ...row,
      quickPayId: existing.quickPayId,
    });
  }
}

class Rates extends MemoryMirrorRepo {
  constructor(ctx) {
    super(
      ctx,
      { name: 'rates', key: (r) => key(r.fromCcy, r.toCcy, r.rateType, r.rateDate) },
      (k) => key(k.fromCcy, k.toCcy, k.rateType, k.rateDate),
    );
  }
  async findLatest(fromCcy, rateType, onOrBefore) {
    return this.table
      .filter(
        (r) =>
          r.fromCcy === fromCcy &&
          r.toCcy === 'SAR' &&
          r.rateType === rateType &&
          r.rateDate <= onOrBefore,
      )
      .sort((a, b) => b.rateDate.localeCompare(a.rateDate))[0];
  }
  async listSince(rateType, since) {
    return this.table.filter((r) => r.rateType === rateType && r.rateDate >= since);
  }
}

// ─── Setup and security ─────────────────────────────────────────────────────

class RoleAssignments extends MemoryEntityRepo {
  constructor(ctx) {
    super(
      ctx,
      {
        name: 'roleAssignments',
        key: (r) => key(r.assignmentId),
        identity: 'assignmentId',
        unique: [
          {
            name: 'eh_role_assignments_uk',
            key: (r) => key(r.personId, r.roleCode, r.businessUnit ?? '*'),
          },
        ],
      },
      (id) => key(id),
      'Role assignment',
    );
  }
  async listByPerson(personId) {
    return this.table.filter((r) => r.personId === personId);
  }
  async listByRole(roleCode) {
    return this.table.filter((r) => r.roleCode === roleCode);
  }
}

class BuScopes extends MemoryEntityRepo {
  constructor(ctx) {
    super(
      ctx,
      {
        name: 'buScopes',
        key: (r) => key(r.scopeId),
        identity: 'scopeId',
        unique: [
          {
            name: 'eh_user_bu_scope_uk',
            key: (r) => key(r.personId, r.businessUnit ?? '*'),
          },
        ],
      },
      (id) => key(id),
      'Business-unit scope',
    );
  }
  async listByPerson(personId) {
    return this.table.filter((r) => r.personId === personId);
  }
  async delete(scopeId) {
    this.table.remove(key(scopeId));
  }
}

class ExpenseTypes extends MemoryEntityRepo {
  constructor(ctx) {
    super(
      ctx,
      {
        name: 'expenseTypes',
        key: (r) => key(r.typeId),
        identity: 'typeId',
        unique: [{ name: 'eh_expense_types_code_uk', key: (r) => r.typeCode }],
      },
      (id) => key(id),
      'Expense type',
    );
  }
  async list() {
    return (await super.list()).sort(byNumber((r) => r.sortOrder));
  }
  async getByCode(typeCode) {
    return this.table.find((r) => r.typeCode === typeCode);
  }
}

class SystemOptions extends MemoryEntityRepo {
  constructor(ctx) {
    super(
      ctx,
      { name: 'systemOptions', key: (r) => key(r.optionKey, r.businessUnit) },
      (k) => {
        const rows = ctx.state.tables.systemOptions;
        const canonicalKey = key(k.optionKey, k.businessUnit);
        if (Object.hasOwn(rows, canonicalKey) || k.businessUnit === '*') return canonicalKey;
        const legacy = legacyBusinessUnitFor(k.businessUnit);
        return legacy && Object.hasOwn(rows, key(k.optionKey, legacy))
          ? key(k.optionKey, legacy)
          : canonicalKey;
      },
      'System option',
    );
  }
  async resolve(optionKey, businessUnit) {
    return (
      (await super.get({ optionKey, businessUnit })) ??
      (await super.get({ optionKey, businessUnit: '*' }))
    );
  }
}

class ApprovalRules extends MemoryEntityRepo {
  constructor(ctx) {
    super(
      ctx,
      {
        name: 'approvalRules',
        key: (r) => key(r.ruleId),
        identity: 'ruleId',
        unique: [{ name: 'eh_approval_rules_seq_uk', key: (r) => key(r.chainCode, r.seq) }],
        checks: [
          {
            name: 'eh_approval_rules_role_ck',
            test: (r) => (r.approverSource === 'ROLE') === (r.roleCode !== null),
          },
        ],
      },
      (id) => key(id),
      'Approval rule',
    );
  }
  async listActive(chainCode) {
    return this.table
      .filter((r) => r.chainCode === chainCode && r.active === 'Y')
      .sort(byNumber((r) => r.seq));
  }
}

class AuditRules extends MemoryEntityRepo {
  constructor(ctx) {
    super(ctx, { name: 'auditRules', key: (r) => r.ruleCode }, (code) => code, 'Audit rule');
  }
}

class Delegations extends MemoryEntityRepo {
  constructor(ctx) {
    super(
      ctx,
      {
        name: 'delegations',
        key: (r) => key(r.delegationId),
        identity: 'delegationId',
        checks: [
          { name: 'eh_delegations_self_ck', test: (r) => r.fromPersonId !== r.toPersonId },
          { name: 'eh_delegations_dates_ck', test: (r) => r.startDate <= r.endDate },
        ],
      },
      (id) => key(id),
      'Delegation',
    );
  }
  async findActive(fromPersonId, onDate) {
    return this.table.find(
      (r) =>
        r.fromPersonId === fromPersonId &&
        r.active === 'Y' &&
        inDateRange(onDate, r.startDate, r.endDate),
    );
  }
}

// ─── Claims ─────────────────────────────────────────────────────────────────

class Reports extends MemoryEntityRepo {
  constructor(ctx) {
    super(
      ctx,
      {
        name: 'reports',
        key: (r) => key(r.reportId),
        identity: 'reportId',
        unique: [
          { name: 'eh_reports_number_uk', key: (r) => r.reportNumber },
          // DB-07: one invoice per report.
          { name: 'eh_reports_invoice_num_uk', key: (r) => r.fusionInvoiceNum },
        ],
        checks: [{ name: 'eh_reports_net_ck', test: (r) => r.netPayableSar >= 0 }],
      },
      (id) => key(id),
      'Report',
    );
  }
  async getByNumber(reportNumber) {
    return this.table.find((r) => r.reportNumber === reportNumber);
  }
  async delete(reportId) {
    this.table.remove(key(reportId));
  }
  async listByPerson(personId, statuses) {
    return this.table
      .filter((r) => r.personId === personId && (!statuses || statuses.includes(r.status)))
      .sort(byNumber((r) => -r.reportId));
  }
  async listByStatus(statuses, businessUnit) {
    return this.table
      .filter(
        (r) =>
          statuses.includes(r.status) &&
          (!businessUnit || businessUnitsMatch(r.businessUnit, businessUnit)),
      )
      .sort(byNumber((r) => r.reportId));
  }
}

class Expenses extends MemoryEntityRepo {
  constructor(ctx) {
    super(
      ctx,
      {
        name: 'expenses',
        key: (r) => key(r.expenseId),
        identity: 'expenseId',
        checks: [
          {
            name: 'eh_expenses_approved_ck',
            test: (r) => r.approvedAmountSar >= 0 && r.approvedAmountSar <= r.amountSar,
          },
        ],
      },
      (id) => key(id),
      'Expense',
    );
  }
  async listByReport(reportId) {
    return this.table
      .filter((r) => r.reportId === reportId)
      .sort(byNumber((r) => r.lineNo ?? r.expenseId));
  }
  async listUnreported(personId) {
    return this.table
      .filter((r) => r.personId === personId && r.reportId === null)
      .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate));
  }
  async findPossibleDuplicates(q) {
    const merchant = q.merchant.trim().toLowerCase();
    return this.table.filter(
      (r) =>
        r.personId === q.personId &&
        r.expenseId !== q.excludeExpenseId &&
        (r.merchant ?? '').trim().toLowerCase() === merchant &&
        r.amountSar === q.amountSar &&
        r.expenseDate === q.expenseDate,
    );
  }
  async findByReceiptHash(sha256) {
    return this.table.filter((r) => r.receiptHash === sha256);
  }
  async delete(expenseId) {
    this.table.remove(key(expenseId));
  }
}

class PolicyViolations {
  ctx;
  table;
  constructor(ctx) {
    this.ctx = ctx;
    this.table = new MemoryTable(ctx, {
      name: 'policyViolations',
      key: (r) => key(r.violationId),
      identity: 'violationId',
    });
  }
  async listByExpense(expenseId) {
    return this.table.filter((r) => r.expenseId === expenseId).sort(byNumber((r) => r.violationId));
  }
  async replaceForExpense(expenseId, rows) {
    for (const old of this.table.filter((r) => r.expenseId === expenseId)) {
      this.table.remove(key(old.violationId));
    }
    const createdAt = this.ctx.now();
    return rows.map((row) => this.table.insert({ ...row, expenseId, createdAt }));
  }
}

class Receipts extends MemoryEntityRepo {
  constructor(ctx) {
    super(
      ctx,
      { name: 'receipts', key: (r) => key(r.receiptId), identity: 'receiptId' },
      (id) => key(id),
      'Receipt',
    );
  }
  async listByExpense(expenseId) {
    return this.table.filter((r) => r.expenseId === expenseId);
  }
  async findBySha256(sha256) {
    return this.table.filter((r) => r.sha256 === sha256);
  }
  async listUnattached(personId) {
    return this.table.filter((r) => r.personId === personId && r.expenseId === null);
  }
  async delete(receiptId) {
    this.table.remove(key(receiptId));
  }
}

class ApprovalSteps extends MemoryEntityRepo {
  constructor(ctx) {
    super(
      ctx,
      {
        name: 'approvalSteps',
        key: (r) => key(r.stepId),
        identity: 'stepId',
        unique: [
          { name: 'eh_approval_steps_seq_uk', key: (r) => key(r.reportId, r.cycleNo, r.seq) },
        ],
        checks: [
          {
            name: 'eh_approval_steps_reason_ck',
            test: (r) => r.status !== 'REJECTED' || r.commentText !== null,
          },
        ],
      },
      (id) => key(id),
      'Approval step',
    );
  }
  async listByReport(reportId) {
    return this.table
      .filter((r) => r.reportId === reportId)
      .sort((a, b) => a.cycleNo - b.cycleNo || a.seq - b.seq);
  }
  async listPendingFor(personId) {
    return this.table
      .filter((r) => r.assignedTo === personId && r.status === 'PENDING')
      .sort((a, b) => (a.pendingSince ?? '').localeCompare(b.pendingSince ?? ''));
  }
}

class Audits extends MemoryEntityRepo {
  constructor(ctx) {
    super(
      ctx,
      {
        name: 'audits',
        key: (r) => key(r.auditId),
        identity: 'auditId',
        unique: [{ name: 'eh_audit_report_uk', key: (r) => key(r.reportId) }],
      },
      (id) => key(id),
      'Audit',
    );
  }
  async getByReport(reportId) {
    return this.table.find((r) => r.reportId === reportId);
  }
}

// ─── Finance ────────────────────────────────────────────────────────────────

class QuickPayInvoices extends MemoryEntityRepo {
  constructor(ctx) {
    super(
      ctx,
      {
        name: 'quickPayInvoices',
        key: (r) => key(r.qpInvoiceId),
        identity: 'qpInvoiceId',
        unique: [
          // DB-09: a Quick Pay is invoiced once.
          { name: 'eh_qp_invoices_qp_uk', key: (r) => key(r.quickPayId) },
          { name: 'eh_qp_invoices_number_uk', key: (r) => r.invoiceNumber },
        ],
        checks: [
          {
            name: 'eh_qp_invoices_reason_ck',
            test: (r) => r.status !== 'EXCLUDED' || r.excludedReason !== null,
          },
        ],
      },
      (id) => key(id),
      'Quick Pay invoice',
    );
  }
  async getByQuickPay(quickPayId) {
    return this.table.find((r) => r.quickPayId === quickPayId);
  }
}

class Advances extends MemoryEntityRepo {
  constructor(ctx) {
    super(
      ctx,
      {
        name: 'advances',
        key: (r) => key(r.advanceId),
        identity: 'advanceId',
        unique: [{ name: 'eh_advances_number_uk', key: (r) => r.advanceNumber }],
        // DB-08: applied + refunded never exceeds the advance.
        checks: [
          {
            name: 'eh_advances_balance_ck',
            test: (r) => r.appliedSar + r.refundedSar <= r.amountSar,
          },
          { name: 'eh_advances_amount_ck', test: (r) => r.amountSar > 0 },
        ],
      },
      (id) => key(id),
      'Advance',
    );
  }
  async listByPerson(personId) {
    return this.table.filter((r) => r.personId === personId).sort(byNumber((r) => r.advanceId));
  }
}

class AdvanceApplications {
  ctx;
  table;
  constructor(ctx) {
    this.ctx = ctx;
    this.table = new MemoryTable(ctx, {
      name: 'advanceApplications',
      key: (r) => key(r.applicationId),
      identity: 'applicationId',
      checks: [{ name: 'eh_adv_app_amount_ck', test: (r) => r.amountSar > 0 }],
    });
  }
  async insert(row) {
    return this.table.insert({ ...row, appliedAt: this.ctx.now() });
  }
  async listByAdvance(advanceId) {
    return this.table.filter((r) => r.advanceId === advanceId);
  }
  async listByReport(reportId) {
    return this.table.filter((r) => r.reportId === reportId);
  }
}

class CardTransactions {
  table;
  constructor(ctx) {
    this.table = new MemoryTable(ctx, {
      name: 'cardTransactions',
      key: (r) => key(r.txnId),
      identity: 'txnId',
      unique: [{ name: 'eh_card_txn_file_uk', key: (r) => key(r.fileName, r.fileLine) }],
      checks: [{ name: 'eh_card_txn_last4_ck', test: (r) => /^\d{4}$/.test(r.cardLast4) }],
    });
  }
  async get(txnId) {
    return this.table.get(key(txnId));
  }
  async insert(row) {
    return this.table.insert(row);
  }
  async listByPerson(personId) {
    return this.table.filter((r) => r.personId === personId);
  }
}

// ─── History (append-only) ──────────────────────────────────────────────────

class ReportHistory {
  ctx;
  table;
  constructor(ctx) {
    this.ctx = ctx;
    this.table = new MemoryTable(ctx, {
      name: 'reportHistory',
      key: (r) => key(r.historyId),
      identity: 'historyId',
    });
  }
  async append(entry) {
    return this.table.insert({ ...entry, at: entry.at ?? this.ctx.now() });
  }
  async listFor(entityType, entityId) {
    return this.table
      .filter((r) => r.entityType === entityType && r.entityId === entityId)
      .sort(byNumber((r) => r.historyId));
  }
}

class SetupHistory {
  ctx;
  table;
  constructor(ctx) {
    this.ctx = ctx;
    this.table = new MemoryTable(ctx, {
      name: 'setupHistory',
      key: (r) => key(r.id),
      identity: 'id',
    });
  }
  async append(entry) {
    return this.table.insert({ ...entry, at: this.ctx.now() });
  }
  async list(filter = {}) {
    return this.table
      .filter(
        (r) =>
          (!filter.tableName || r.tableName === filter.tableName) &&
          (!filter.rowKey || r.rowKey === filter.rowKey),
      )
      .sort(byNumber((r) => -r.id))
      .slice(0, filter.limit ?? 200);
  }
}

// ─── Operations ─────────────────────────────────────────────────────────────

/** The row with the highest `id` of each group, by `id`. */
function newestOf(rows, groupOf, id) {
  const newest = new Map();
  for (const row of rows.sort(byNumber((r) => r[id]))) newest.set(groupOf(row), row);
  return [...newest.values()].sort(byNumber((r) => r[id]));
}

class IntegrationLog {
  ctx;
  table;
  constructor(ctx) {
    this.ctx = ctx;
    this.table = new MemoryTable(ctx, {
      name: 'integrationLog',
      key: (r) => key(r.logId),
      identity: 'logId',
    });
  }
  async insert(row) {
    return this.table.insert({ ...row, at: this.ctx.now() });
  }
  async update(logId, patch) {
    const current = this.table.get(key(logId));
    if (!current) throw new EhError('NOT_FOUND', 'Integration log entry not found');
    return this.table.replace(key(logId), { ...current, ...withoutUndefined(patch) });
  }
  async latest(iface) {
    return this.table.filter((r) => r.interface === iface).sort(byNumber((r) => -r.logId))[0];
  }
  async listLatest() {
    return newestOf(this.table.all(), (r) => r.interface, 'logId');
  }
  async list(filter = {}) {
    return this.table
      .filter(
        (r) =>
          (!filter.interface || r.interface === filter.interface) &&
          (!filter.status || r.status === filter.status),
      )
      .sort(byNumber((r) => -r.logId))
      .slice(0, filter.limit ?? 200);
  }
}

class JobRuns {
  table;
  constructor(ctx) {
    this.table = new MemoryTable(ctx, {
      name: 'jobRuns',
      key: (r) => key(r.runId),
      identity: 'runId',
    });
  }
  async insert(row) {
    return this.table.insert(row);
  }
  async update(runId, patch) {
    const current = this.table.get(key(runId));
    if (!current) throw new EhError('NOT_FOUND', 'Job run not found');
    return this.table.replace(key(runId), { ...current, ...withoutUndefined(patch) });
  }
  async latest(jobName) {
    return this.table.filter((r) => r.jobName === jobName).sort(byNumber((r) => -r.runId))[0];
  }
  async listLatest() {
    return newestOf(this.table.all(), (r) => key(r.jobName, r.status), 'runId');
  }
  async latestWithStatus(jobName, status) {
    return this.table
      .filter((r) => r.jobName === jobName && r.status === status)
      .sort(byNumber((r) => -r.runId))[0];
  }
  async list(limit = 100) {
    return this.table
      .all()
      .sort(byNumber((r) => -r.runId))
      .slice(0, limit);
  }
}

class Notifications {
  ctx;
  table;
  constructor(ctx) {
    this.ctx = ctx;
    this.table = new MemoryTable(ctx, {
      name: 'notifications',
      key: (r) => key(r.notificationId),
      identity: 'notificationId',
    });
  }
  async getForUpdate(notificationId) {
    this.table.assertWritable();
    return this.table.get(key(notificationId));
  }
  async insert(row) {
    return this.table.insert({ ...row, createdAt: this.ctx.now() });
  }
  async update(notificationId, patch) {
    const current = this.table.get(key(notificationId));
    if (!current) throw new EhError('NOT_FOUND', 'Notification not found');
    return this.table.replace(key(notificationId), { ...current, ...withoutUndefined(patch) });
  }
  async listByStatus(status, limit = 50) {
    return this.table
      .filter((r) => r.status === status)
      .sort(byNumber((r) => r.notificationId))
      .slice(0, limit);
  }
  async listRecent(limit = 100) {
    return this.table
      .all()
      .sort(byNumber((r) => -r.notificationId))
      .slice(0, limit);
  }
}

/**
 * Named locks for rules that no single row can guard (one run per job, a chain's steps, one send
 * per invoice at a time).
 *  - acquire: held by this transaction only, released when it ends;
 *  - claim: kept after the commit, for work outside any transaction (a Fusion call, an e-mail).
 *    Returns a token, or null while someone else holds a claim younger than `maxAgeMs`: a claim
 *    left behind by a crash expires;
 *  - release: gives a claim back; does nothing if it has been taken over meanwhile.
 */
class Locks {
  ctx;
  table;
  constructor(ctx) {
    this.ctx = ctx;
    this.table = new MemoryTable(ctx, { name: 'locks', key: (r) => r.lockKey });
  }
  async acquire(lockKey) {
    this.table.assertWritable();
    return this.table.get(lockKey) ?? { lockKey, holder: null, claimedAt: null };
  }
  async claim(lockKey, maxAgeMs) {
    const row = await this.acquire(lockKey);
    const age = Date.parse(this.ctx.now()) - Date.parse(row.claimedAt);
    if (row.holder !== null && age < maxAgeMs) return null;
    const next = { lockKey, holder: randomUUID(), claimedAt: this.ctx.now() };
    if (this.table.has(lockKey)) this.table.replace(lockKey, next);
    else this.table.insert(next);
    return next.holder;
  }
  async release(lockKey, holder) {
    this.table.assertWritable();
    if (this.table.get(lockKey)?.holder === holder) this.table.remove(lockKey);
  }
}

class Sequences {
  ctx;
  constructor(ctx) {
    this.ctx = ctx;
  }
  async next(name) {
    return nextSequence(this.ctx, `doc:${name}`);
  }
}

/** Who someone is and what they cover (one round trip in data/oracle/repos.js). */
class Access {
  constructor(ctx) {
    this.employees = new Employees(ctx);
    this.roleAssignments = new RoleAssignments(ctx);
    this.buScopes = new BuScopes(ctx);
  }
  async byPersonNumber(personNumber) {
    const employee = await this.employees.getByPersonNumber(personNumber);
    if (!employee) return undefined;
    const { personId } = employee;
    return {
      employee,
      isLineManager: (await this.employees.listBySupervisor(personId)).some(
        (e) => e.active === 'Y',
      ),
      roleAssignments: await this.roleAssignments.listByPerson(personId),
      buScopes: await this.buScopes.listByPerson(personId),
    };
  }
}

export function createMemoryRepos(ctx) {
  return {
    access: new Access(ctx),
    employees: new Employees(ctx),
    coaValues: new CoaValues(ctx),
    businessTrips: new BusinessTrips(ctx),
    quickPays: new QuickPays(ctx),
    rates: new Rates(ctx),
    roleAssignments: new RoleAssignments(ctx),
    buScopes: new BuScopes(ctx),
    expenseTypes: new ExpenseTypes(ctx),
    systemOptions: new SystemOptions(ctx),
    approvalRules: new ApprovalRules(ctx),
    auditRules: new AuditRules(ctx),
    delegations: new Delegations(ctx),
    reports: new Reports(ctx),
    expenses: new Expenses(ctx),
    policyViolations: new PolicyViolations(ctx),
    receipts: new Receipts(ctx),
    approvalSteps: new ApprovalSteps(ctx),
    audits: new Audits(ctx),
    quickPayInvoices: new QuickPayInvoices(ctx),
    advances: new Advances(ctx),
    advanceApplications: new AdvanceApplications(ctx),
    cardTransactions: new CardTransactions(ctx),
    reportHistory: new ReportHistory(ctx),
    setupHistory: new SetupHistory(ctx),
    integrationLog: new IntegrationLog(ctx),
    jobRuns: new JobRuns(ctx),
    notifications: new Notifications(ctx),
    locks: new Locks(ctx),
    sequences: new Sequences(ctx),
  };
}
