import { runWithRequestSignal } from '../../../shared/utils/requestContext.js';
import { EhError } from '../expenseHub.errors.js';
import { enqueueEmail } from '../notifications/outbox.js';
import { PERMISSIONS } from '../shared/index.js';
import { jobByName } from './registry.js';

export const STALE_RUNNING_MS = 2 * 60 * 60 * 1000;

export class JobRunner {
  deps;
  constructor(deps) {
    this.deps = deps;
  }

  /** The simulated Fusion holds demo people and amounts: they must not reach the real tables. */
  refuses(job) {
    return Boolean(job.imports && this.deps.importsOff);
  }

  async run(name) {
    const job = jobByName(name);
    if (!job) throw new EhError('NOT_FOUND', `Unknown job ${name}`);
    if (this.refuses(job)) {
      throw new EhError(
        'INVALID_STATE',
        'Imports are off: this server keeps its data in the database, but Oracle Fusion is simulated.',
      );
    }
    const { data, clock, logger } = this.deps;
    const startedAt = clock();

    // Claim the run (or record a skip) atomically.
    const claim = await data.withTransaction(async (r) => {
      // Without this two instances could both see "nothing running" and start the same job.
      await r.locks.acquire(`JOB:${job.name}`);
      const last = await r.jobRuns.latest(job.name);
      const busy =
        last?.status === 'RUNNING' &&
        startedAt.getTime() - Date.parse(last.startedAt) < STALE_RUNNING_MS;
      return r.jobRuns.insert({
        jobName: job.name,
        startedAt: startedAt.toISOString(),
        endedAt: busy ? startedAt.toISOString() : null,
        status: busy ? 'SKIPPED' : 'RUNNING',
        rowsRead: null,
        rowsChanged: null,
        errorText: busy ? `Run ${last.runId} is still running` : null,
      });
    });
    if (claim.status === 'SKIPPED') {
      logger.warn({ job: job.name }, 'job skipped: previous run still running');
      return claim;
    }

    try {
      const { data: d, fusion, clock: c, logger: l, files, appBaseUrl } = this.deps;
      // A job started from the browser is not cancelled when that browser disconnects.
      const result = await runWithRequestSignal(undefined, () =>
        job.run({ data: d, fusion, clock: c, logger: l, files, appBaseUrl }),
      );
      const done = await data.withTransaction((r) =>
        r.jobRuns.update(claim.runId, {
          status: 'OK',
          endedAt: clock().toISOString(),
          rowsRead: result.rowsRead,
          rowsChanged: result.rowsChanged,
        }),
      );
      logger.info({ job: job.name, ...result }, 'job finished');
      return done;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger.error({ job: job.name, err }, 'job failed');
      return data.withTransaction(async (r) => {
        const failed = await r.jobRuns.update(claim.runId, {
          status: 'ERROR',
          endedAt: clock().toISOString(),
          errorText: message.slice(0, 4000),
        });
        await this.notifyFailure(r, job.name, job.interfaces, failed.runId, message);
        return failed;
      });
    }
  }

  /** INTEGRATION §2.4: whoever sends claims to Payables is told about a failed interface. */
  async notifyFailure(r, jobName, interfaces, runId, error) {
    const holders = await r.onConnection((connection) =>
      this.deps.permissionHolders([PERMISSIONS.PAYABLES_MANAGE], { connection }),
    );
    for (const { employeeNumber } of holders) {
      // An account may outlive the employment: only active employees get the error details.
      const employee = await r.employees.getByPersonNumber(employeeNumber);
      if (employee?.active !== 'Y') continue;
      await enqueueEmail(r, employee.personId, 'SYNC_FAILED', {
        jobName,
        interfaces,
        runId,
        error: error.slice(0, 500),
        link: `${this.deps.appBaseUrl}/integrations`,
      });
    }
  }
}
