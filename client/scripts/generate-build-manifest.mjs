import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const DIST_DIR = join(import.meta.dirname, '../dist');
const MANIFEST_PATH = join(DIST_DIR, 'build-manifest.json');

function walk(dir) {
  const files = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      files.push(...walk(full));
    } else if (full !== MANIFEST_PATH) {
      files.push(full);
    }
  }
  return files;
}

const files = {};
for (const file of walk(DIST_DIR).sort()) {
  const rel = relative(DIST_DIR, file).replace(/\\/g, '/');
  const sha256 = createHash('sha256').update(readFileSync(file)).digest('hex');
  files[rel] = { sha256 };
}

writeFileSync(
  MANIFEST_PATH,
  `${JSON.stringify({ algorithm: 'sha256', fileCount: Object.keys(files).length, files }, null, 2)}\n`,
  'utf8',
);
console.log(`Generated ${MANIFEST_PATH} (${Object.keys(files).length} files).`);
