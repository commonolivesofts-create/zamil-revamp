// Warning Letter (legacy Warning_letter): the create defaults, the safe
// warning numbering and the current-employee filters. Mocked: no Oracle.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { repository } from '../src/modules/hr/letters/warning-letter/warningLetter.repository.js';
import { createWarningLetterService } from '../src/modules/hr/letters/warning-letter/warningLetter.service.js';
import { normalizeBody } from '../src/modules/hr/letters/warning-letter/warningLetter.validation.js';

const connection = (rows) => ({
  statements: [],
  execute: async function execute(sql, binds = {}) {
    this.statements.push({ sql, binds });
    return { rows };
  },
});

describe('Warning Letter create defaults', () => {
  it('defaults the warning date to today in Riyadh when it is omitted', () => {
    const result = normalizeBody({ emp_no: '100', irregular_flag: true }, true);
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Riyadh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());

    assert.equal(result.war_date, today);
  });

  it('clears a comment whose letter is not ticked', () => {
    const result = normalizeBody(
      { emp_no: '100', irregular_flag: true, warning_letter_comment: 'x' },
      true,
    );

    assert.equal(result.warning_letter_comment, null);
  });
});

describe('Warning Letter numbering', () => {
  it('uses MAX + 1 and ignores non-numeric legacy values', async () => {
    const c = connection([{ N: 4 }]);
    const next = await repository.nextWarning(c, '100');

    assert.equal(next, 4);
    assert.match(c.statements[0].sql, /NVL\(MAX\(/);
    assert.match(c.statements[0].sql, /REGEXP_LIKE\(TRIM\(WARNING_NO\)/);
    assert.deepEqual(c.statements[0].binds, { empNo: '100' });
  });
});

describe('Warning Letter employee lookups', () => {
  it('only resolves current employees', async () => {
    const c = connection([]);
    await repository.employee(c, '100');

    assert.match(c.statements[0].sql, /CURRENT_EMP_FLAG/);
  });

  it('only lists current employees, with and without a search term', async () => {
    const c = connection([]);
    await repository.employees(c, '');
    await repository.employees(c, '100');

    assert.match(c.statements[0].sql, /CURRENT_EMP_FLAG/);
    assert.doesNotMatch(c.statements[0].sql, /:term/);
    assert.match(c.statements[1].sql, /CURRENT_EMP_FLAG/);
    assert.match(c.statements[1].sql, /:term/);
  });
});

describe('Warning Letter business unit display compatibility', () => {
  it('maps historical labels on reads while leaving records and IDs untouched', async () => {
    const row = { id: 5, emp_no: '100', created_by: '100', emp_div: 'IPP' };
    const service = createWarningLetterService({
      repository: {
        read: async () => row,
        employee: async () => ({ emp_no: '100', emp_div: 'FPP' }),
        nextWarning: async () => 3,
        list: async () => ({ rows: [row], pagination: { total_records: 1 } }),
      },
      withConnection: (_pool, run) => run({}),
    });

    const auth = { employeeNumber: '100' };
    assert.deepEqual(await service.read('5', auth), { ...row, emp_div: 'AAP BU' });
    assert.deepEqual(await service.employee('100'), {
      emp_no: '100',
      emp_div: 'PKG BU',
      warning_no: 3,
    });
    const page = await service.list({ page: 1, pageSize: 20 }, auth);
    assert.deepEqual(page.rows, [{ ...row, emp_div: 'AAP BU' }]);
    assert.equal(row.emp_div, 'IPP', 'the historical row is not mutated');
  });
});
