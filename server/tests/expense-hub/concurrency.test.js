// Two people, two browser tabs or two server instances at the same moment. The memory store runs
// transactions one after the other, so these specs use support/read-committed.js, which overlaps
// them the way Oracle does, in a different order for each seed.
import { describe, expect, it } from './support/spec.js';
import { BUSINESS_UNITS, PERMISSIONS } from '../../src/modules/expense-hub/shared/index.js';
import { createExpenseHubServices } from '../../src/modules/expense-hub/expenseHub.services.js';
import { MockFusionClient } from '../../src/modules/expense-hub/integrations/fusion/mock/client.js';
import { NotificationDispatcher } from '../../src/modules/expense-hub/notifications/dispatcher.js';
import { enqueueEmail } from '../../src/modules/expense-hub/notifications/outbox.js';
import { ReadCommittedDataLayer } from './support/read-committed.js';
import { sampleReceipt } from './support/sample.js';
import { testConfig, testLogger } from './support/test-utils.js';
import { journey } from './support/workflow.js';

// The starting state is copied from the memory store, also when the other specs run on Oracle SQL.
delete process.env.EXPENSE_HUB_TEST_STORE;

const SEEDS = Array.from({ length: 12 }, (_, i) => i + 1);
const permissions = Object.values(PERMISSIONS).map((p) => p.key ?? p);
const actor = (personId) => ({ personId, permissions, businessUnits: [...BUSINESS_UNITS] });

/** Fails when Fusion is called while the caller holds a database connection. */
class WatchedFusion extends MockFusionClient {
  constructor(data) {
    super();
    this.data = data;
  }
  maybeFail(target) {
    expect(this.data?.busy() ?? false, `${target} called inside a transaction`).toBe(false);
    super.maybeFail(target);
  }
  async createInvoice(payload) {
    await new Promise((resolve) => {
      setTimeout(resolve, 2);
    });
    return super.createInvoice(payload);
  }
}

/** Two server instances on one database and one Fusion. */
function cluster(j, seed, unsafe = false) {
  const { clock } = j.time;
  const data = new ReadCommittedDataLayer({ state: j.data.snapshot(), clock, seed, unsafe });
  const fusion = new WatchedFusion(data);
  const instance = () =>
    createExpenseHubServices({
      config: testConfig(),
      data,
      logger: testLogger,
      clock,
      fusionClient: fusion,
      sleep: async () => {},
    });
  return { data, fusion, a: instance(), b: instance() };
}

const CLIENT_ERRORS = ['INVALID_STATE', 'VERSION_CONFLICT', 'NOT_FOUND', 'VALIDATION'];

/** Runs the calls together; every failure must be a clean client error, never a deadlock. */
async function together(data, ...calls) {
  const settled = await Promise.allSettled(calls.map((call) => call()));
  for (const { reason } of settled) {
    if (reason) expect(CLIENT_ERRORS).toContain(reason.code ?? String(reason));
  }
  expect(data.timeouts, 'deadlocks').toBe(0);
  return {
    won: settled.filter((s) => s.status === 'fulfilled').map((s) => s.value),
    lost: settled.filter((s) => s.status === 'rejected').map((s) => s.reason),
  };
}

const once = (build) => {
  let value;
  return () => (value ??= build());
};

const submitted = once(async () => {
  const j = await journey();
  const report = await j.submit('1011', await j.draft('1011', [await j.expense('1011', '500')]));
  return { j, reportId: report.reportId };
});
const ready = once(async () => {
  const j = await journey();
  return { j, reportId: (await j.ready()).reportId };
});

const stepsOf = (data, reportId) => data.read((r) => r.approvalSteps.listByReport(reportId));
const reportOf = (data, reportId) => data.read((r) => r.reports.get(reportId));
const historyOf = async (data, type, id) =>
  (await data.read((r) => r.reportHistory.listFor(type, id))).map((h) => h.action);

