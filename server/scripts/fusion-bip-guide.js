// npm run fusion:bip-guide: writes docs/expensehub/BIP-SETUP.html, the setup guide for the Fusion
// administrator, from fusion-reports/expense-hub (guide.template.html and the *.sql files), so the
// guide always shows the SQL that is in the project.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const SOURCE = path.resolve(import.meta.dirname, '../fusion-reports/expense-hub');
export const GUIDE = path.resolve(import.meta.dirname, '../../docs/expensehub/BIP-SETUP.html');

const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const read = (name) => readFileSync(path.join(SOURCE, name), 'utf8').replace(/\r\n/g, '\n');

export const buildGuide = () =>
  read('guide.template.html').replace(
    /<!--SQL:([A-Z_]+)\|([^>]*)-->/g,
    (_, name, description) =>
      `<details class="sql" id="${name}"><summary><span class="sql-name">${name}</span>` +
      `<span class="sql-desc">${escape(description)}</span></summary>` +
      `<div class="sql-body"><button class="copy" type="button">Copy SQL</button>` +
      `<pre><code>${escape(read(`${name}.sql`).trimEnd())}</code></pre></div></details>`,
  );

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  writeFileSync(GUIDE, buildGuide());
  console.log(`${GUIDE} written`);
}
