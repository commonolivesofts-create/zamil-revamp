import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { listEffectivePermissions } from '../../../access-control/authorization.repository.js';
import { AppError } from '../../../../shared/errors/AppError.js';

/** Repo root: hubs live beside server/ (traininghub/, expensehub/, attendance/). */
const REPO_ROOT = new URL('../../../../../../', import.meta.url);

/** The Fusion person number of an active Zamil account; hubs map users by it. */
export async function employeeNumberOf(connection, userId) {
  const { rows } = await connection.execute(
    `SELECT employee_number FROM xx_zrv_users
       WHERE user_id = :userId AND account_status = 'ACTIVE'`,
    { userId },
  );
  if (rows.length !== 1 || !rows[0][0]) {
    throw new AppError(403, 'FORBIDDEN', 'An active Zamil employee account is required.');
  }
  return String(rows[0][0]);
}

/**
 * The user's function permissions in one hub module (Security Administration), as the hub's own
 * keys (`TRAINING_HUB.REQUESTS:VIEW`). The hub applies them exactly as its own pages would.
 */
export async function hubPermissionsOf(
  connection,
  userId,
  moduleCode,
  list = listEffectivePermissions,
) {
  return (await list(connection, userId))
    .filter((p) => p.moduleCode === moduleCode)
    .map((p) => `${moduleCode}.${p.resourceCode}:${p.actionCode}`);
}

/**
 * Loads a hub's Workflow Manager V2 entry: the plain-JS bundle the hub builds
 * (`npm run build:workflow` in the hub → apps/api/dist/<entry>.mjs), so the main server runs no
 * TypeScript in production. In development and test only, a hub without the bundle is loaded from
 * its TypeScript source through the hub's own tsx (development convenience only).
 *
 * The bundle keeps the hub's npm dependencies external; they resolve from the hub's node_modules.
 * The module is loaded once: restart the main server after redeploying a hub's bundle.
 */
const TS_FALLBACK_ENVIRONMENTS = new Set(['development', 'test']);

export function createHubEntryLoader({
  hubDir,
  entry,
  source,
  root = REPO_ROOT,
  env = process.env,
  exists = (url) => existsSync(fileURLToPath(url)),
  importModule = (url) => import(url),
}) {
  const hubRoot = new URL(`${hubDir}/`, root);
  const bundle = new URL(`apps/api/dist/${entry}.mjs`, hubRoot);
  let loading;

  async function load() {
    if (exists(bundle)) return importModule(bundle.href);
    // Allow-list, not deny-list (secure defaults): uat and production must run the reviewed,
    // built bundle, never compile hub TypeScript on the fly.
    if (!TS_FALLBACK_ENVIRONMENTS.has(env.NODE_ENV)) {
      throw new Error(
        `The ${hubDir} workflow entry is not built: run "npm run build:workflow" in ${hubDir}/ before deploying.`,
      );
    }
    const requireHub = createRequire(new URL('package.json', hubRoot));
    const { tsImport } = await importModule(pathToFileURL(requireHub.resolve('tsx/esm/api')).href);
    return tsImport(new URL(source, hubRoot).href, import.meta.url);
  }

  return () => {
    loading ??= load().catch((error) => {
      loading = undefined;
      throw error;
    });
    return loading;
  };
}
