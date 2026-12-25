// Oracle implementations of the repositories in data/memory/repos.js: same methods, results,
// order and errors. All bound to one OracleContext (a transaction or a read).
import { randomUUID } from 'node:crypto';
import { AUDIT_RULE_CODES, legacyBusinessUnitFor } from '../../shared/index.js';
import { EhError } from '../../expenseHub.errors.js';
import { Query, decodeRow, selectList } from './query.js';
import { SCHEMA } from './schema.js';
import { OracleEntityRepo, OracleLogRepo, OracleMirrorRepo, OracleTable } from './table.js';

/** The unit and its former Fusion code, as businessUnitsMatch() compares them. */
const withLegacy = (bu) => [bu, legacyBusinessUnitFor(bu)].filter(Boolean);

const isDuplicate = (error) =>
  error instanceof EhError && error.code === 'INVALID_STATE' && error.cause?.errorNum === 1;

// ─── Mirrors ────────────────────────────────────────────────────────────────

class Employees extends OracleMirrorRepo {
  constructor(ctx) {
    super(ctx, SCHEMA.employees);
  }
  async getByPersonNumber(personNumber) {
    return (await this.table.lookup(['personNumber'], [personNumber]))[0];
  }
  async listBySupervisor(supervisorId) {
    return this.table.lookup(['supervisorId'], [supervisorId]);
  }
}

class CoaValues extends OracleMirrorRepo {
  constructor(ctx) {
    super(ctx, SCHEMA.coaValues);
  }
  async listBySegment(segment) {
    return this.table.select((q) => q.eq('segment', segment), { order: ['value'] });
  }
}

class BusinessTrips extends OracleMirrorRepo {
  constructor(ctx) {
    super(ctx, SCHEMA.businessTrips);
  }
  async listByPerson(personId) {
    return this.table.select((q) => q.eq('personId', personId), {
      order: ['-startDate', 'tripId'],
    });
  }
}

class QuickPays extends OracleLogRepo {
  constructor(ctx) {
    super(ctx, SCHEMA.quickPays, 'Quick Pay');
  }
  async get(quickPayId) {
    return this.table.find(quickPayId);
  }
  async getForUpdate(quickPayId) {
    return this.table.lock(quickPayId);
  }
  async list() {
    return this.table.all();
  }
  async listForUpdate() {
    return this.table.select(undefined, { lock: true });
  }
  async count() {
    return this.table.count();
  }
  async listByPerson(personId) {
    return this.table.lookup(['personId'], [personId]);
  }
  async getByFusionKey(payrollActionId, runResultId) {
    return this.table.one(this.fusionKey(payrollActionId, runResultId));
  }
  fusionKey(payrollActionId, runResultId) {
    return (q) =>
      `${q.eq('payrollActionId', payrollActionId)} AND ${q.eq('runResultId', runResultId)}`;
  }
  async upsertByFusionKey(row) {
    const existing = await this.table.one(this.fusionKey(row.payrollActionId, row.runResultId), {
      lock: true,
    });
    return existing ? this.patch(existing.quickPayId, row) : this.add(row);
  }
}

class Rates extends OracleMirrorRepo {
  constructor(ctx) {
    super(ctx, SCHEMA.rates);
  }
  async findLatest(fromCcy, rateType, onOrBefore) {
    return this.table.one(
      (q) =>
        `${q.eq('fromCcy', fromCcy)} AND ${q.eq('toCcy', 'SAR')} AND ` +
        `${q.eq('rateType', rateType)} AND ${q.compare('rateDate', '<=', onOrBefore)}`,
      { order: ['-rateDate'] },
    );
  }
  async listSince(rateType, since) {
    return this.table.select(
      (q) => `${q.eq('rateType', rateType)} AND ${q.compare('rateDate', '>=', since)}`,
    );
  }
}

// ─── Setup ──────────────────────────────────────────────────────────────────

class RoleAssignments extends OracleEntityRepo {
  constructor(ctx) {
    super(ctx, SCHEMA.roleAssignments, 'Role assignment');
  }
  async listByPerson(personId) {
    return this.table.lookup(['personId'], [personId]);
  }
  async listByRole(roleCode) {
    return this.table.lookup(['roleCode'], [roleCode]);
  }
}

class BuScopes extends OracleEntityRepo {
  constructor(ctx) {
    super(ctx, SCHEMA.buScopes, 'Business-unit scope');
  }
  async listByPerson(personId) {
    return this.table.lookup(['personId'], [personId]);
  }
  async delete(scopeId) {
    await this.table.remove(scopeId, this.label);
  }
}

