import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  dailyAttendanceFileName,
  dailyAttendanceSource,
  dailyAttendanceToday,
  validateDailyAttendance,
  workHours,
} from '../src/features/attendance/attDaily.js'

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')

test('daily attendance: opens on today and checks the dates with the CI3 messages', () => {
  assert.deepEqual(dailyAttendanceToday(new Date(2026, 11, 24, 9)), {
    fromDate: '2026-12-24',
    toDate: '2026-12-24',
    search: '',
  })
  assert.deepEqual(validateDailyAttendance({ fromDate: '', toDate: '2026-12-24' }), {
    fromDate: 'Please select From Date.',
  })
  assert.deepEqual(validateDailyAttendance({ fromDate: '2026-12-24', toDate: '' }), {
    toDate: 'Please select To Date.',
  })
  assert.deepEqual(validateDailyAttendance({ fromDate: '2026-12-25', toDate: '2026-12-24' }), {
    fromDate: 'From Date must be less than or equal to To Date.',
  })
  assert.deepEqual(validateDailyAttendance({ fromDate: '2026-12-24', toDate: '2026-12-24' }), {})
})

test('daily attendance: work hours and CI3 export file name', () => {
  assert.equal(workHours('9'), '9.00 hrs')
  assert.equal(workHours('8.5'), '8.50 hrs')
  assert.equal(workHours(null), '0.00 hrs')
  assert.equal(workHours('x'), '0.00 hrs')
  assert.equal(
    dailyAttendanceFileName({ fromDate: '2026-11-01', toDate: '2026-11-21' }),
    'daily_attendance_20261101_to_20261121.csv',
  )
  assert.equal(
    dailyAttendanceFileName({ fromDate: '2026-11-21' }),
    'daily_attendance_20261121_to_20261121.csv',
  )
  assert.equal(
    dailyAttendanceFileName({}, new Date(2026, 11, 24)),
    'daily_attendance_20261224_to_20261224.csv',
  )
})

test('daily attendance: registry page under DAILY_ATTENDANCE, route, lazy page and HR blocks', () => {
  const registry = read('../src/config/registry/modules/attendance.module.js')
  const router = read('../src/app/router.jsx')
  const routes = read('../src/routes/RouteComponents.jsx')
  const page = read('../src/features/attendance/pages/AttDailyAttendancePage.jsx')
  const service = read('../src/features/attendance/attendanceService.js')

  // The page needs ATTENDANCE.DAILY_ATTENDANCE:VIEW (its resource), in the HR attendance subgroup.
  assert.match(
    registry,
    /code: 'DAILY_ATTENDANCE',[\s\S]*?actions: \['VIEW', 'EXPORT'\],\s*navigation: \[[\s\S]*?id: 'att-daily-attendance',\s*path: '\/hr\/attendance\/daily-attendance'/,
  )
  assert.match(
    router,
    /path: 'hr\/attendance\/daily-attendance',\s*handle: \{ routeId: 'att-daily-attendance' \},\s*element: <AttDailyAttendancePage \/>/,
  )
  assert.match(routes, /export const AttDailyAttendancePage = lazy\(/)
  assert.match(service, /dailyAttendance: '\/daily-attendance'/)

  assert.match(page, /<InsightReport/)
  assert.match(page, /<AttPage title="Daily Attendance" bare>/)
  assert.match(page, /permission="ATTENDANCE\.DAILY_ATTENDANCE:EXPORT"/)
  assert.match(page, /ATT_REPORTS\.dailyAttendance/)
  assert.match(page, /onNotice/, 'shows the server notice when the mirror is missing')
  for (const label of [
    'Employee Code',
    'Employee Name',
    'Attendance Date',
    'Clock In',
    'Clock Out',
    'Work Hours',
  ]) {
    assert.match(page, new RegExp(`label: '${label}'`))
  }
  assert.match(page, /const PAGE_SIZE = 15/)
  // No direct EBS name or second palette in the client.
  assert.doesNotMatch(page, /XX_EBS_|ZPI\.|#[0-9a-f]{6}/i)
})

test('daily attendance: a cancelled table load does not fail the summary cards', async () => {
  const calls = []
  const base = {
    filtersOf: ({ fromDate, toDate }) => ({ fromDate, toDate }),
    list: async (query, { signal } = {}) => {
      calls.push(query.limit)
      await Promise.resolve()
      if (signal?.aborted) throw Object.assign(new Error('cancelled'), { code: 'ABORTED' })
      return { items: [], summary: { checkedIn: 4 }, ebsAvailable: true }
    },
  }
  const query = { fromDate: '2026-12-24', toDate: '2026-12-24' }
  const source = dailyAttendanceSource(base)
  const controller = new AbortController()
  const table = source.list({ ...query, limit: 15 }, { signal: controller.signal })
  const cards = Promise.all([source.summary(query), source.summary(query)])
  controller.abort()
  await assert.rejects(table, { code: 'ABORTED' })
  assert.deepEqual(
    (await cards).map((card) => card.summary.checkedIn),
    [4, 4],
  )
  assert.deepEqual(calls, [15, 1], 'both cards share one new request')
})

test('daily attendance: a real failure still reaches the cards, and the notice follows the table', async () => {
  const notices = []
  let answer = () => Promise.reject(Object.assign(new Error('down'), { code: 'NETWORK_ERROR' }))
  const source = dailyAttendanceSource(
    { filtersOf: () => ({}), list: () => answer() },
    { onNotice: (notice) => notices.push(notice), fallbackNotice: 'none' },
  )
  await assert.rejects(source.summary({}), { code: 'NETWORK_ERROR' })
  answer = async () => ({ items: [], ebsAvailable: false, ebsMessage: 'Punches not available' })
  await source.list({ limit: 15 })
  assert.equal((await source.summary({})).ebsAvailable, false)
  assert.deepEqual(notices, ['Punches not available'])
})
