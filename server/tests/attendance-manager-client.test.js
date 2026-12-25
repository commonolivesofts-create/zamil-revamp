// Lives here, not in client/tests: it runs server code, whose packages the client job does not install.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { formatStoredDate } from '../../client/src/features/attendance/attFormat.js';
import {
  managerTiles,
  needsAttention,
  periodOf,
  punchesAvailable,
  requestDates,
  todayOf,
} from '../../client/src/features/attendance/attManager.js';
import { buildManagerView } from '../src/modules/attendance/routes/manager.routes.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const TEAM = [
  { empNo: '1', fullName: 'A One', jobTitle: 'Packer' },
  { empNo: '2', fullName: 'B Two', jobTitle: null },
];
const repo = (over = {}) => ({
  todayPunches: async () => new Map([['1', { punchIn: '07:00:00', punchOut: '07:00:00' }]]),
  periodPunches: async () => [{ empNo: '2', late: 60, dutyDuration: 0, totalWorked: 0 }],
  approvedLeaveDays: async () => new Map([['1', 26]]),
  pendingRequests: async () => [{ empNo: '2', fullName: 'B Two' }],
  ...over,
});
const now = new Date(2026, 11, 24);
const values = (data) => Object.fromEntries(managerTiles(data).map((t) => [t.key, t.value]));

test('manager view: no punches means no present, late or absent claim', async () => {
  const data = await buildManagerView(
    repo({ todayPunches: () => Promise.reject(new Error('ORA-00942')) }),
    TEAM,
    { now },
  );
  assert.equal(data.ebsAvailable, false);
  assert.equal(data.summary.absentToday, null);
  assert.equal(data.employees[0].todayStatus, null);

  assert.deepEqual(values(data), { team: 2, present: null, late: null, absent: null, pending: 1 });
  const punches = punchesAvailable(data);
  for (const employee of data.employees) assert.equal(todayOf(employee, punches), null);
  // Leave figures stay; a zero only counts what is known.
  assert.deepEqual(periodOf(data.employees[0], punches), { kind: 'absence', text: '26 absences' });
  assert.deepEqual(periodOf(data.employees[1], punches), { kind: 'none', text: '0 absences' });
});

test('manager view: with punches the figures and the CI3 period order are shown', async () => {
  const data = await buildManagerView(repo(), TEAM, { now });
  assert.deepEqual(values(data), { team: 2, present: 1, late: 0, absent: 1, pending: 1 });
  assert.deepEqual(
    data.employees.map((e) => todayOf(e, true)),
    [
      { label: 'Present', tone: 'good' },
      { label: 'Absent', tone: 'bad' },
    ],
  );
  assert.equal(periodOf(data.employees[1], true).text, '1 late days');
  assert.equal(periodOf({ periodOvertimeHours: '7.5' }, true).text, '7.5 OT hrs');
  assert.equal(periodOf({ periodOvertimeHours: '0' }, true).text, '0');
  assert.equal(periodOf({ periodAbsenceDays: 1 }, true).text, '1 absence');
  assert.deepEqual(data.employees.map(needsAttention), [true, true]);
  assert.equal(needsAttention({ periodAbsenceDays: 0, pendingCount: 0 }), false);
});

test('manager view: a payload with missing parts does not break the page', () => {
  for (const data of [undefined, {}, { summary: null }])
    assert.deepEqual(values(data), {
      team: 0,
      present: null,
      late: null,
      absent: null,
      pending: 0,
    });
  assert.equal(todayOf({}, true), null);
  assert.equal(needsAttention({}), false);
  const page = read('../../client/src/features/attendance/pages/AttManagerPage.jsx');
  assert.match(page, /period\?\.fromLabel/);
  assert.match(page, /data\.employees \?\? \[\]/);
  assert.match(page, /data\.approvals \?\? \[\]/);
  // Decision D6: read only, no approve / deny here.
  assert.doesNotMatch(page, /<button|managerDecision/);
});

test('attendance: day-first dates stored as text read as everywhere else', () => {
  assert.equal(formatStoredDate('27-12-26'), '27 Dec 2026');
  assert.equal(formatStoredDate('01-JAN-00'), '01 Jan 2000');
  assert.equal(formatStoredDate('13-May-26'), '13 May 2026');
  assert.equal(formatStoredDate('05-08-1999'), '05 Aug 1999');
  assert.equal(formatStoredDate('05-08-99'), '05 Aug 1999', 'RR: 50 to 99 is 19xx');
  // Never a guess: a value that is not a real date is shown as stored.
  for (const raw of ['31-02-26', '12/27/26', '10-13-26', '27-XYZ-26', 'soon'])
    assert.equal(formatStoredDate(raw), raw);
  for (const none of [null, undefined, '', '  ']) assert.equal(formatStoredDate(none), '—');
  assert.equal(
    requestDates({ leaveStartDate: '15-12-26', leaveEndDate: '15-03-27', totalDays: '78' }),
    '15 Dec 2026 – 15 Mar 2027 · 78 days',
  );
  assert.equal(
    requestDates({ leaveStartDate: '18-05-26', leaveEndDate: '18-05-26', totalDays: '1' }),
    '18 May 2026 · 1 day',
  );
});
