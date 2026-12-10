// The performance appraisal form loads the team per review period and the
// employee details per selected employee. A skeleton must replace the section
// it stands in for, never sit on top of content that is still rendered, and a
// failure must end loading with the shared retryable error state.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const page = () =>
  readFile(
    new URL(
      '../src/features/hr/talent-management/performance-appraisal/AppraisalPage.jsx',
      import.meta.url,
    ),
    'utf8',
  )

test('the team loaded before the form is reused for the initial review period', async () => {
  const jsx = await page()

  // The editor loads the initial team; the form must not request it again.
  assert.match(jsx, /const usingInitialTeam = form\.periodCode === initialPeriod/)
  assert.match(jsx, /useResource\(\s*usingInitialTeam \? null : `hr-appraisal-team:/)
})

test('team loading follows the resource lifecycle and never treats an error as loading', async () => {
  const jsx = await page()

  assert.match(jsx, /const teamLoading = teamResource\.status === 'loading'/)
  assert.match(jsx, /const teamError = teamResource\.status === 'error'/)
  assert.doesNotMatch(jsx, /teamLoading =\s*form\.periodCode !== initialPeriod/)
  assert.doesNotMatch(jsx, /teamResource\.status !== 'ready'/)
})

test('the team notice replaces the employee section instead of sitting above the form', async () => {
  const jsx = await page()

  assert.doesNotMatch(jsx, /lookupNotice=\{teamNotice\}/)
  assert.doesNotMatch(jsx, /const teamNotice =/)
  assert.match(jsx, /teamLoading \? \(\s*<div[\s\S]*?zrv-hr-grid zrv-hr-is-4/)
})

test('employee details are shown only once their lookup is ready', async () => {
  const jsx = await page()

  assert.match(
    jsx,
    /const employeeDetails =\s*saved\?\.employee \?\? \(employeeLookup\.status === 'ready' \? employeeLookup\.data : null\)/,
  )
  assert.doesNotMatch(jsx, /employeeLookup\.data : selectedEmployee\)/)
  assert.match(jsx, /\['employeeNumber', employeeDetails\?\.employeeNumber\]/)
  assert.match(jsx, /\['jobTitle', employeeDetails\?\.jobTitle\]/)
  assert.match(jsx, /\['appraiser', appraiser\.name\]/)
})

test('a pending employee lookup renders its own skeleton, not the details grid', async () => {
  const jsx = await page()

  assert.match(
    jsx,
    /const employeeLoading = employeeKey !== null && employeeLookup\.status === 'loading'/,
  )
  assert.match(jsx, /employeeLoading \? \(\s*<div[\s\S]*?<FieldSkeleton count=\{8\} \/>/)
})

test('failures end the skeleton with the shared retryable error state', async () => {
  const jsx = await page()

  assert.match(jsx, /teamError \? \([\s\S]*?<ResourceState[\s\S]*?resource=\{teamResource\}/)
  assert.match(
    jsx,
    /employeeError \|\| employeeEmpty \? \([\s\S]*?<ResourceState[\s\S]*?resource=\{employeeLookup\}/,
  )
})

test('loading is not simulated with timers', async () => {
  const jsx = await page()

  assert.doesNotMatch(jsx, /setTimeout|setInterval/)
})
