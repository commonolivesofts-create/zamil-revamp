// TRD §7 notification-dispatch and the FR-NTF-01 adapters (outbox, SMTP, Teams channel).
import { describe, expect, it } from './support/spec.js';
import { seededApp, testLogger as logger } from './support/test-utils.js';
import { journey } from './support/workflow.js';
import {
  MAX_ATTEMPTS,
  NotificationDispatcher,
} from '../../src/modules/expense-hub/notifications/dispatcher.js';
import { enqueueEmail } from '../../src/modules/expense-hub/notifications/outbox.js';
import {
  OutboxTransport,
  MailTransport,
  TeamsWebhookNotifier,
} from '../../src/modules/expense-hub/notifications/transports.js';

class Capture {
  name = 'smtp';
  external = true;
  sent = [];
  failTimes = 0;
  async send(message) {
    if (this.failTimes > 0) {
      this.failTimes--;
      throw new Error('SMTP 451 try again later');
    }
    this.sent.push(message);
  }
}

async function setup(transport = new Capture(), teams = null) {
  const ctx = await seededApp();
  const people = await ctx.data.read((r) => r.employees.list());
  const pid = (n) => people.find((p) => p.personNumber === n).personId;
  const dispatcher = new NotificationDispatcher({
    data: ctx.data,
    logger,
    transport,
    teams: teams ? { post: async (p) => void teams.push(p) } : null,
  });
  const rows = () => ctx.data.read((r) => r.notifications.listRecent(50));
  return { ...ctx, pid, dispatcher, rows };
}

const claim = {
  reportNumber: 'EH-IPP-2026-000009',
  purpose: 'Jubail visit',
  claimantName: 'Ahmed Al-Subaie',
  total: 'SAR 500.00',
  actorName: null,
  comment: 'PAY-2026-000123',
  link: 'http://localhost:7386/reports/9',
};

describe('notification dispatch (TRD §7)', () => {
  it('sends queued emails rendered from their template, then marks them SENT', async () => {
    const transport = new Capture();
    const t = await setup(transport);
    await t.data.withTransaction((r) => enqueueEmail(r, t.pid('1011'), 'REPORT_PAID', claim));
    expect(await t.dispatcher.dispatchPending()).toEqual({ sent: 1, failed: 0, retrying: 0 });
    expect(transport.sent[0]).toMatchObject({
      templateCode: 'REPORT_PAID',
      to: { name: 'Ahmed Al-Subaie', email: 'ahmed.alsubaie@zpi-demo.test' },
      subject: 'Paid: EH-IPP-2026-000009 (SAR 500.00)',
      action: { label: 'Open the report', url: claim.link },
    });
    expect(transport.sent[0].text).toContain('Payment reference: PAY-2026-000123');
    expect((await t.rows())[0]).toMatchObject({ status: 'SENT', attempts: 1, errorText: null });
    expect(await t.dispatcher.dispatchPending()).toEqual({ sent: 0, failed: 0, retrying: 0 });
  });

  it('retries a failing send and gives up after the last attempt', async () => {
    const transport = new Capture();
    transport.failTimes = 99;
    const t = await setup(transport);
    await t.data.withTransaction((r) => enqueueEmail(r, t.pid('1011'), 'REPORT_PAID', claim));
    for (let i = 1; i < MAX_ATTEMPTS; i++) {
      expect(await t.dispatcher.dispatchPending()).toEqual({ sent: 0, failed: 0, retrying: 1 });
    }
    expect(await t.dispatcher.dispatchPending()).toEqual({ sent: 0, failed: 1, retrying: 0 });
    expect((await t.rows())[0]).toMatchObject({
      status: 'FAILED',
      attempts: MAX_ATTEMPTS,
      errorText: 'SMTP 451 try again later',
    });
  });

  it('fails a message for someone without an email address in HCM', async () => {
    const t = await setup();
    await t.data.withTransaction(async (r) => {
      const e = await r.employees.get(t.pid('1012'));
      await r.employees.upsert({ ...e, email: null });
      await enqueueEmail(r, e.personId, 'REPORT_PAID', claim);
    });
    expect(await t.dispatcher.dispatchPending()).toMatchObject({ failed: 1 });
    expect((await t.rows())[0].errorText).toBe('No email address in Oracle HCM');
  });

  it('keeps the outbox readable (D-33): nothing leaves the server', async () => {
    const t = await setup(new OutboxTransport(logger));
    await t.data.withTransaction((r) => enqueueEmail(r, t.pid('1011'), 'REPORT_PAID', claim));
    expect(await t.dispatcher.dispatchPending()).toMatchObject({ sent: 1 });
    expect((await t.rows())[0].payload.link).toBe(claim.link);
  });

  it('posts a Finance event to the Teams channel once, however many people are emailed (OQ-26 A)', async () => {
    const posts = [];
    const t = await setup(new Capture(), posts);
    const failure = {
      jobName: 'sync-hcm',
      interfaces: ['INT-01'],
      runId: 7,
      error: 'HTTP 503',
      link: 'http://x/admin/integrations',
    };
    await t.data.withTransaction(async (r) => {
      await enqueueEmail(r, t.pid('1009'), 'SYNC_FAILED', failure);
      await enqueueEmail(r, t.pid('1007'), 'SYNC_FAILED', failure);
      await enqueueEmail(r, t.pid('1011'), 'REPORT_PAID', claim); // not a channel event
    });
    expect(await t.dispatcher.dispatchPending()).toMatchObject({ sent: 3 });
    expect(posts).toEqual([
      expect.objectContaining({
        title: 'Oracle Fusion sync failed: sync-hcm',
        url: 'http://x/admin/integrations',
      }),
    ]);
  });
});

