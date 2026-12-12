// Copies the main Zamil client's design assets into apps/web/public (git-ignored), so the
// attendance app renders with exactly the same Orvexa CSS, icons and theme bootstrap.
// ../client stays the single source of truth; run automatically before dev and build.
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const clientRoot = path.resolve(root, '..', 'client');
const target = path.join(root, 'apps', 'web', 'public');

const items = [
  ['public/orvexa/assets/css', 'orvexa/assets/css'],
  ['src/styles/command-center-theme', 'orvexa/assets/css'],
  ['scripts/vendor/lucide.min.js', 'orvexa/assets/vendor/lucide.min.js'],
  ['public/theme-init.js', 'theme-init.js'],
  ['public/favicon.svg', 'favicon.svg'],
];

if (!existsSync(path.join(clientRoot, 'public'))) {
  console.error(`[sync-orvexa] ${clientRoot} not found; the attendance UI needs the main client.`);
  process.exit(1);
}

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
console.log('[sync-orvexa] Copied Orvexa CSS, Lucide icons and theme-init.js from ../client.');