class ExpenseTypes extends OracleEntityRepo {
  constructor(ctx) {
    super(ctx, SCHEMA.expenseTypes, 'Expense type');
  }
  async list() {
    return this.table.select(undefined, { order: ['sortOrder', 'typeId'] });
  }
  async getByCode(typeCode) {
    return this.table.one((q) => q.eq('typeCode', typeCode));
  }
}

/** About 40 rows, asked for many times per claim: read once per transaction or read(). */
class SystemOptions extends OracleEntityRepo {
  rows;
  constructor(ctx) {
    super(ctx, SCHEMA.systemOptions, 'System option');
  }
  async list() {
    return structuredClone(await this.load());
  }
  load() {
    return (this.rows ??= this.table.all());
  }
  async get(key) {
    const stored = await this.storedKey(key);
    const row = (await this.load()).find(
      (r) => r.optionKey === stored.optionKey && r.businessUnit === stored.businessUnit,
    );
    return row && structuredClone(row);
  }
  /** The stored key: the canonical business unit, else its former code (existing rows). */
  async storedKey({ optionKey, businessUnit }) {
    const rows = (await this.load()).filter((r) => r.optionKey === optionKey);
    const stored = withLegacy(businessUnit).find((bu) => rows.some((r) => r.businessUnit === bu));
    return { optionKey, businessUnit: stored ?? businessUnit };
  }
  async getForUpdate(key) {
    return super.getForUpdate(await this.storedKey(key));
  }
  async insert(row, opts) {
    this.rows = undefined;
    return super.insert(row, opts);
  }
  async update(key, patch, opts) {
    const stored = await this.storedKey(key);
    this.rows = undefined;
    return super.update(stored, patch, opts);
  }
  async resolve(optionKey, businessUnit) {
    return (
      (await this.get({ optionKey, businessUnit })) ??
      (await this.get({ optionKey, businessUnit: '*' }))
    );
  }
}

class ApprovalRules extends OracleEntityRepo {
  constructor(ctx) {
    super(ctx, SCHEMA.approvalRules, 'Approval rule');
  }
  async listActive(chainCode) {
    return this.table.select((q) => `${q.eq('chainCode', chainCode)} AND ${q.eq('active', 'Y')}`, {
      order: ['seq'],
    });
  }
}

class AuditRules extends OracleEntityRepo {
  constructor(ctx) {
    super(ctx, SCHEMA.auditRules, 'Audit rule');
  }
  /** In the order they are seeded: the reasons shown to the auditor follow it. */
  async list() {
    const position = (r) => AUDIT_RULE_CODES.indexOf(r.ruleCode);
    return (await super.list()).sort((a, b) => position(a) - position(b));
  }
}

class Delegations extends OracleEntityRepo {
  constructor(ctx) {
    super(ctx, SCHEMA.delegations, 'Delegation');
  }
  async findActive(fromPersonId, onDate) {
    return this.table.one(
      (q) =>
        `${q.eq('fromPersonId', fromPersonId)} AND ${q.eq('active', 'Y')} AND ` +
        `${q.compare('startDate', '<=', onDate)} AND ${q.compare('endDate', '>=', onDate)}`,
    );
  }
}

// ─── Claims ─────────────────────────────────────────────────────────────────

class Reports extends OracleEntityRepo {
  constructor(ctx) {
    super(ctx, SCHEMA.reports, 'Report');
  }
  async getByNumber(reportNumber) {
    return this.table.one((q) => q.eq('reportNumber', reportNumber));
  }
  async delete(reportId) {
    await this.table.remove(reportId, this.label);
  }
  async listByPerson(personId, statuses) {
    return this.table.select(
      (q) => q.eq('personId', personId) + (statuses ? ` AND ${q.in('status', statuses)}` : ''),
      { order: ['-reportId'] },
    );
  }
  async listByStatus(statuses, businessUnit) {
    return this.table.select(
      (q) =>
        q.in('status', statuses) +
        (businessUnit ? ` AND ${q.in('businessUnit', withLegacy(businessUnit))}` : ''),
    );
  }
}

