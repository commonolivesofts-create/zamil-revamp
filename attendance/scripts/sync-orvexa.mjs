// Copies the main Zamil client's theme bootstrap and favicon into apps/web/public (git-ignored).
// The theme CSS is imported from ../client by src/styles and the icons are a generated subset
// (scripts/build-icon-subset.mjs), so both are bundled. Runs automatically before dev and build.
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const clientRoot = path.resolve(root, '..', 'client');
const target = path.join(root, 'apps', 'web', 'public');

const items = [
  ['public/theme-init.js', 'theme-init.js'],
  ['public/favicon.svg', 'favicon.svg'],
];

if (!existsSync(path.join(clientRoot, 'public'))) {
  console.error(`[sync-orvexa] ${clientRoot} not found; the attendance UI needs the main client.`);
  process.exit(1);
}

// Remove the stylesheets and Lucide bundle that earlier versions copied here.
rmSync(path.join(target, 'orvexa'), { recursive: true, force: true });
for (const [from, to] of items) {
  const src = path.join(clientRoot, from);
  if (!existsSync(src)) {
    console.error(`[sync-orvexa] Missing ${src}`);
    process.exit(1);
  }
  const dest = path.join(target, to);
  mkdirSync(path.dirname(dest), { recursive: true });
  cpSync(src, dest, { recursive: true });
}
console.log('[sync-orvexa] Copied theme-init.js and favicon.svg from ../client.');
