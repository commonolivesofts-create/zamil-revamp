import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { POOLS } from '../src/database/oracle.js';
import {
  searchCurrentAssignees,
  searchCurrentEmployees,
} from '../src/modules/employee-directory/employeeDirectory.repository.js';
import { createEmployeeDirectoryService } from '../src/modules/employee-directory/employeeDirectory.service.js';
import { createIdeaService } from '../src/modules/hr/employee-services/share-an-idea/idea.service.js';

describe('employee directory service', () => {
  it('trims designer searches, bounds result counts, and uses the LOW pool', async () => {
    const calls = [];
    const employeeDirectory = createEmployeeDirectoryService({
      repository: {
        async searchCurrentEmployees(connection, filters) {
          calls.push({ connection, filters });
          return [{ employeeNumber: '1001', fullName: 'Alex Employee' }];
        },
      },
      withConnection: async (pool, work) => {
        assert.equal(pool, POOLS.LOW);
        return work('connection');
      },
    });

    const result = await employeeDirectory.searchCurrentEmployees({
      search: '  Alex  ',
      limit: 500,
    });

    assert.deepEqual(result, [{ employeeNumber: '1001', fullName: 'Alex Employee' }]);
    assert.deepEqual(calls, [
      { connection: 'connection', filters: { search: 'Alex', limit: 100 } },
    ]);
    assert.deepEqual(await employeeDirectory.searchCurrentEmployees({ search: '  ' }), []);
    assert.equal(calls.length, 1);
  });

  it('preserves Share an Idea query text and its employee response shape', async () => {
    let filters;
    const ideaService = createIdeaService({
      repository: {},
      employeeDirectory: {
        async searchCurrentAssignees(value) {
          filters = value;
          return [
            {
              employeeNumber: '1002',
              fullName: 'Sara Employee',
              department: 'Operations',
            },
          ];
        },
      },
    });

    const result = await ideaService.employees('  Sara  ');

    assert.deepEqual(filters, { search: '  Sara  ', limit: 100 });
    assert.deepEqual(result, [
      { empNo: '1002', empName: 'Sara Employee', department: 'Operations' },
    ]);
  });
});

describe('employee directory repository', () => {
  it('escapes designer name searches and keeps the current employee filter', async () => {
    let call;
    const result = await searchCurrentEmployees(
      {
        async execute(sql, binds, options) {
          call = { sql, binds, options };
          return {
            rows: [{ EMPLOYEE_NUMBER: '1001', FULL_NAME: 'Alex Employee', HAS_ACCOUNT: 'Y' }],
          };
        },
      },
      { search: 'A%_', limit: 20 },
    );

    assert.deepEqual(call.binds, { search: 'A%_', pattern: '%A\\%\\_%', limit: 20 });
    assert.match(call.sql, /CURRENT_EMP_FLAG = 'Y'/);
    assert.match(call.sql, /LIKE :pattern ESCAPE/);
    assert.deepEqual(result, [
      {
        employeeNumber: '1001',
        fullName: 'Alex Employee',
        jobTitle: null,
        department: null,
        division: null,
        hasAccount: true,
      },
    ]);
  });

  it('retains Share an Idea assignment filters and wildcard query behavior', async () => {
    let call;
    const result = await searchCurrentAssignees(
      {
        async execute(sql, binds) {
          call = { sql, binds };
          return {
            rows: [
              {
                EMPLOYEE_NUMBER: '1002',
                FULL_NAME: 'Sara Employee',
                ORGANIZATION_NAME: 'Operations',
              },
            ],
          };
        },
      },
      { search: 'A%_', limit: 100 },
    );

    assert.deepEqual(call.binds, { pattern: '%A%_%', limit: 100 });
    assert.match(call.sql, /ASSIGNMENT_STATUS_TYPE_ID = 1/);
    assert.match(call.sql, /CURRENT_EMP_FLAG = 'Y'/);
    assert.doesNotMatch(call.sql, /ESCAPE/);
    assert.deepEqual(result, [
      {
        employeeNumber: '1002',
        fullName: 'Sara Employee',
        department: 'Operations',
      },
    ]);
  });
});
