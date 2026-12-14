/*
 * Step D SQL shape: list pages are chosen over the base table first and only the page's rows are
 * read with the per-row subqueries; date filters compare the column itself; user search terms in
 * the business-visa searches match % and _ literally. Binds and paging values are unchanged.
 * (Recording connections only: these do not prove the plans; see EXPLAIN PLAN notes.)
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createPersonalStatusRepository } from '../src/modules/hr/employee-services/personal-status-change/personalStatusChange.repository.js';
import * as idea from '../src/modules/hr/employee-services/share-an-idea/idea.repository.js';
import * as transfer from '../src/modules/hr/employee-services/transfer-request/transferRequest.repository.js';
import * as visaLetter from '../src/modules/hr/letters/business-visa-letter/businessVisaLetter.repository.js';
import * as visaRequest from '../src/modules/hr/letters/business-visa-request/businessVisaRequest.repository.js';
import {
  listTrainings,
  TABLES,
} from '../src/modules/hr/recruitment/orientation-training/orientationTraining.repository.js';
import { listMonitored } from '../src/modules/workflow-manager-v2/runtime/runtime.repository.js';

function recorder(answer = () => ({ rows: [] })) {
  const calls = [];
  return {
    calls,
    async execute(sql, binds, options) {
      calls.push({ sql, binds, options });
      return answer(sql);
    },
  };
}

const counted = (pattern) => (sql) =>
  pattern.test(sql) ? { rows: [{ TOTAL: 3, CNT: 3 }] } : { rows: [] };

// The page subquery must come before the per-row columns are read: the inline view holds the
// filter, sort and OFFSET (filters may still use their own subqueries), and the outer query
// repeats the sort.
function assertPageFirst(sql, { key, order, pageBinds }) {
  const inner = sql.match(/FROM\s*\(\s*SELECT\s+(\S+)\s+(?:AS\s+)?PAGE_ID([\s\S]*?)\)\s*P\b/i);
  assert.ok(inner, 'page inline view');
  assert.match(inner[1], key);
  for (const bind of pageBinds) assert.match(inner[2], new RegExp(`:${bind}\\b`));
  assert.doesNotMatch(inner[2], /XXPHP_WORKFLOW|xx_zrv_wf2_tasks|LISTAGG/i);
  const outer = sql.slice(sql.indexOf(inner[0]) + inner[0].length);
  assert.match(outer, /ON\s+\w+\.\w+\s*=\s*P\.PAGE_ID/i);
  assert.match(outer, order);
  assert.doesNotMatch(outer, /OFFSET/i);
}

describe('page-first list queries', () => {
  it('orientation: workflow and progress columns are read for the page only', async () => {
    const connection = recorder(counted(/COUNT\(\*\) AS TOTAL/));
    await listTrainings(connection, TABLES.N, {
      filters: { search: '%ALI%', status: 'APPROVED', activity: 'OPEN' },
      createdBy: null,
      createdByEmployeeNumber: null,
      limit: 20,
      offset: 40,
      sortBy: 'EMPLOYEE_NAME',
      sortDir: 'asc',
    });
    const [count, page] = connection.calls;
    assert.doesNotMatch(count.sql, /PAGE_ID/);
    assertPageFirst(page.sql, {
      key: /H\.HEADER_ID/,
      order: /ORDER BY H\.EMPLOYEE_NAME ASC, H\.HEADER_ID\s*$/,
      pageBinds: ['search', 'status', 'offset', 'pageSize'],
    });
    assert.deepEqual(page.binds, { search: '%ALI%', status: 'APPROVED', offset: 40, pageSize: 20 });
    assert.deepEqual(count.binds, { search: '%ALI%', status: 'APPROVED' });
    assert.match(page.sql, /AS PENDING_AT[\s\S]*AS ACT_OVERDUE/);
  });

  it('personal status change: master, requester and workflow columns for the page only', async () => {
    const connection = recorder(counted(/COUNT\(\*\) TOTAL/));
    const result = await createPersonalStatusRepository().list(connection, {
      search: 'ali',
      status: 'DRAFT',
      page: 3,
      pageSize: 10,
      sort: 'formDate',
      order: 'asc',
      scope: null,
    });
    assert.equal(result.total, 3);
    const [count, page] = connection.calls;
    assertPageFirst(page.sql, {
      key: /R\.HEADER_ID/,
      order: /ORDER BY\s+R\.FORM_DATE ASC,\s+R\.HEADER_ID DESC\s*$/,
      pageBinds: ['search', 'status', 'offset', 'pageSize'],
    });
    assert.deepEqual(page.binds, { ...count.binds, offset: 20, pageSize: 10 });
    assert.match(page.sql, /REQUESTOR[\s\S]*PENDING_AT/);
  });

  it('workflow monitor: per-request subqueries for the page only, forms joined in both', async () => {
    const connection = recorder(counted(/COUNT\(\*\) AS total/));
    const result = await listMonitored(connection, {
      limit: 25,
      offset: 50,
      filters: { status: 'IN_PROCESS', overdue: true, search: '%REQ%', exact: 'REQ' },
    });
    assert.equal(result.total, 3);
    const [count, page] = connection.calls;
    assert.doesNotMatch(count.sql, /page_id/);
    const inner = page.sql.match(/FROM \(SELECT i\.instance_id AS page_id([\s\S]*?)\) p/);
    assert.ok(inner, 'page inline view');
    assert.match(inner[1], /JOIN xx_zrv_wf2_forms f/);
    assert.match(inner[1], /ORDER BY i\.submitted_at DESC, i\.instance_id DESC\s+OFFSET :offset/);
    assert.doesNotMatch(inner[1], /LISTAGG|level_name/);
    assert.match(page.sql, /\) p\s+JOIN xx_zrv_wf2_instances i ON i\.instance_id = p\.page_id/);
    assert.match(page.sql, /ORDER BY i\.submitted_at DESC, i\.instance_id DESC\s*$/);
    assert.deepEqual(page.binds, { ...count.binds, offset: 50, limit: 25 });
    assert.deepEqual(count.binds, { status: 'IN_PROCESS', search: '%REQ%', exact: 'REQ' });
  });
});

describe('sargable filters and literal search terms', () => {
  it('Share an Idea compares CREATION_DATE itself (same days, both ends inclusive)', async () => {
    const connection = recorder((sql) =>
      sql.includes('COUNT(*) AS CNT FROM XXZP.XXZP_IDEA') ? { rows: [{ CNT: 0 }] } : { rows: [] },
    );
    await idea.list(connection, '0', {
      page: 1,
      pageSize: 5,
      from: '2026-01-01',
      to: '2026-01-31',
    });
    const lists = connection.calls.filter(({ sql }) => sql.includes('XXZP.XXZP_IDEA'));
    assert.equal(lists.length, 2);
    for (const { sql, binds } of lists) {
      assert.doesNotMatch(sql, /TRUNC\(I\.CREATION_DATE\)/);
      assert.match(sql, /I\.CREATION_DATE >=\s+TO_DATE\(:createdFrom,'YYYY-MM-DD'\)/);
      assert.match(sql, /I\.CREATION_DATE <\s+TO_DATE\(:createdTo,'YYYY-MM-DD'\) \+ 1/);
      assert.equal(binds.createdFrom, '2026-01-01');
      assert.equal(binds.createdTo, '2026-01-31');
    }
  });

  it('business-visa letter searches escape % and _ and declare the escape', async () => {
    const connection = recorder(() => ({ rows: [{ TOTAL: 0 }] }));
    await visaLetter.list(connection, { search: '50%_off', ref_no: 'A_1', page: 1, pageSize: 10 });
    const [count] = connection.calls;
    assert.equal(count.binds.search, '%50\\%\\_off%');
    assert.equal(count.binds.ref_no, '%A\\_1%');
    assert.equal(count.sql.match(/ESCAPE '\\'/g).length, 5);

    const lookup = recorder();
    await visaLetter.employees(lookup, 'a_b');
    assert.deepEqual(lookup.calls[0].binds, { term: '%a\\_b%' });
    assert.equal(lookup.calls[0].sql.match(/ESCAPE '\\'/g).length, 2);
  });

  it('business-visa request report search escapes % and _', async () => {
    const connection = recorder(() => ({ rows: [{ TOTAL: 0 }] }));
    await visaRequest.list(connection, { page: 1, pageSize: 10, q: 'x%y' });
    const [count] = connection.calls;
    assert.equal(count.binds.q, '%X\\%Y%');
    assert.equal(count.sql.match(/LIKE :q ESCAPE '\\'/g).length, 5);
  });

  it('transfer search: the employee-number match honours the escaped term too', async () => {
    const connection = recorder(() => ({ rows: [{ TOTAL: 0 }] }));
    await transfer.listRequests(connection, {
      filters: { search: '12_3' },
      userId: '1',
      employeeNumber: '1',
      isHr: true,
      page: 1,
      pageSize: 10,
      sort: 'headerId',
      order: 'desc',
    });
    const [count] = connection.calls;
    assert.equal(count.binds.search, '%12\\_3%');
    assert.match(count.sql, /TO_CHAR\(TSF\.C_EMP_NO\) LIKE :search ESCAPE '\\'/);
  });
});
