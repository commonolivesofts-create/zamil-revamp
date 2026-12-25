import test from 'node:test'
import assert from 'node:assert/strict'
import {
  authorizedNavigation,
  isListed,
  resolveNavigationEntries,
  routeAccess,
} from '../src/config/appNavigation.js'
import {
  navigationFactsOf,
  navigationFactsSnapshot,
  publishNavigationFacts,
  subscribeNavigationFacts,
} from '../src/config/navigationFacts.js'
import { registry } from '../src/config/registry/index.js'
import { trainingHubFacts } from '../src/features/training-hub/trainingHubFacts.js'

// The Training Hub menu: Setup opens for anyone who may use one of its sections, and the pages
// for managers, trainers and approvers are listed only for them, without refusing anybody.

const routes = resolveNavigationEntries(registry.entries, {
  VITE_FEATURE_TRAINING_HUB_MODULE: 'true',
})
const route = (id) => routes.find((entry) => entry.id === id)
const access = (permissions, facts) => {
  const held = new Set(['HUB:VIEW', ...permissions].map((key) => `TRAINING_HUB.${key}`))
  return { status: 'ready', mfaVerified: true, has: (key) => held.has(key), facts }
}
const menu = (...args) =>
  authorizedNavigation(access(...args), routes)
    .flatMap((section) => section.items.map((item) => item.id))
    .filter((id) => id.startsWith('th-'))

const FOR_EVERYONE = [
  'th-dashboard',
  'th-catalog',
  'th-calendar',
  'th-requests',
  'th-skills',
  'th-assessments',
]
const PLAIN = trainingHubFacts({ counts: { approvals: 0 } })

test('Setup opens with any one of its permissions, and only on top of hub access', () => {
  for (const key of [
    'SETUP:VIEW',
    'SETUP:MANAGE',
    'DIRECTORY:VIEW',
    'INTEGRATION:VIEW',
    'INTEGRATION:RUN',
  ]) {
    assert.equal(routeAccess(route('th-setup'), access([key])), 'allowed', key)
    assert.ok(menu([key], PLAIN).includes('th-setup'), key)
  }
  assert.equal(routeAccess(route('th-setup'), access([])), 'denied')
  assert.equal(routeAccess(route('th-setup'), access(['REPORTS:VIEW'])), 'denied')
  const withoutHub = { status: 'ready', has: (key) => key === 'TRAINING_HUB.SETUP:MANAGE' }
  assert.equal(routeAccess(route('th-setup'), withoutHub), 'denied')
})

test('an employee without a team sees only the pages for everyone, but none is refused', () => {
  assert.deepEqual(menu([], PLAIN), FOR_EVERYONE)
  for (const id of ['th-approvals', 'th-team', 'th-jsm', 'th-attendance', 'th-exams', 'th-reports'])
    assert.equal(routeAccess(route(id), access([], PLAIN)), 'allowed', id)
})

test('nothing is hidden until the hub has said who the person is', () => {
  const all = [
    ...FOR_EVERYONE,
    'th-approvals',
    'th-team',
    'th-jsm',
    'th-attendance',
    'th-exams',
    'th-reports',
  ]
  assert.deepEqual(menu([], undefined), all)
  assert.deepEqual(menu([], {}), all)
})

test('managers, trainers, approvers and profile owners see their pages', () => {
  const extra = (me) =>
    menu([], trainingHubFacts({ counts: {}, ...me })).filter((id) => !FOR_EVERYONE.includes(id))
  assert.deepEqual(extra({ isManager: true, hasTeam: true }), [
    'th-approvals',
    'th-team',
    'th-reports',
  ])
  assert.deepEqual(extra({ isTrainer: true }), ['th-attendance', 'th-exams'])
  assert.deepEqual(extra({ canEditJsm: true }), ['th-jsm'])
  assert.deepEqual(extra({ counts: { approvals: 2 } }), ['th-approvals'])
  assert.deepEqual(extra({ delegatedTo: { name: 'A', until: '2027-01-01' } }), ['th-approvals'])
})

test('a permission lists the page whatever the facts say', () => {
  const extra = (key) => menu([key], PLAIN).filter((id) => !FOR_EVERYONE.includes(id))
  assert.deepEqual(extra('REQUESTS:VIEW'), ['th-approvals'])
  assert.deepEqual(extra('SKILLS:VIEW'), ['th-team', 'th-jsm'])
  assert.deepEqual(extra('POSITIONS:APPROVE'), ['th-jsm'])
  assert.deepEqual(extra('SESSIONS:MANAGE'), ['th-attendance', 'th-exams', 'th-sessions'])
  assert.deepEqual(extra('REPORTS:VIEW'), ['th-reports'])
})

test('entries without listedWhen, or with permissions only, need no facts', () => {
  assert.equal(isListed({}, undefined), true)
  const rule = { listedWhen: { anyOf: ['A.B:VIEW'], facts: [] } }
  assert.equal(isListed(rule, { has: () => false }), false)
  assert.equal(isListed(rule, { has: () => true }), true)
})

test('facts belong to one user, merge, and announce only a change', () => {
  let calls = 0
  const stop = subscribeNavigationFacts(() => calls++)
  publishNavigationFacts(7, { 'a.one': true })
  publishNavigationFacts(7, { 'b.two': false })
  publishNavigationFacts(7, { 'b.two': false })
  assert.equal(calls, 2)
  assert.deepEqual(navigationFactsOf(navigationFactsSnapshot(), 7), {
    'a.one': true,
    'b.two': false,
  })
  assert.deepEqual(navigationFactsOf(navigationFactsSnapshot(), 8), {}, 'another user')
  assert.deepEqual(navigationFactsOf(navigationFactsSnapshot(), undefined), {})
  publishNavigationFacts(8, { 'a.one': false })
  assert.deepEqual(navigationFactsOf(navigationFactsSnapshot(), 8), { 'a.one': false })
  publishNavigationFacts(undefined, { 'a.one': true })
  stop()
  assert.equal(calls, 3)
})
