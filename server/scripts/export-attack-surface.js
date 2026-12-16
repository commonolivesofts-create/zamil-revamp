import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Router } from 'express';
import { createApp } from '../src/app.js';
import { config } from '../src/config/index.js';
import { loadOpenApiSpec } from '../src/routes/docs.routes.js';

const ROOT_DIR = join(import.meta.dirname, '../..');
export const INVENTORY_DOC_PATH = join(ROOT_DIR, 'docs/ATTACK-SURFACE-INVENTORY.md');

const HTTP_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD']);

function joinPaths(base, segment) {
  const cleanBase = base === '/' ? '' : base.replace(/\/+$/, '');
  const cleanSeg = segment === '/' ? '' : segment.startsWith('/') ? segment : `/${segment}`;
  const combined = `${cleanBase}${cleanSeg}` || '/';
  return combined.replace(/\/{2,}/g, '/');
}

function walkStack(stack, prefixMap, prefix = '', out = []) {
  for (const layer of stack ?? []) {
    if (layer.route) {
      const routePaths = Array.isArray(layer.route.path) ? layer.route.path : [layer.route.path];
      const methods = Object.keys(layer.route.methods ?? {})
        .map((m) => m.toUpperCase())
        .filter((m) => HTTP_METHODS.has(m));
      for (const routePath of routePaths) {
        const fullPath = joinPaths(prefix, String(routePath));
        for (const method of methods) {
          out.push({ method, path: fullPath });
        }
      }
    } else if (layer.handle?.stack) {
      const mount = prefixMap.get(layer.handle) ?? '';
      const nextPrefix = mount ? joinPaths(prefix, mount) : prefix;
      walkStack(layer.handle.stack, prefixMap, nextPrefix, out);
    }
  }
  return out;
}

function toOpenApiPath(expressPath) {
  return expressPath.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
}

/**
 * Collects all mounted HTTP entry points from the Express app and cross-references OpenAPI 3.1.
 */
export function collectAttackSurface() {
  const appConfig = {
    ...config,
    apiDocs: { ...config.apiDocs, enabled: true },
  };
  const noopDb = {
    withConnection: async () => {
      throw new Error('Not connected');
    },
    withTransaction: async () => {
      throw new Error('Not connected');
    },
  };

  // Express 5 stores router mount paths inside closure matchers; record router.use(path, fn)
  // mounts during createApp() without modifying production code.
  const prefixMap = new WeakMap();
  const routerProto = Object.getPrototypeOf(Object.getPrototypeOf(Router()));
  const originalUse = routerProto.use;
  routerProto.use = function trackedUse(first, ...rest) {
    if (typeof first === 'string' && first !== '/') {
      for (const fn of rest) {
        if (typeof fn === 'function' && fn.stack) prefixMap.set(fn, first);
      }
    }
    return originalUse.call(this, first, ...rest);
  };

  let app;
  try {
    app = createApp(appConfig, {
      checkReadiness: async () => ({ low: true, high: true }),
      api: { db: noopDb, wf2EmailsInBackground: false },
    });
  } finally {
    routerProto.use = originalUse;
  }

  const routerStack = app.router?.stack ?? app._router?.stack ?? [];
  const rawRoutes = walkStack(routerStack, prefixMap);
  const spec = loadOpenApiSpec();

  const seen = new Set();
  const routes = [];
  for (const { method, path } of rawRoutes) {
    if (method === 'OPTIONS' || method === 'HEAD') continue;
    const normalizedPath = toOpenApiPath(path);
    const key = `${method} ${normalizedPath}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const openApiOp = spec.paths?.[normalizedPath]?.[method.toLowerCase()];
    const documented = Boolean(openApiOp);
    const hasSecurity = Boolean(openApiOp?.security?.length);
    const mutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);

    routes.push({
      method,
      path: normalizedPath,
      documented,
      auth: documented ? (hasSecurity ? 'Session' : 'Public') : 'Check Router',
      mutating,
    });
  }

  routes.sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method));
  return {
    total: routes.length,
    documentedCount: routes.filter((r) => r.documented).length,
    publicCount: routes.filter((r) => r.auth === 'Public').length,
    mutatingCount: routes.filter((r) => r.mutating).length,
    routes,
  };
}

export function renderAttackSurfaceMarkdown(inventory) {
  const lines = [
    '# Attack Surface Inventory',
    '',
    'Auto-generated from the mounted Express application (`server/src/app.js`) and OpenAPI 3.1 specification (`server/docs/openapi/openapi.yaml`).',
    '',
    `- **Total HTTP Entry Points:** ${inventory.total}`,
    `- **OpenAPI Documented:** ${inventory.documentedCount}`,
    `- **Explicitly Public (Unauthenticated in OpenAPI):** ${inventory.publicCount}`,
    `- **State-Changing (POST/PUT/PATCH/DELETE):** ${inventory.mutatingCount}`,
    '',
    '## Sibling & Frontend Surfaces',
    '',
    '| Surface | Location | Notes |',
    '|---|---|---|',
    '| Zamil Web SPA | `client/` | React 19 + Vite SPA; consumes `/api/v1/*` |',
    '| ExpenseHub | `expensehub/` | Separate app & API surface |',
    '| TrainingHub | `traininghub/` | Separate origin; calls `/api/v1/auth/csrf` and `/api/v1/workflow-v2/hubs/{formCode}` (TRAINING_REQUEST) |',
    '| Attendance | `attendance/`, `zamil-attendance/` | Legacy/companion attendance modules |',
    '',
    '## Backend HTTP Entry Points',
    '',
    '| Method | Path | Auth (OpenAPI) | Documented | Mutating |',
    '|---|---|---|---|---|',
  ];

  for (const r of inventory.routes) {
    lines.push(
      `| \`${r.method}\` | \`${r.path}\` | ${r.auth} | ${r.documented ? 'Yes' : 'No'} | ${r.mutating ? 'Yes' : 'No'} |`,
    );
  }
  lines.push('');
  return lines.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const inventory = collectAttackSurface();
  const markdown = renderAttackSurfaceMarkdown(inventory);
  if (process.argv.includes('--write')) {
    writeFileSync(INVENTORY_DOC_PATH, markdown, 'utf8');
    console.log(
      `Wrote ${INVENTORY_DOC_PATH} (${inventory.total} entry points, ${inventory.documentedCount} documented).`,
    );
  } else {
    console.log(
      `Attack surface: ${inventory.total} entry points (${inventory.documentedCount} documented, ${inventory.publicCount} public, ${inventory.mutatingCount} mutating). Pass --write to update docs/ATTACK-SURFACE-INVENTORY.md.`,
    );
  }
}
