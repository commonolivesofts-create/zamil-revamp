import express from 'express';

import { errorHandler } from '../../src/middleware/errorHandler.js';
import { AppError } from '../../src/shared/errors/AppError.js';
import { invalidateDirectory } from '../../src/modules/training-hub/domain/context.js';
import { createTrainingHubRouter } from '../../src/modules/training-hub/trainingHub.routes.js';

/** In-memory TrainingHub store with the same contract as the Oracle one (tests only). */
export function memoryStore(data) {
  const match = (row, where = {}) =>
    Object.entries(where).every(([k, v]) =>
      v === undefined ? true : Array.isArray(v) ? v.includes(row[k]) : (row[k] ?? null) === v,
    );
  const table = (name) => (data[name] ??= []);
  const sorter =
    (orderBy = []) =>
    (a, b) => {
      for (const o of orderBy) {
        const desc = o.startsWith('-');
        const c = desc ? o.slice(1) : o;
        const x = a[c] ?? '';
        const y = b[c] ?? '';
        if (x < y) return desc ? 1 : -1;
        if (x > y) return desc ? -1 : 1;
      }
      return 0;
    };
  let nextId = 1000;
  const store = {
    kind: 'memory',
    async find(name, where, opts) {
      let rows = table(name).filter((r) => match(r, where));
      if (opts?.orderBy) rows = [...rows].sort(sorter(opts.orderBy));
      if (opts?.limit) rows = rows.slice(0, opts.limit);
      return rows.map((r) => ({ ...r }));
    },
    async one(name, where) {
      return (await store.find(name, where, { limit: 1 }))[0];
    },
    async count(name, where) {
      return table(name).filter((r) => match(r, where)).length;
    },
    async insert(name, row) {
      const stored = { id: nextId++, ...row };
      table(name).push(stored);
      return { ...stored };
    },
    async update(name, where, patch) {
      const rows = table(name).filter((r) => match(r, where));
      for (const r of rows) Object.assign(r, patch);
      return rows.length;
    },
    async remove(name, where) {
      const before = table(name).length;
      data[name] = table(name).filter((r) => !match(r, where));
      return before - data[name].length;
    },
    async upsert(name, keys, row) {
      const where = Object.fromEntries(keys.map((k) => [k, row[k]]));
      if (!(await store.update(name, where, row))) await store.insert(name, row);
    },
    async tx(fn) {
      return fn();
    },
    /** Row locks (tests read `data.locks` to check the order of locking). */
    async lock(name, where) {
      (data.locks ??= []).push([name, where]);
    },
    /** People holding each permission (tests set `data.holders: [{ personId, permission }]`). */
    async permissionHolders(keys) {
      return (data.holders ?? []).filter((h) => keys.includes(h.permission));
    },
    async trainingRequestV2IsLive() {
      return !!data.wf2Live;
    },
  };
  return store;
}

/**
 * The TrainingHub router behind fake Zamil middleware. `permissions` are the caller's
 * TRAINING_HUB `RESOURCE:ACTION` keys; HUB:VIEW opens the hub.
 */
export function buildTrainingHubApp({
  data,
  user = { userId: 'u1', employeeNumber: '1001' },
  permissions = ['HUB:VIEW'],
  clock,
}) {
  const store = memoryStore(data);
  invalidateDirectory({ store });
  const authenticate = (req, _res, next) => {
    req.auth = { ...user, csrfToken: 'token-1' };
    next();
  };
  const authorize = (resource, action) => (_req, _res, next) =>
    permissions.includes(`${resource.split('.')[1]}:${action}`)
      ? next()
      : next(new AppError(403, 'FORBIDDEN', 'You do not have permission for this action.'));
  const authorizationService = {
    effectivePermissions: async () =>
      permissions.map((p) => {
        const [resourceCode, actionCode] = p.split(':');
        return { moduleCode: 'TRAINING_HUB', resourceCode, actionCode };
      }),
  };
  const auditService = { recordIndependently: async () => undefined };
  const app = express();
  app.use(express.json());
  app.use(
    '/api/v1/training-hub',
    createTrainingHubRouter({
      store,
      authenticate,
      authorize,
      authorizationService,
      auditService,
      clock,
    }),
  );
  app.use(errorHandler);
  return { app, data, store };
}

export const person = (personId, extra = {}) => ({
  personId,
  personNumber: String(1000 + personId),
  fullName: `Person ${personId}`,
  email: null,
  activeFlag: true,
  jobName: null,
  departmentName: null,
  buCode: null,
  supervisorPersonId: null,
  syncedAt: null,
  ...extra,
});