describe('claims ready to pay on the Teams channel (OQ-26 A)', () => {
  const webhook = { notify: { transport: 'outbox', teamsWebhookUrl: 'https://teams.test/hook' } };
  const dispatcherOf = (j, teams, transport = new Capture()) => ({
    transport,
    dispatcher: new NotificationDispatcher({ data: j.data, logger, transport, teams }),
  });
  const rowsOf = (j) => j.data.read((r) => r.notifications.listRecent(50));

  it('posts an approved claim once, and e-mails nobody', async () => {
    const j = await journey(undefined, { config: webhook });
    const report = await j.ready('500');
    const posts = [];
    const { dispatcher, transport } = dispatcherOf(j, { post: async (p) => void posts.push(p) });
    expect(await dispatcher.dispatchPending()).toEqual({ sent: 1, failed: 0, retrying: 0 });
    expect(await dispatcher.dispatchPending()).toEqual({ sent: 0, failed: 0, retrying: 0 });
    expect(posts).toEqual([
      {
        title: `Approved: ${report.reportNumber} (SAR 500.00)`,
        text: 'Ready for payment in ExpenseHub.',
        url: `http://localhost:7386/reports/${report.reportId}`,
      },
    ]);
    expect(transport.sent).toEqual([]);
  });

  it('is tried again while Teams does not answer', async () => {
    const j = await journey(undefined, { config: webhook });
    await j.ready('500');
    const down = dispatcherOf(j, { post: async () => Promise.reject(new Error('HTTP 503')) });
    expect(await down.dispatcher.dispatchPending()).toMatchObject({ retrying: 1 });
    expect((await rowsOf(j))[0]).toMatchObject({ status: 'QUEUED', errorText: 'HTTP 503' });
  });

  it('queues nothing without a webhook', async () => {
    const j = await journey();
    await j.ready('500');
    expect(await rowsOf(j)).toEqual([]);
  });
});

describe('adapters', () => {
  it('mail goes through the main Office 365 delivery, with an action link and escaped HTML', async () => {
    const sent = [];
    const mail = new MailTransport({ deliverWorkflowMessage: async (m) => sent.push(m) });
    await mail.send({
      templateCode: 'REPORT_PAID',
      to: { name: 'Ahmed Al-Subaie', email: 'ahmed@zpi-demo.test' },
      subject: 'Paid: EH-1',
      text: 'Hello Ahmed,\n\nYour report <EH-1> is paid.',
      action: { label: 'Open the report', url: 'http://x/reports/1' },
    });
    expect(sent[0]).toMatchObject({ to: 'ahmed@zpi-demo.test', subject: 'Paid: EH-1' });
    expect(sent[0].text).toContain('Open the report: http://x/reports/1');
    expect(sent[0].html).toContain('&lt;EH-1&gt;');
    expect(sent[0].html).toContain('href="http://x/reports/1"');
  });

  it('Teams posts an Adaptive Card to the Workflows webhook', async () => {
    const calls = [];
    const fake = async (url, init) => {
      calls.push({ url, body: JSON.parse(String(init.body)) });
      return new Response(null, { status: 202 });
    };
    await new TeamsWebhookNotifier('https://example.test/hook', fake).post({
      title: 'T',
      text: 'Body',
      url: 'http://x',
    });
    expect(calls[0].url).toBe('https://example.test/hook');
    expect(JSON.stringify(calls[0].body)).toContain('application/vnd.microsoft.card.adaptive');
    const failing = async () => new Response(null, { status: 500 });
    await expect(
      new TeamsWebhookNotifier('https://example.test/hook', failing).post({
        title: 'T',
        text: 'B',
        url: null,
      }),
    ).rejects.toThrow(/HTTP 500/);
  });
});