describe('approvals', () => {
  it.each(SEEDS)('approving twice decides one step (seed %d)', async (seed) => {
    const { j, reportId } = await submitted();
    const { data, a, b } = cluster(j, seed);
    const step = (await stepsOf(data, reportId)).find((s) => s.status === 'PENDING');
    const me = actor(step.assignedTo);
    const { won, lost } = await together(
      data,
      () => a.approvals.approve(me, step.stepId, null),
      () => b.approvals.approve(me, step.stepId, null),
    );
    expect([won.length, lost.length]).toEqual([1, 1]);
    const steps = await stepsOf(data, reportId);
    expect(steps.filter((s) => s.status === 'APPROVED')).toHaveLength(1);
    expect(steps.filter((s) => s.status === 'PENDING')).toHaveLength(1);
  });

  it.each(SEEDS)(
    'approve, reject and withdraw together leave a consistent report (seed %d)',
    async (seed) => {
      const { j, reportId } = await submitted();
      const { data, a, b } = cluster(j, seed);
      const step = (await stepsOf(data, reportId)).find((s) => s.status === 'PENDING');
      const report = await reportOf(data, reportId);
      const { won } = await together(
        data,
        () => a.approvals.approve(actor(step.assignedTo), step.stepId, null),
        () => b.approvals.reject(actor(step.assignedTo), step.stepId, 'No'),
        () => b.reports.withdraw(report.personId, reportId, report.version),
      );
      expect(won.length).toBeGreaterThan(0);
      const { status } = await reportOf(data, reportId);
      const open = (await stepsOf(data, reportId)).filter((s) =>
        ['PENDING', 'WAITING'].includes(s.status),
      );
      if (status === 'PENDING_APPROVAL') {
        expect(open.filter((s) => s.status === 'PENDING')).toHaveLength(1);
      } else {
        expect(['DRAFT', 'REJECTED']).toContain(status);
        expect(open).toHaveLength(0);
      }
    },
  );
});

describe('Payables', () => {
  const send = async ({ j, reportId }, seed, unsafe) => {
    const { data, fusion, a, b } = cluster(j, seed, unsafe);
    const finance = actor(j.pid('1007'));
    const { won } = await together(
      data,
      () => a.payables.send(finance, [reportId]),
      () => b.payables.send(finance, [reportId]),
      () => a.payables.send(finance, [reportId]),
    );
    return { data, fusion, created: fusion.calls.filter((c) => c.target === 'createInvoice'), won };
  };

  it.each(SEEDS)('sending a report three times creates one invoice (seed %d)', async (seed) => {
    const base = await ready();
    const { data, created, won } = await send(base, seed);
    expect(created).toHaveLength(1);
    expect(won.flat().some((r) => r.ok)).toBe(true);
    expect(await reportOf(data, base.reportId)).toMatchObject({
      status: 'INVOICED',
      syncError: null,
    });
    const history = await historyOf(data, 'REPORT', base.reportId);
    expect(history.filter((h) => h === 'SENT_TO_PAYABLES')).toHaveLength(1);
    expect(Object.keys(data.state.tables.locks)).toEqual([]);
  });

  it('these specs do notice a missing lock', async () => {
    const base = await ready();
    let calls = 0;
    for (const seed of SEEDS)
      calls = Math.max(calls, (await send(base, seed, true)).created.length);
    expect(calls).toBeGreaterThan(1);
  });

  it.each(SEEDS)('a Quick Pay is either invoiced once or excluded (seed %d)', async (seed) => {
    const { j } = await ready();
    const { data, fusion, a, b } = cluster(j, seed);
    const finance = actor(j.pid('1007'));
    const taken = await data.read((r) => r.quickPayInvoices.list());
    const people = await data.read((r) => r.employees.list());
    const qp = (await data.read((r) => r.quickPays.list())).find(
      (q) =>
        !taken.some((t) => t.quickPayId === q.quickPayId) &&
        people.find((p) => p.personId === q.personId)?.payeeOk === 'Y',
    );
    await together(
      data,
      () => a.quickPays.invoice(finance, [qp.quickPayId]),
      () => b.quickPays.invoice(finance, [qp.quickPayId]),
      () => b.quickPays.exclude(finance, qp.quickPayId, 'Paid by payroll'),
    );
    const row = await data.read((r) => r.quickPayInvoices.getByQuickPay(qp.quickPayId));
    const created = fusion.calls.filter((c) => c.target === 'createInvoice').length;
    expect(row.status === 'INVOICED' ? 1 : 0, row.status).toBe(created);
    expect(['INVOICED', 'EXCLUDED']).toContain(row.status);
  });
});

