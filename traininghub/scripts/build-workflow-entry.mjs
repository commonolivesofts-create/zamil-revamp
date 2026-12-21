// Builds TrainingHub's Workflow Manager V2 entry as one plain-JS ES module that the main Zamil
// server imports (server/src/modules/workflow-manager-v2/integration/hubs/), so production runs
// no TypeScript there. Hub code (apps/api, @traininghub/shared, packages/hub-kit) is bundled;
// npm dependencies stay external and resolve from traininghub/node_modules at run time.
//   npm run build:workflow   ->  apps/api/dist/workflow-v2.mjs
import { build } from 'esbuild';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const BUNDLED = /^(@traininghub\/|@zamil\/hub-kit\/)/;

await build({
  entryPoints: [path.join(root, 'apps/api/src/domain/workflow-v2.ts')],
  outfile: path.join(root, 'apps/api/dist/workflow-v2.mjs'),
  tsconfig: path.join(root, 'apps/api/tsconfig.json'),
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  sourcemap: true,
  legalComments: 'none',
  logLevel: 'info',
  plugins: [
    {
      name: 'npm-dependencies-external',
      setup(b) {
        b.onResolve({ filter: /^[^./]/ }, (args) =>
          BUNDLED.test(args.path) || path.isAbsolute(args.path)
            ? undefined
            : { path: args.path, external: true },
        );
      },
    },
  ],
});
