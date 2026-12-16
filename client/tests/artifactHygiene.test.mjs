import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

// Privacy guard for the audit control "only synthetic or approved masked data exists".
// Verified captures render live HR records (names, employee numbers, salary, passport and
// national ID data), so they must stay out of Git, and real identities must stay out of
// fixtures, demo data and documentation.

const repoRoot = fileURLToPath(new URL('../..', import.meta.url))
const git = (...args) => spawnSync('git', args, { cwd: repoRoot, encoding: 'utf8' })

const tracked = (() => {
  const result = git('ls-files', '-z')
  if (result.status !== 0) return null
  return result.stdout.split('\0').filter(Boolean)
})()

const CAPTURE_ARTIFACTS = [
  /^client\/\.[^/]+\.(?:pdf|png|jpe?g)$/i,
  /^client\/\.(?:print6|rwd|trf|idea)-verify\//i,
  /^client\/client\//i,
  /^client\/\.pagination-verify\/.*\.(?:pdf|png|jpe?g)$/i,
]

// Files that still hold the legacy approver names on purpose: they are CI3 parity code that
// matches approvers by name, so rewriting the strings would change legacy routing behaviour
// (G4). They are tracked as a residual finding in the security review.
const LEGACY_NAME_COUPLING = new Set([
  'attendance/apps/api/src/modules/contractors/repository.ts',
  'zamil-attendance/application/models/Con_employee_model.php',
])

const REAL_IDENTITIES =
  'SAYYED|AlSulaim|Bader|Mahmood|Bilal|Mubeen|AL-MANSOURI|ALBOQAMI|Saad Al Essa|Saad AL Essa|SAEED, MUHANNAD|Mohannad|saad\\.alessa|bader\\.alsulaim|a\\.boqami|patel\\.hussain|Zaid Sayyed'

test(
  'generated capture artifacts are never tracked in Git',
  { skip: tracked === null && 'git is not available' },
  () => {
    const offenders = tracked.filter((file) =>
      CAPTURE_ARTIFACTS.some((pattern) => pattern.test(file)),
    )
    assert.deepEqual(offenders, [], `tracked capture artifacts: ${offenders.join(', ')}`)
  },
)

test(
  'tracked fixtures and docs contain no known real employee identities',
  { skip: tracked === null && 'git is not available' },
  () => {
    const result = git('grep', '-l', '-E', REAL_IDENTITIES, '--', '.')
    if (result.status === 1) return // no matches
    assert.equal(result.status, 0, result.stderr)
    const offenders = result.stdout
      .split(/\r?\n/)
      .filter(Boolean)
      .filter((file) => !LEGACY_NAME_COUPLING.has(file))
      .filter((file) => file !== 'client/tests/artifactHygiene.test.mjs')
    assert.deepEqual(offenders, [], `files with real identities: ${offenders.join(', ')}`)
  },
)