describe('claims', () => {
  const drafts = once(async () => {
    const j = await journey();
    const reports = [];
    for (let i = 0; i < 4; i += 1) {
      reports.push(await j.draft('1011', [await j.expense('1011', String(100 + i))]));
    }
    const loose = await j.expense('1011', '321');
    const receipt = (
      await (
        await j.as('1011')
      )
        .post('/api/v1/receipts')
        .set({ 'X-Requested-With': 'ExpenseHub' })
        .attach('file', await sampleReceipt(), 'r.png')
        .expect(201)
    ).body;
    return { j, reports, loose, receiptId: receipt.receiptId, me: j.pid('1011') };
  });

  it.each(SEEDS)('report numbers are unique and gap-free (seed %d)', async (seed) => {
    const { j, reports, me } = await drafts();
    const { data, a, b } = cluster(j, seed);
    const { lost } = await together(
      data,
      ...reports.map((d, i) => () => (i % 2 ? a : b).reports.submit(me, d.reportId, d.version)),
      () => a.reports.submit(me, reports[0].reportId, reports[0].version),
    );
    expect(lost).toHaveLength(1);
    const numbers = await Promise.all(
      reports.map(async (d) => Number((await reportOf(data, d.reportId)).reportNumber.slice(-6))),
    );
    numbers.sort((x, y) => x - y);
    expect(numbers.map((n) => n - numbers[0])).toEqual([0, 1, 2, 3]);
    expect(await stepsOf(data, reports[0].reportId)).toHaveLength(
      (await stepsOf(data, reports[1].reportId)).length,
    );
  });

  it.each(SEEDS)('one expense goes on one report (seed %d)', async (seed) => {
    const { j, loose, me } = await drafts();
    const { data, a, b } = cluster(j, seed);
    const { won, lost } = await together(
      data,
      () => a.reports.create(me, { purpose: 'A', expenseIds: [loose] }),
      () => b.reports.create(me, { purpose: 'B', expenseIds: [loose] }),
    );
    expect([won.length, lost.length]).toEqual([1, 1]);
    const mine = await data.read((r) => r.reports.listByPerson(me));
    const withLine = [];
    for (const rep of mine.filter((x) => ['A', 'B'].includes(x.purpose))) {
      withLine.push((await data.read((r) => r.expenses.listByReport(rep.reportId))).length);
    }
    expect(withLine).toEqual([1]);
  });

  it.each(SEEDS)('one receipt belongs to one expense (seed %d)', async (seed) => {
    const { j, receiptId, me } = await drafts();
    const { data, a, b } = cluster(j, seed);
    const input = (merchant) => ({
      typeId: j.typeId('AIRFARE'),
      expenseDate: '2026-10-10',
      merchant,
      description: 'Flight',
      attendees: null,
      justification: 'Visit',
      amount: '77',
      currency: 'SAR',
      quantity: null,
      tripId: null,
      quickPayId: null,
      costCenter: null,
      taxInvoice: false,
      receiptId,
    });
    const { won } = await together(
      data,
      () => a.expenses.create(me, input('A')),
      () => b.expenses.create(me, input('B')),
    );
    expect(won).toHaveLength(1);
  });
});