class Expenses extends OracleEntityRepo {
  constructor(ctx) {
    super(ctx, SCHEMA.expenses, 'Expense');
  }
  async listByReport(reportId) {
    const position = (r) => r.lineNo ?? r.expenseId;
    return (await this.table.lookup(['reportId'], [reportId])).sort(
      (a, b) => position(a) - position(b),
    );
  }
  async listUnreported(personId) {
    return this.table.select(
      (q) => `${q.eq('personId', personId)} AND ${this.table.column('reportId')} IS NULL`,
      { order: ['-expenseDate', 'expenseId'] },
    );
  }
  async findPossibleDuplicates(query) {
    const plain = (merchant) => (merchant ?? '').trim().toLowerCase();
    const rows = await this.table.select(
      (q) =>
        `${q.eq('personId', query.personId)} AND ${q.eq('expenseDate', query.expenseDate)} AND ` +
        q.eq('amountSar', query.amountSar),
    );
    return rows.filter(
      (r) => r.expenseId !== query.excludeExpenseId && plain(r.merchant) === plain(query.merchant),
    );
  }
  async findByReceiptHash(sha256) {
    return this.table.select((q) => q.eq('receiptHash', sha256));
  }
  async delete(expenseId) {
    await this.table.remove(expenseId, this.label);
  }
}

class PolicyViolations extends OracleLogRepo {
  constructor(ctx) {
    super(ctx, SCHEMA.policyViolations, 'Policy violation');
  }
  async listByExpense(expenseId) {
    return this.table.lookup(['expenseId'], [expenseId]);
  }
  async replaceForExpense(expenseId, rows) {
    await this.table.deleteWhere((q) => q.eq('expenseId', expenseId));
    const createdAt = this.ctx.now();
    const out = [];
    for (const row of rows) out.push(await this.add({ ...row, expenseId, createdAt }));
    return out;
  }
}

class Receipts extends OracleEntityRepo {
  constructor(ctx) {
    super(ctx, SCHEMA.receipts, 'Receipt');
  }
  async listByExpense(expenseId) {
    return this.table.lookup(['expenseId'], [expenseId]);
  }
  async findBySha256(sha256) {
    return this.table.select((q) => q.eq('sha256', sha256));
  }
  async listUnattached(personId) {
    return this.table.select(
      (q) => `${q.eq('personId', personId)} AND ${this.table.column('expenseId')} IS NULL`,
    );
  }
  async delete(receiptId) {
    await this.table.remove(receiptId, this.label);
  }
}

class ApprovalSteps extends OracleEntityRepo {
  constructor(ctx) {
    super(ctx, SCHEMA.approvalSteps, 'Approval step');
  }
  async listByReport(reportId) {
    return (await this.table.lookup(['reportId'], [reportId])).sort(
      (a, b) => a.cycleNo - b.cycleNo || a.seq - b.seq,
    );
  }
  async listPendingFor(personId) {
    const rows = await this.table.select(
      (q) => `${q.eq('assignedTo', personId)} AND ${q.eq('status', 'PENDING')}`,
    );
    return rows.sort((a, b) => (a.pendingSince ?? '').localeCompare(b.pendingSince ?? ''));
  }
}

class Audits extends OracleEntityRepo {
  constructor(ctx) {
    super(ctx, SCHEMA.audits, 'Audit');
  }
  async getByReport(reportId) {
    return (await this.table.lookup(['reportId'], [reportId]))[0];
  }
}

// ─── Finance ────────────────────────────────────────────────────────────────

class QuickPayInvoices extends OracleEntityRepo {
  constructor(ctx) {
    super(ctx, SCHEMA.quickPayInvoices, 'Quick Pay invoice');
  }
  async getByQuickPay(quickPayId) {
    return (await this.table.lookup(['quickPayId'], [quickPayId]))[0];
  }
}

class Advances extends OracleEntityRepo {
  constructor(ctx) {
    super(ctx, SCHEMA.advances, 'Advance');
  }
  async listByPerson(personId) {
    return this.table.lookup(['personId'], [personId]);
  }
}

class AdvanceApplications extends OracleLogRepo {
  constructor(ctx) {
    super(ctx, SCHEMA.advanceApplications, 'Advance application');
  }
  async insert(row) {
    return this.add({ ...row, appliedAt: this.ctx.now() });
  }
  async listByAdvance(advanceId) {
    return this.table.lookup(['advanceId'], [advanceId]);
  }
  async listByReport(reportId) {
    return this.table.lookup(['reportId'], [reportId]);
  }
}

class CardTransactions extends OracleLogRepo {
  constructor(ctx) {
    super(ctx, SCHEMA.cardTransactions, 'Card transaction');
  }
  async get(txnId) {
    return this.table.find(txnId);
  }
  async insert(row) {
    return this.add(row);
  }
  async listByPerson(personId) {
    return this.table.lookup(['personId'], [personId]);
  }
}

// ─── History (append-only) ──────────────────────────────────────────────────

