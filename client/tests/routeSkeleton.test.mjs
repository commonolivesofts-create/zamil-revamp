// The loading fallback of a route must use the skeleton shape of the page it
// replaces: reports are tables, dashboards are KPI panels, administration pages
// are list + detail, record editors are forms, and nothing falls back to a
// generic block where the real page has a structure.
import test from 'node:test'
import assert from 'node:assert/strict'
import { appRoutes, findAppRoute } from '../src/config/appNavigation.js'
import { skeletonVariant } from '../src/components/feedback/routeSkeletons.js'

const VARIANTS = new Set(['content', 'form', 'table', 'list', 'detail', 'dashboard', 'split'])
const variantOf = (path) => skeletonVariant(findAppRoute(path))

test('every registered route resolves to a known skeleton archetype', () => {
  for (const route of appRoutes) {
    const variant = skeletonVariant(route)
    assert.ok(VARIANTS.has(variant), `${route.id} uses ${variant}`)
  }
})

test('report pages load as report tables with page chrome', () => {
  assert.equal(variantOf('/hr/recruitment/requisition/report'), 'table')
  assert.equal(variantOf('/hr/reports/survey/responses'), 'table')
  assert.equal(variantOf('/hr/reports/contractor-employees'), 'table')
  assert.equal(variantOf('/hr/talent-management/transfer/report'), 'table')
})

test('dashboards and overviews load as KPI panels, not text blocks', () => {
  assert.equal(variantOf('/dashboard'), 'dashboard')
  assert.equal(variantOf('/hr/recruitment/dashboard'), 'dashboard')
  assert.equal(variantOf('/hr/talent-management/dashboard'), 'dashboard')
  assert.equal(variantOf('/workflow-manager-v2'), 'dashboard')
  assert.equal(variantOf('/workflow-manager'), 'dashboard')
})

test('administration pages load their list and detail panels together', () => {
  assert.equal(variantOf('/security/roles'), 'split')
  assert.equal(variantOf('/security/role-permissions'), 'split')
  assert.equal(variantOf('/security/permission-catalog'), 'split')
  assert.equal(variantOf('/security/users/105'), 'detail')
})

test('workflow registers, worklists and monitors load as tables, editors as forms', () => {
  assert.equal(variantOf('/workflow-manager/forms'), 'table')
  assert.equal(variantOf('/workflow-manager/data-sources'), 'table')
  assert.equal(variantOf('/workflow-manager-v2/worklist'), 'table')
  assert.equal(variantOf('/workflow-manager-v2/forms'), 'table')
  assert.equal(variantOf('/workflow-manager-v2/forms/new'), 'form')
  assert.equal(variantOf('/workflow-manager-v2/workflows/12'), 'form')
  assert.equal(variantOf('/workflow-manager/forms/new'), 'form')
})

test('human resources records are form wizards', () => {
  assert.equal(variantOf('/hr/recruitment/requisition'), 'form')
  assert.equal(variantOf('/hr/recruitment/offer/44'), 'form')
  assert.equal(variantOf('/hr/employee-services/survey'), 'form')
})