describe('jobs, mail and setup', () => {
  it.each(SEEDS)('a job started twice runs once (seed %d)', async (seed) => {
    const { j } = await ready();
    const { data, a, b } = cluster(j, seed);
    const { won } = await together(
      data,
      () => a.jobs.run('sync-coa'),
      () => b.jobs.run('sync-coa'),
    );
    expect(won.map((r) => r.status).sort()).toEqual(['OK', 'SKIPPED']);
  });

  it.each(SEEDS)(
    'two dispatchers send each message once, outside a transaction (seed %d)',
    async (seed) => {
      const { j } = await ready();
      const { data } = cluster(j, seed);
      await data.withTransaction(async (r) => {
        for (const row of await r.notifications.listByStatus('QUEUED', 500)) {
          await r.notifications.update(row.notificationId, { status: 'SENT' });
        }
        for (let i = 0; i < 5; i += 1) {
          await enqueueEmail(r, j.pid('1007'), 'SYNC_FAILED', {
            jobName: `job-${i}`,
            interfaces: ['INT-04'],
            runId: i,
            error: 'x',
            link: 'http://x/integrations',
          });
        }
      });
      const sent = [];
      const transport = {
        name: 'smtp',
        async send(message) {
          expect(data.busy(), 'mail sent inside a transaction').toBe(false);
          await new Promise((resolve) => {
            setTimeout(resolve, 1);
          });
          sent.push(message);
        },
      };
      const dispatcher = () =>
        new NotificationDispatcher({ data, logger: testLogger, transport, teams: null });
      await together(
        data,
        () => dispatcher().dispatchPending(),
        () => dispatcher().dispatchPending(),
      );
      expect(sent).toHaveLength(5);
      expect(await data.read((r) => r.notifications.listByStatus('QUEUED', 50))).toHaveLength(0);
    },
  );

  it.each(SEEDS)('two administrators cannot empty an approval chain (seed %d)', async (seed) => {
    const { j } = await ready();
    const { data, a, b } = cluster(j, seed);
    const chain = await data.read((r) => r.approvalRules.listActive('CEO_CLAIMANT'));
    const off = (services, rule, who) => () =>
      services.setup.updateApprovalRule(
        rule.ruleId,
        {
          ...rule,
          conditionAmountSar: null,
          isAuditStep: rule.isAuditStep === 'Y',
          active: false,
          version: rule.version,
        },
        j.pid(who),
      );
    expect(chain).toHaveLength(2);
    await together(data, off(a, chain[0], '1009'), off(b, chain[1], '1007'));
    expect(
      (await data.read((r) => r.approvalRules.listActive('CEO_CLAIMANT'))).length,
    ).toBeGreaterThan(0);
  });

  it.each(SEEDS)('two administrators grant a role once (seed %d)', async (seed) => {
    const { j } = await ready();
    const { data, a, b } = cluster(j, seed);
    const input = {
      personId: j.pid('1011'),
      roleCode: 'APPROVER_HR',
      businessUnit: null, // NULL is not covered by a unique key on every database
      isBackup: true,
      startDate: '2026-10-18',
      endDate: null,
    };
    const { won } = await together(
      data,
      () => a.setup.createRoleAssignment(input, j.pid('1009')),
      () => b.setup.createRoleAssignment(input, j.pid('1007')),
    );
    expect(won).toHaveLength(1);
  });
});

describe('receipts', () => {
  it('reads the image (QR, OCR) before it asks for a connection', async () => {
    const { j } = await ready();
    const { data } = cluster(j, 1);
    let read = 0;
    let busy = false;
    const services = createExpenseHubServices({
      config: testConfig(),
      data,
      logger: testLogger,
      clock: j.time.clock,
      fusionClient: new MockFusionClient(),
      ocr: {
        name: 'test',
        async recognize() {
          read += 1;
          busy ||= data.busy();
          return '';
        },
        async close() {},
      },
    });
    const image = await sampleReceipt({ zatca: null });
    await services.receipts.upload(j.pid('1011'), {
      buffer: image,
      originalname: 'r.png',
      mimetype: 'image/png',
      size: image.length,
    });
    await services.receipts.close();
    expect(read).toBe(1);
    expect(busy).toBe(false);
  });
});