class ReportHistory {
  #repo;
  constructor(ctx) {
    this.ctx = ctx;
    this.#repo = new OracleLogRepo(ctx, SCHEMA.reportHistory);
  }
  async append(entry) {
    return this.#repo.add({ ...entry, at: entry.at ?? this.ctx.now() });
  }
  async listFor(entityType, entityId) {
    return this.#repo.table.select(
      (q) => `${q.eq('entityType', entityType)} AND ${q.eq('entityId', entityId)}`,
    );
  }
}

class SetupHistory {
  #repo;
  constructor(ctx) {
    this.ctx = ctx;
    this.#repo = new OracleLogRepo(ctx, SCHEMA.setupHistory);
  }
  async append(entry) {
    return this.#repo.add({ ...entry, at: this.ctx.now() });
  }
  async list(filter = {}) {
    return listFiltered(this.#repo.table, filter, ['tableName', 'rowKey']);
  }
}

/** Newest first, with optional equality filters. */
function listFiltered(table, filter, props) {
  const used = props.filter((p) => filter[p]);
  return table.select((q) => used.map((p) => q.eq(p, filter[p])).join(' AND '), {
    order: [`-${table.def.identity}`],
    limit: filter.limit ?? 200,
  });
}

// ─── Operations ─────────────────────────────────────────────────────────────

class IntegrationLog extends OracleLogRepo {
  constructor(ctx) {
    super(ctx, SCHEMA.integrationLog, 'Integration log entry');
  }
  async insert(row) {
    return this.add({ ...row, at: this.ctx.now() });
  }
  async update(logId, patch) {
    return this.patch(logId, patch);
  }
  async latest(iface) {
    return (await this.list({ interface: iface, limit: 1 }))[0];
  }
  /** The newest entry of every interface. */
  async listLatest() {
    return this.table.select(
      () => `log_id IN (SELECT MAX(log_id) FROM ${this.table.name} GROUP BY interface_code)`,
    );
  }
  async list(filter = {}) {
    return listFiltered(this.table, filter, ['interface', 'status']);
  }
}

class JobRuns extends OracleLogRepo {
  constructor(ctx) {
    super(ctx, SCHEMA.jobRuns, 'Job run');
  }
  async insert(row) {
    return this.add(row);
  }
  async update(runId, patch) {
    return this.patch(runId, patch);
  }
  async latest(jobName) {
    return (await listFiltered(this.table, { jobName, limit: 1 }, ['jobName']))[0];
  }
  /** The newest run of every job in each status. */
  async listLatest() {
    return this.table.select(
      () => `run_id IN (SELECT MAX(run_id) FROM ${this.table.name} GROUP BY job_name, status)`,
    );
  }
  async latestWithStatus(jobName, status) {
    return (
      await listFiltered(this.table, { jobName, status, limit: 1 }, ['jobName', 'status'])
    )[0];
  }
  async list(limit = 100) {
    return listFiltered(this.table, { limit }, []);
  }
}

class Notifications extends OracleLogRepo {
  constructor(ctx) {
    super(ctx, SCHEMA.notifications, 'Notification');
  }
  async getForUpdate(notificationId) {
    return this.table.lock(notificationId);
  }
  async insert(row) {
    return this.add({ ...row, createdAt: this.ctx.now() });
  }
  async update(notificationId, patch) {
    return this.patch(notificationId, patch);
  }
  async listByStatus(status, limit = 50) {
    return this.table.select((q) => q.eq('status', status), { limit });
  }
  async listRecent(limit = 100) {
    return listFiltered(this.table, { limit }, []);
  }
}

/**
 * Named locks (EH_LOCKS) for rules no single row can guard. See data/memory/repos.js for the
 * meaning of each method; here `acquire` is a row lock, so it also works across server instances.
 */
class Locks {
  constructor(ctx) {
    this.table = new OracleTable(ctx, SCHEMA.locks);
    this.ctx = ctx;
  }
  async acquire(lockKey) {
    // A released claim deletes its row, so the row can vanish while we wait for it: try again.
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      const row = await this.table.lock(lockKey);
      if (row) return row;
      try {
        await this.table.insert({ lockKey, holder: null, claimedAt: null });
        return { lockKey, holder: null, claimedAt: null };
      } catch (error) {
        if (!isDuplicate(error)) throw error;
      }
    }
    throw new EhError('VERSION_CONFLICT', 'Someone else is changing this right now. Try again.');
  }
  async claim(lockKey, maxAgeMs) {
    const row = await this.acquire(lockKey);
    const age = Date.parse(this.ctx.now()) - Date.parse(row.claimedAt);
    if (row.holder !== null && age < maxAgeMs) return null;
    const holder = randomUUID();
    await this.table.set(lockKey, { holder, claimedAt: this.ctx.now() });
    return holder;
  }
  async release(lockKey, holder) {
    await this.table.deleteWhere(
      (q) => `${q.eq('lockKey', lockKey)} AND ${q.eq('holder', holder)}`,
    );
  }
}

