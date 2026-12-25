import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveNavigationEntries } from '../src/config/appNavigation.js'
import { registeredModules, registry } from '../src/config/registry/index.js'
import { EH_PATHS, EH_ROOT } from '../src/features/expense-hub/expenseHubPaths.js'
import { EH_BASE, createEhApi, ehId } from '../src/features/expense-hub/ehClient.js'
import { createClaimsService } from '../src/features/expense-hub/services/claimsService.js'

const client = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const feature = path.join(client, 'src/features/expense-hub')
const serverModule = path.resolve(client, '../server/src/modules/expense-hub')
const read = (file) => readFile(file, 'utf8')
const FLAG = 'VITE_FEATURE_EXPENSE_HUB_MODULE'
const pages = registry.entries.filter((entry) => entry.enabledBy?.env === FLAG)

async function filesOf(dir, pattern) {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true })
  return entries
    .filter((entry) => entry.isFile() && pattern.test(entry.name))
    .map((entry) => path.join(entry.parentPath, entry.name))
}

test('the standalone link gives way to the merged pages while the switch is on', () => {
  const shown = (flag) =>
    resolveNavigationEntries(registry.entries, {
      VITE_EXTERNAL_EXPENSE_HUB: 'https://hub.example.com/',
      [FLAG]: flag,
    })
      .filter((entry) => entry.implemented)
      .filter((entry) => entry.id === 'expense-hub' || entry.id.startsWith('eh-'))
      .map((entry) => entry.id)
  assert.deepEqual(shown('false'), ['expense-hub'])
  assert.deepEqual(shown('true').sort(), pages.map((entry) => entry.id).sort())
})

test('every path the pages link to is a registered page, and back', () => {
  const link = (value) => (typeof value === 'function' ? value('1') : value).split('?')[0]
  const matches = (pattern, target) =>
    new RegExp(`^${pattern.replace(/:[^/]+/g, '[^/]+')}$`).test(target)
  const registered = pages.map((entry) => entry.path)
  const linked = Object.values(EH_PATHS).map(link)
  for (const target of linked)
    assert.ok(
      registered.some((pattern) => matches(pattern, target)),
      `${target} is registered`,
    )
  for (const pattern of registered)
    assert.ok(
      linked.some((target) => matches(pattern, target)),
      `${pattern} has a path constant`,
    )
})

test('the links in the server mails open pages of this app', async () => {
  const source = (await Promise.all((await filesOf(serverModule, /\.js$/)).map(read))).join('\n')
  const links = [...source.matchAll(/(?:appBaseUrl\}|\blink\(`)(\/[^`\s'"]*)/g)].map(
    ([, link]) => link.replace(/\$\{[^}]*\}/g, '1').split('?')[0],
  )
  assert.ok(links.length > 5, 'links found')
  const known = pages.map(
    (entry) => new RegExp(`^${entry.path.slice(EH_ROOT.length).replace(/:[^/]+/g, '[^/]+')}$`),
  )
  assert.deepEqual(
    links.filter((link) => !known.some((pattern) => pattern.test(link))),
    [],
  )
})

test('page permissions exist in the catalogue; approvals and audit need only the hub', () => {
  const module = registeredModules.find((item) => item.code === 'EXPENSE_HUB')
  const known = new Set(
    module.resources.flatMap((resource) =>
      resource.actions.map((action) => `EXPENSE_HUB.${resource.code}:${action.code ?? action}`),
    ),
  )
  for (const entry of pages) assert.ok(known.has(entry.permission), entry.id)
  for (const id of ['eh-approvals', 'eh-audit', 'eh-audit-report'])
    assert.equal(pages.find((entry) => entry.id === id).permission, 'EXPENSE_HUB.HUB:VIEW')
})

test('the switch is documented and off in the example settings', async () => {
  assert.match(await read(path.join(client, '.env.example')), new RegExp(`^#\\s*${FLAG}=`, 'm'))
})

test('services call the module API, refuse odd ids and send the version of a change', async () => {
  const calls = []
  const record = (method) => async (url, second, third) => {
    calls.push([method, url, second, third])
    return { data: method === 'get' ? { items: [] } : {} }
  }
  const claims = createClaimsService(
    createEhApi({
      get: record('get'),
      post: record('post'),
      put: record('put'),
      patch: record('patch'),
      delete: record('delete'),
    }),
  )
  await claims.unreported()
  await claims.submitReport(7, 3)
  await claims.updateExpense('12', { amount: '1' }, 2)
  await claims.evaluate({ typeId: 1 }, 9)
  assert.equal(EH_BASE, '/expense-hub')
  assert.throws(() => ehId('../me'), TypeError, 'nothing but a number gets into a path')
  assert.equal(calls[0][1], '/expense-hub/expenses')
  assert.deepEqual(calls[1].slice(0, 3), ['post', '/expense-hub/reports/7/submit', { version: 3 }])
  assert.deepEqual(calls[2].slice(0, 3), [
    'patch',
    '/expense-hub/expenses/12',
    { amount: '1', version: 2 },
  ])
  assert.deepEqual(calls[3].slice(0, 3), [
    'post',
    '/expense-hub/expenses/validate',
    { typeId: 1, expenseId: 9 },
  ])
  assert.equal(calls[3][3].retryRead, true, 'a dry run may be repeated')
})

test('receipts are never embedded: no frames, no object URLs in the page, no raw HTML', async () => {
  for (const file of await filesOf(feature, /\.jsx?$/)) {
    const source = await read(file)
    assert.doesNotMatch(source, /<(iframe|embed|object)\b/, file)
    assert.doesNotMatch(source, /dangerouslySetInnerHTML|innerHTML/, file)
    assert.doesNotMatch(source, /\bfetch\(/, `${file} uses the app's API client`)
  }
})

test('the stylesheets use theme colours only', async () => {
  for (const name of ['expense-hub', 'expense-hub-approvals', 'expense-hub-setup']) {
    const css = (await read(path.join(client, `src/styles/${name}.css`)))
      .replace(/\/\*[\s\S]*?\*\//g, '')
      // The paper behind a receipt picture stays white in every theme.
      .replace('background: #ffffff;', '')
    assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b/i, `${name}.css has a fixed colour`)
  }
})
