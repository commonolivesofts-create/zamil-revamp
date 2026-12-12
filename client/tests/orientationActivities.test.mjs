import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  extractOrientationActivityCatalog,
  mapRoleOrientationPermissions,
  mapUserOrientationOverrides,
} from '../src/features/hr/recruitment/orientation-training/orientationActivityPermissionsModel.js'

const page = await readFile(
  new URL(
    '../src/features/hr/recruitment/orientation-training/OrientationActivitiesPage.jsx',
    import.meta.url,
  ),
  'utf8',
)
const permissionsPanel = await readFile(
  new URL(
    '../src/features/hr/recruitment/orientation-training/OrientationActivityPermissions.jsx',
    import.meta.url,
  ),
  'utf8',
)
const styles = await readFile(
  new URL('../src/styles/hr-orientation-activities.css', import.meta.url),
  'utf8',
)

test('orientation activities keeps the page shell and existing state requests', () => {
  assert.match(page, /<Wf2Page[\s\S]*?title="Orientation activities"/)
  assert.match(page, /title="Orientation activities"[\s\S]*?actions=\{[\s\S]*zrv-oa-tabs/)
  assert.doesNotMatch(page, /Activity queue|Review each department session and record its outcome/)
  assert.match(page, /\.myActivities\(tab, \{ signal: controller\.signal \}\)/)
  assert.match(page, /aria-pressed=\{tab === value\}/)
  assert.match(page, /Showing <strong>\{state\.items\.length\}<\/strong>/)
  assert.match(page, /in this view/)
})

test('orientation activity cards use returned schedule and outcome details', () => {
  for (const field of [
    'item.activity',
    'item.empname',
    'item.empNo',
    'item.position',
    'item.reference',
    'item.fromDate',
    'item.toDate',
    'item.timeFrom',
    'item.timeTo',
    'item.remarks',
    'item.activityStatus',
    'item.activityRemarks',
    'item.actedAt',
  ]) {
    assert.ok(page.includes(field), `renders ${field}`)
  }
  assert.match(page, /service\.recordActivityOutcome\(item\.headerId, item\.lineId, \{/)
  assert.match(page, /outcome,\s*remarks: remarks\.trim\(\)/)
})

test('orientation outcome reasons and future-start restrictions remain explicit', () => {
  assert.match(page, /outcome === 'NOT_COMPLETED' && !remarks\.trim\(\)/)
  assert.match(page, /Give a reason when the activity did not take place\./)
  assert.match(page, /Required if not completed[\s\S]*?\{remarks\.length\}\/1000/)
  assert.match(page, /placeholder="Add a reason if the session did not take place\."/)
  assert.match(page, /const \[validationError, setValidationError\] = useState\(''\)/)
  assert.match(page, /const \[saveError, setSaveError\] = useState\(''\)/)
  assert.match(
    page,
    /aria-describedby=\{\s*validationError \? `\$\{remarksHelpId\} \$\{validationErrorId\}` : remarksHelpId\s*\}/,
  )
  assert.match(page, /aria-invalid=\{validationError \? 'true' : undefined\}/)
  assert.match(page, /<p className="zrv-oa-card__error" role="alert">\s*\{saveError\}/)
  assert.doesNotMatch(page, /aria-invalid=\{(?:error|saveError) \?/)
  assert.match(page, /disabled=\{Boolean\(saving\) \|\| notStarted\}/)
  assert.match(page, /role="alert"/)
})

test('orientation activity workboard supports narrow screens, reduced motion and focus', () => {
  assert.match(styles, /@media \(max-width: 760px\)/)
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)/)
  assert.match(styles, /\.zrv-oa-tab \{[\s\S]*?min-height: 44px/)
  assert.match(styles, /\.zrv-oa-tab\[aria-pressed='true'\][\s\S]*?var\(--primary-text\)/)
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.zrv-oa-tab/)
  assert.match(styles, /:focus-visible/)
  assert.match(styles, /var\(--surface-solid\)/)
  assert.match(styles, /var\(--danger-text\)/)
})

test('orientation activities support postpone and reschedule controls with future-date checks', () => {
  assert.match(page, /service\.rescheduleActivity\(item\.headerId, item\.lineId, \{/)
  assert.match(page, /Postpone \/ Reschedule/)
  assert.match(page, /Save new date/)
  assert.match(page, /min=\{today\}/)
  assert.match(page, /New date must be today or a future date\./)
  assert.match(page, /To date must be on or after From date\./)
  assert.match(styles, /\.zrv-oa-button--reschedule/)
  assert.match(styles, /\.zrv-oa-reschedule__dates/)
})

test('orientation activities support trainer delegation with shared searchable lookup', () => {
  assert.match(page, /<SearchableLookup/)
  assert.doesNotMatch(page, /<select/)
  assert.doesNotMatch(page, /Filter trainers/)
  assert.match(page, /service\.activityTrainers\(\)/)
  assert.match(page, /service\.delegateActivity\(item\.headerId, item\.lineId, \{/)
  assert.match(page, /Delegate trainer/)
  assert.match(page, /Delegate activity/)
  assert.match(page, /Choose another trainer to delegate this activity to\./)
  assert.match(styles, /\.zrv-oa-card__secondary-actions/)
  assert.match(styles, /\.zrv-oa-delegate__picker/)
})

test('orientation activities fetches and manages permissions through Security Administration', () => {
  assert.match(page, /usePermissions\(\)/)
  assert.match(page, /HR_RECRUITMENT_ACTIONS\.ORIENTATION_ACTIVITY_COMPLETE/)
  assert.match(page, /HR_RECRUITMENT_ACTIONS\.ORIENTATION_ACTIVITY_SCHEDULE/)
  assert.match(page, /HR_RECRUITMENT_ACTIONS\.ORIENTATION_ACTIVITY_ASSIGN/)
  assert.match(page, /SECURITY_ACTIONS\.PERMISSION_CATALOG_VIEW/)
  assert.match(page, /<OrientationActivityPermissions permissions=\{permissions\} \/>/)
  assert.match(permissionsPanel, /securityAdminService\s*\.getCatalog/)
  assert.match(permissionsPanel, /securityAdminService\s*\.listAllRoles/)
  assert.match(permissionsPanel, /securityAdminService\s*\.grantRolePermission/)
  assert.match(permissionsPanel, /securityAdminService\s*\.revokeRolePermission/)
  assert.match(permissionsPanel, /securityAdminService\s*\.setUserOverride/)
  assert.match(permissionsPanel, /securityAdminService\s*\.revokeUserOverride/)
  assert.match(styles, /\.zrv-oa-permissions__panel/)

  const summary = extractOrientationActivityCatalog([
    {
      moduleId: '1',
      moduleCode: 'HR',
      isActive: true,
      resources: [
        {
          resourceId: '10',
          resourceCode: 'ORIENTATION_ACTIVITIES',
          isActive: true,
          permissions: [
            { permissionId: '101', actionCode: 'VIEW', isActive: true },
            { permissionId: '102', actionCode: 'COMPLETE', isActive: false },
          ],
        },
      ],
    },
  ])
  assert.equal(summary.grantable, true)
  assert.equal(summary.actions.length, 4)
  assert.deepEqual(
    summary.missingActions.map((item) => item.actionCode),
    ['SCHEDULE', 'ASSIGN'],
  )

  const roleMapped = mapRoleOrientationPermissions(summary.actions, [{ permissionId: '101' }])
  assert.equal(roleMapped[0].granted, true)
  assert.equal(roleMapped[0].grantable, true)
  assert.equal(roleMapped[1].granted, false)
  assert.equal(roleMapped[1].grantable, false)

  const userMapped = mapUserOrientationOverrides(
    summary.actions,
    [{ permissionId: '101', effect: 'ALLOW', justification: 'Temp delegate' }],
    {
      permissions: [
        {
          moduleCode: 'HR',
          resourceCode: 'ORIENTATION_ACTIVITIES',
          actionCode: 'VIEW',
          viaRole: false,
          viaOverride: true,
        },
      ],
    },
  )
  assert.equal(userMapped[0].overrideEffect, 'ALLOW')
  assert.equal(userMapped[0].effective, true)
  assert.equal(userMapped[0].viaOverride, true)
})