/** Gap-free numbers: the counter row stays locked until the transaction ends. */
class Sequences {
  constructor(ctx) {
    this.table = new OracleTable(ctx, SCHEMA.sequences);
  }
  async next(seqName) {
    let row = await this.table.lock(seqName);
    if (!row) {
      try {
        await this.table.insert({ seqName, lastValue: 0 });
      } catch (error) {
        // Another transaction created the counter while we waited for its key.
        if (!isDuplicate(error)) throw error;
      }
      row = await this.table.lock(seqName);
    }
    const lastValue = row.lastValue + 1;
    await this.table.set(seqName, { lastValue });
    return lastValue;
  }
}

/** Who someone is and what they cover, in one round trip: every request asks for it. */
class Access {
  constructor(ctx) {
    this.ctx = ctx;
  }
  async byPersonNumber(personNumber) {
    const { employees, roleAssignments, buScopes } = SCHEMA;
    const from = (def) => this.ctx.prefix + def.table;
    const fields = (def, alias) =>
      Object.keys(def.columns).map((prop) => `${alias}."${prop}" AS "${alias}_${prop}"`);
    const q = new Query(employees);
    const sql =
      `SELECT ${[
        ...fields(employees, 'e'),
        ...fields(roleAssignments, 'a'),
        ...fields(buScopes, 's'),
      ].join(', ')}, ` +
      `(SELECT COUNT(*) FROM ${from(employees)} t ` +
      `WHERE t.supervisor_id = e."personId" AND t.active = 'Y') AS "activeReports" ` +
      `FROM (SELECT ${selectList(employees)} FROM ${from(employees)} ` +
      `WHERE ${q.eq('personNumber', personNumber)}) e ` +
      `LEFT JOIN (SELECT ${selectList(roleAssignments)} FROM ${from(roleAssignments)}) a ` +
      `ON a."personId" = e."personId" ` +
      `LEFT JOIN (SELECT ${selectList(buScopes)} FROM ${from(buScopes)}) s ` +
      `ON s."personId" = e."personId" ` +
      `ORDER BY a."assignmentId", s."scopeId"`;
    const { rows } = await this.ctx.run(sql, q.binds);
    if (rows.length === 0) return undefined;
    const part = (def, alias, raw) =>
      decodeRow(
        def,
        Object.fromEntries(Object.keys(def.columns).map((p) => [p, raw[`${alias}_${p}`]])),
      );
    // Each role is joined to each scope, so both repeat.
    const distinct = (def, alias) => {
      const byKey = new Map();
      for (const raw of rows) {
        const key = raw[`${alias}_${def.identity}`] ?? null;
        if (key !== null && !byKey.has(key)) byKey.set(key, part(def, alias, raw));
      }
      return [...byKey.values()];
    };
    return {
      employee: part(employees, 'e', rows[0]),
      isLineManager: rows[0].activeReports > 0,
      roleAssignments: distinct(roleAssignments, 'a'),
      buScopes: distinct(buScopes, 's'),
    };
  }
}

const REPOS = {
  access: Access,
  employees: Employees,
  coaValues: CoaValues,
  businessTrips: BusinessTrips,
  quickPays: QuickPays,
  rates: Rates,
  roleAssignments: RoleAssignments,
  buScopes: BuScopes,
  expenseTypes: ExpenseTypes,
  systemOptions: SystemOptions,
  approvalRules: ApprovalRules,
  auditRules: AuditRules,
  delegations: Delegations,
  reports: Reports,
  expenses: Expenses,
  policyViolations: PolicyViolations,
  receipts: Receipts,
  approvalSteps: ApprovalSteps,
  audits: Audits,
  quickPayInvoices: QuickPayInvoices,
  advances: Advances,
  advanceApplications: AdvanceApplications,
  cardTransactions: CardTransactions,
  reportHistory: ReportHistory,
  setupHistory: SetupHistory,
  integrationLog: IntegrationLog,
  jobRuns: JobRuns,
  notifications: Notifications,
  locks: Locks,
  sequences: Sequences,
};

export function createOracleRepos(ctx) {
  return Object.fromEntries(Object.entries(REPOS).map(([name, Repo]) => [name, new Repo(ctx)]));
}
