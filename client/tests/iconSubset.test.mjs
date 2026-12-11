import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildSubset, pascalCase } from '../scripts/build-icon-subset.mjs'
import { ICONS } from '../src/components/icons/lucideIcons.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

async function sources(dir) {
  const entries = await readdir(dir, { withFileTypes: true })
  const files = await Promise.all(
    entries.map((entry) => {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) return sources(full)
      return /\.jsx?$/.test(entry.name) ? [full] : []
    }),
  )
  return files.flat()
}

test('the bundled icon subset is up to date with the icon names in src/', async () => {
  const current = await readFile(path.join(root, 'src/components/icons/lucideIcons.js'), 'utf8')
  assert.equal(current, buildSubset(), 'run: node scripts/build-icon-subset.mjs')
})

test('every literal icon name in JSX and configuration has a bundled icon', async () => {
  const missing = new Set()
  for (const file of await sources(path.join(root, 'src'))) {
    const source = await readFile(file, 'utf8')
    const names = [
      ...source.matchAll(/<OrvexaIcon[^>]*?\bname=["']([a-z0-9-]+)["']/g),
      ...source.matchAll(/\bicon:\s*["']([a-z0-9-]+)["']/g),
      ...source.matchAll(/\bicon=["']([a-z0-9-]+)["']/g),
    ].map(([, name]) => name)
    for (const name of names)
      if (!ICONS[pascalCase(name)]) missing.add(`${name} (${path.relative(root, file)})`)
  }
  assert.deepEqual([...missing], [])
})
