// Implements: API §10 admin — integration monitor (Adm, Fin), log view (Adm), on-demand sync
// (Adm), setup history (Adm). FR-SET-03 (log view phase 1; retry UI phase 2), FR-SET-05.
import { PERMISSIONS, JOB_NAMES } from '../shared/index.js';
import { integrationLogQuerySchema, setupHistoryQuerySchema } from '../validation/schemas.js';
import { Router } from 'express';
import Joi from 'joi';
import { createRateLimiter } from '../../../middleware/rateLimit.js';
import { sendSuccess } from '../../../shared/responses/apiResponse.js';
import { oneOf, schema } from '../validation/request.js';
import { authOf, can, requirePermission } from '../auth/rbac.js';
import { publicErrorText } from '../expenseHub.errors.js';
import { JOBS } from '../jobs/registry.js';
import { formatSchedule, nextRun } from '../jobs/scheduler.js';

/** INTEGRATION §1. INT-02/03 share INT-01's report. */
const INTERFACES = [
  { code: 'INT-01', direction: 'IN', jobName: 'sync-hcm', logAs: 'INT-01', milestone: null },
  { code: 'INT-02', direction: 'IN', jobName: 'sync-hcm', logAs: 'INT-01', milestone: null },
  { code: 'INT-03', direction: 'IN', jobName: 'sync-hcm', logAs: 'INT-01', milestone: null },
  { code: 'INT-04', direction: 'IN', jobName: 'sync-coa', logAs: 'INT-04', milestone: null },
  {
    code: 'INT-05a',
    direction: 'IN',
    jobName: 'sync-trips-quickpays',
    logAs: 'INT-05a',
    milestone: null,
  },
  {
    code: 'INT-05b',
    direction: 'IN',
    jobName: 'sync-trips-quickpays',
    logAs: 'INT-05b',
    milestone: null,
  },
  { code: 'INT-06', direction: 'IN', jobName: 'sync-rates', logAs: 'INT-06', milestone: null },
  { code: 'INT-07', direction: 'IN', jobName: 'sync-hcm', logAs: 'INT-07', milestone: null },
  { code: 'INT-08', direction: 'OUT', jobName: 'send-invoices', logAs: 'INT-08', milestone: null },
  {
    code: 'INT-09',
    direction: 'IN',
    jobName: 'poll-invoice-status',
    logAs: 'INT-09',
    milestone: null,
  },
];

export function jobRunDto(run) {
  return {
    runId: run.runId,
    jobName: run.jobName,
    startedAt: run.startedAt,
    endedAt: run.endedAt,
    status: run.status,
    rowsRead: run.rowsRead,
    rowsChanged: run.rowsChanged,
    errorText: publicErrorText(run.errorText),
    durationMs: run.endedAt ? Date.parse(run.endedAt) - Date.parse(run.startedAt) : null,
  };
}

function logDto(row) {
  return {
    logId: row.logId,
    interface: row.interface,
    direction: row.direction,
    refType: row.refType,
    refId: row.refId,
    httpMethod: row.httpMethod,
    url: row.url,
    httpStatus: row.httpStatus,
    status: row.status,
    retries: row.retries,
    durationMs: row.durationMs,
    at: row.at,
    request: row.request,
    response: row.response,
  };
}

const jobParam = schema(Joi.object({ jobName: oneOf(JOB_NAMES).required() }));

export function adminRoutes(deps) {
  const { config, data, jobs, clock } = deps;
  const router = Router();
  const runLimit = createRateLimiter(deps.runRateLimit ?? { max: 10, windowMs: 60_000 });
  const viewer = requirePermission(PERMISSIONS.SETUP_VIEW);
  // Somebody who may change the setup reads the log too, as the client offers it.
  const logReader = requirePermission(PERMISSIONS.SETUP_VIEW, PERMISSIONS.SETUP_MANAGE);
  const runner = requirePermission(PERMISSIONS.INTEGRATIONS_RUN);

  router.get(
    '/admin/integrations',
    requirePermission(PERMISSIONS.INTEGRATIONS_VIEW),
    async (req, res) => {
      const now = clock();
      const [runs, calls] = await data.read(async (r) => [
        await r.jobRuns.listLatest(),
        await r.integrationLog.listLatest(),
      ]);
      sendSuccess(res, {
        fusionMode: config.fusion.mode,
        canRun: can(authOf(req), PERMISSIONS.INTEGRATIONS_RUN),
        jobs: JOBS.map((job) => {
          const own = runs.filter((run) => run.jobName === job.name);
          const last = own.at(-1);
          const lastOk = own.find((run) => run.status === 'OK');
          return {
            jobName: job.name,
            interfaces: job.interfaces,
            dailyAt: formatSchedule(job),
            importsOff: jobs.refuses(job),
            nextRunAt:
              deps.scheduleEnabled && !jobs.refuses(job) ? nextRun(job, now).toISOString() : null,
            lastRun: last ? jobRunDto(last) : null,
            lastSuccessAt: lastOk?.endedAt ?? null,
          };
        }),
        interfaces: INTERFACES.map((i) => {
          const last = calls.find((call) => call.interface === i.logAs);
          return {
            interface: i.code,
            direction: i.direction,
            jobName: i.jobName,
            milestone: i.milestone,
            lastAt: last?.at ?? null,
            lastStatus: last?.status ?? null,
            lastError: last?.status === 'ERROR' ? last.response : null,
          };
        }),
      });
    },
  );

  router.get('/admin/integrations/log', logReader, async (req, res) => {
    const query = integrationLogQuerySchema.parse(req.query);
    const rows = await data.read((r) =>
      r.integrationLog.list({
        interface: query.interface,
        status: query.status,
        limit: query.limit ?? 100,
      }),
    );
    sendSuccess(res, { items: rows.map(logDto) });
  });

  router.post('/admin/jobs/:jobName/run', runner, runLimit, async (req, res) => {
    const { jobName } = jobParam.parse(req.params);
    req.log.info({ jobName, by: authOf(req).personId }, 'job run on demand');
    const run = await jobs.run(jobName);
    sendSuccess(res, { run: jobRunDto(run) });
  });

  router.get('/admin/setup-history', viewer, async (req, res) => {
    const query = setupHistoryQuerySchema.parse(req.query);
    const items = await data.read(async (r) => {
      const rows = await r.setupHistory.list({ tableName: query.table, limit: query.limit ?? 100 });
      const names = new Map();
      const out = [];
      for (const row of rows) {
        if (row.actorId !== null && !names.has(row.actorId)) {
          names.set(
            row.actorId,
            (await r.employees.get(row.actorId))?.fullName ?? `Person ${row.actorId}`,
          );
        }
        out.push({
          id: row.id,
          tableName: row.tableName,
          rowKey: row.rowKey,
          at: row.at,
          actor:
            row.actorId === null
              ? null
              : { personId: row.actorId, fullName: names.get(row.actorId) },
          oldJson: row.oldJson,
          newJson: row.newJson,
        });
      }
      return out;
    });
    sendSuccess(res, { items });
  });

  return router;
}
