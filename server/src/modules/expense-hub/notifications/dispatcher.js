import { renderTemplate } from './templates.js';

export const MAX_ATTEMPTS = 5;

/** A message claimed by an instance that crashed is sent again after this. */
const SEND_CLAIM_MS = 15 * 60_000;

/** OQ-26 A: which e-mails are also posted to the Finance Teams channel (once per event). */
const CHANNEL_TEMPLATES = new Set(['SYNC_FAILED']);

export class NotificationDispatcher {
  deps;
  running = false;
  timer;

  constructor(deps) {
    this.deps = deps;
  }

  get transportName() {
    return this.deps.transport.name;
  }

  start(intervalMs = 60_000) {
    this.timer = setInterval(() => {
      void this.dispatchPending().catch((err) =>
        this.deps.logger.error({ err }, 'notification dispatch crashed'),
      );
    }, intervalMs);
    this.timer.unref();
    return this;
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Sends up to `limit` queued messages, oldest first. Re-entrant calls are skipped. */
  async dispatchPending(limit = 50) {
    const result = { sent: 0, failed: 0, retrying: 0 };
    if (this.running) return result;
    this.running = true;
    try {
      const queued = await this.deps.data.read((r) =>
        r.notifications.listByStatus('QUEUED', limit),
      );
      const posted = new Set();
      for (const row of queued) {
        const outcome = await this.deliver(row);
        if (outcome === 'skipped') continue;
        result[outcome]++;
        if (outcome === 'sent') await this.postToChannel(row, posted);
      }
      if (queued.length) this.deps.logger.info({ ...result }, 'notifications dispatched');
      return result;
    } finally {
      this.running = false;
    }
  }

  /**
   * Sends one message. It is claimed first, so two instances never send the same one, and the
   * claim is given back with the result. No database connection is held while it goes out.
   */
  async deliver({ notificationId }) {
    const { data, transport, teams } = this.deps;
    const lock = `NOTIFICATION:${notificationId}`;
    const claimed = await data.withTransaction(async (r) => {
      const row = await r.notifications.getForUpdate(notificationId);
      if (row?.status !== 'QUEUED') return null;
      const claim = await r.locks.claim(lock, SEND_CLAIM_MS);
      return claim && { claim, row, person: await r.employees.get(row.recipientId) };
    });
    if (!claimed) return 'skipped';

    const { claim, row, person } = claimed;
    const finish = (patch) =>
      data.withTransaction(async (r) => {
        await r.notifications.update(notificationId, patch);
        await r.locks.release(lock, claim);
      });

    const toChannel = row.channel === 'TEAMS';
    if (toChannel && !teams) {
      await finish({ status: 'FAILED', errorText: 'No Teams webhook is configured' });
      return 'failed';
    }
    if (!toChannel && row.channel !== 'EMAIL') {
      await finish({ status: 'FAILED', errorText: `${row.channel} is phase 2 (OQ-27)` });
      return 'failed';
    }
    if (!toChannel && !person?.email) {
      await finish({ status: 'FAILED', errorText: 'No email address in Oracle HCM' });
      return 'failed';
    }
    const attempts = row.attempts + 1;
    try {
      if (toChannel) {
        const { subject, text, action } = renderTemplate(row.templateCode, row.payload, null);
        await teams.post({ title: subject, text, url: action?.url ?? null });
      } else {
        await transport.send({
          templateCode: row.templateCode,
          to: { name: person.fullName, email: person.email },
          ...renderTemplate(row.templateCode, row.payload, person.fullName),
        });
      }
    } catch (err) {
      const failed = attempts >= MAX_ATTEMPTS;
      await finish({
        attempts,
        status: failed ? 'FAILED' : 'QUEUED',
        errorText: (err instanceof Error ? err.message : String(err)).slice(0, 1000),
      });
      this.deps.logger.warn({ notificationId, attempts }, 'notification not sent');
      return failed ? 'failed' : 'retrying';
    }
    await finish({
      status: 'SENT',
      attempts,
      sentAt: new Date().toISOString(),
      errorText: null,
    });
    return 'sent';
  }

  /** OQ-26 A: one Finance channel post per event (several recipients share one event). */
  async postToChannel(row, posted) {
    const teams = this.deps.teams;
    if (!teams || !CHANNEL_TEMPLATES.has(row.templateCode)) return;
    const p = row.payload;
    const key = `${row.templateCode}:${String(p.runId ?? p.reportNumber ?? row.notificationId)}`;
    if (posted.has(key)) return;
    posted.add(key);
    const rendered = renderTemplate(row.templateCode, row.payload, 'Finance team');
    try {
      await teams.post({
        title: rendered.subject,
        text: rendered.text.split('\n').slice(2).join('\n'),
        url: rendered.action?.url ?? null,
      });
    } catch (err) {
      this.deps.logger.warn({ err, template: row.templateCode }, 'Teams channel post failed');
    }
  }
}
