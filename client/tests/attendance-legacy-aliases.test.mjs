import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  ATT_CI3_ALIASES,
  attendanceLegacyRoutes,
} from '../src/features/attendance/attendanceLegacyAliases.js'
import { ATT_PATHS, ATT_ROOT } from '../src/features/attendance/attendancePaths.js'
import { implementedRoutes, resolveNavigationEntries } from '../src/config/appNavigation.js'
import { registry } from '../src/config/registry/index.js'

const SWITCH = 'VITE_FEATURE_ATTENDANCE_MODULE'
const CONTRACTORS_SWITCH = 'VITE_FEATURE_ATTENDANCE_CONTRACTORS'
// Contractor Summary is read only, so it follows the module's switch like the other reports.
const switchOf = (routeId) =>
  routeId.startsWith('att-contractor') && routeId !== 'att-contractor-summary'
    ? CONTRACTORS_SWITCH
    : SWITCH
const read = (path) => readFile(new URL(path, import.meta.url), 'utf8')
const routesWith = (env) =>
  resolveNavigationEntries(registry.entries, env).filter((entry) => entry.type !== 'external')

// The standalone app's 18 CI3 aliases (attendance/apps/web/src/app/router.tsx), PHASE-0-BASELINE §5.
const SAME_PATH = ['/absence', '/timesheet']
const PENDING = []

test('attendance aliases: every CI3 alias of the standalone app is ported, identical or pending', () => {
  const ported = ATT_CI3_ALIASES.map((item) => item.ci3Path)
  assert.equal(new Set(ported).size, ported.length, 'no duplicate alias')
  assert.equal(ported.length + SAME_PATH.length + PENDING.length, 18)
  for (const path of [...SAME_PATH, ...PENDING]) assert.ok(!ported.includes(path), path)
  for (const path of SAME_PATH)
    assert.ok(Object.values(ATT_PATHS).includes(`${ATT_ROOT}${path}`), `${path} needs no alias`)
})

test('attendance aliases: same destinations as the standalone app, on in-app pages', () => {
  const on = routesWith({ [SWITCH]: 'true', [CONTRACTORS_SWITCH]: 'true' })
  const expected = {
    '/dashboard': ATT_PATHS.dashboard,
    '/employee_details': ATT_PATHS.employees,
    '/attendance_card': ATT_PATHS.attendanceCard,
    '/processattendance': ATT_PATHS.attendanceCard,
    '/payroll_file': ATT_PATHS.payrollFile,
    '/alerts_exceptions': ATT_PATHS.alerts,
    '/daily_attendance': ATT_PATHS.dailyAttendance,
    '/leave_request': ATT_PATHS.leaveRequests,
    '/shift_details': ATT_PATHS.subShifts,
    '/shift-details/create': ATT_PATHS.subShiftsManage,
    '/shifts/create': ATT_PATHS.shifts,
    '/timetable/create': ATT_PATHS.timetable,
    '/function_feature': ATT_PATHS.functionFeature,
    '/contractor/form': ATT_PATHS.contractors,
    '/contractor/employees/form': ATT_PATHS.contractorEmployees,
    '/contractor/summary_index': ATT_PATHS.contractorSummary,
  }
  assert.deepEqual(
    Object.fromEntries(ATT_CI3_ALIASES.map(({ ci3Path, to }) => [ci3Path, to])),
    expected,
  )
  for (const { ci3Path, to, routeId } of ATT_CI3_ALIASES) {
    assert.equal(typeof to, 'string', ci3Path)
    const page = on.find((route) => route.id === routeId)
    assert.ok(page, `${ci3Path}: ${routeId} is a registry page`)
    assert.equal(page.path, to, `${ci3Path}: routeId ${routeId} is the destination's`)
    assert.equal(page.implemented, true, `${ci3Path}: destination is built`)
    assert.deepEqual(page.enabledBy, { env: switchOf(routeId) })
  }
})

test('attendance aliases: switched like the pages they open', () => {
  const off = routesWith({ [SWITCH]: 'false', [CONTRACTORS_SWITCH]: 'false' })
  for (const { routeId } of ATT_CI3_ALIASES)
    assert.equal(off.find((route) => route.id === routeId).implemented, false, routeId)
  // Plain Node build (flag unset, not DEV): the router's implementedOnly drops them.
  const implementedIds = new Set(implementedRoutes.map((route) => route.id))
  for (const { routeId } of ATT_CI3_ALIASES) assert.ok(!implementedIds.has(routeId), routeId)
})

test('attendance aliases: router entries stay under /hr/attendance and never shadow a page', () => {
  const routes = attendanceLegacyRoutes((to) => ({ redirect: to }))
  const pagePaths = new Set(routesWith({ [SWITCH]: 'true' }).map((route) => route.path.slice(1)))
  for (const route of routes) {
    assert.match(route.path, /^hr\/attendance\/[a-z_/-]+$/)
    assert.ok(!pagePaths.has(route.path), `${route.path} is not a page path`)
    assert.equal(
      route.element.redirect,
      ATT_CI3_ALIASES.find((a) => route.path.endsWith(a.ci3Path)).to,
    )
    assert.ok(!route.element.redirect.includes('?'), 'no query string carried')
  }
})

test('attendance aliases: wired inside the implementedOnly page list with a replacing redirect', async () => {
  const router = await read('../src/app/router.jsx')
  const list = router.slice(router.indexOf('children: implementedOnly(['))
  assert.ok(list.includes('...attendanceLegacyRoutes((to) => <Navigate to={to} replace />)'))
})
