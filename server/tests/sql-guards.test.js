import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const src = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');

async function jsFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return jsFiles(full);
      return entry.name.endsWith('.js') ? [full] : [];
    }),
  );
  return nested.flat();
}

// Oracle's LPAD(x, n) also TRUNCATES x to n characters, so LPAD(:id, 4, '0') turns ids 12340-12349
// into the same '1234' and request numbers repeat once ids pass 9999. Padding must use a width of
// at least the value's own length, e.g. LPAD(:id, GREATEST(4, LENGTH(:id)), '0').
test('generated request numbers never pad a bind to a fixed width (LPAD truncates)', async () => {
  const offenders = [];
  for (const file of await jsFiles(src)) {
    const source = await readFile(file, 'utf8');
    for (const [match] of source.matchAll(/LPAD\(\s*:\w+\s*,\s*\d+\s*,/gi))
      offenders.push(`${path.relative(src, file)}: ${match}`);
  }
  assert.deepEqual(offenders, []);
});

// The employee hierarchy is joined on names (SUPERVISOR_NAME = FULL_NAME), so the data can contain
// cycles (a self-supervisor, or same-named people in a loop). A recursive query without cycle
// handling then fails with ORA-32044 (recursive WITH) or ORA-01436 (CONNECT BY) for everyone above.
test('hierarchy queries joined on supervisor names stop at cycles', async () => {
  const offenders = [];
  for (const file of await jsFiles(src)) {
    const source = await readFile(file, 'utf8');
    for (const [match] of source.matchAll(/CONNECT BY (?!NOCYCLE)[^`]*SUPERVISOR_NAME/g))
      offenders.push(`${path.relative(src, file)}: ${match.slice(0, 60)}`);
    for (const [cte] of source.matchAll(
      /WITH \w+ \([^)]*\) AS \([\s\S]*?SUPERVISOR_NAME[\s\S]*?\n\)[^`]*/g,
    ))
      if (!/\)\s*CYCLE /.test(cte))
        offenders.push(`${path.relative(src, file)}: recursive WITH without CYCLE`);
  }
  assert.deepEqual(offenders, []);
});
