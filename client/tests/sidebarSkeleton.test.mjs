// The sidebar (the app's left panel) loads the signed-in user's permissions
// after paint. Its placeholder must look like the navigation it replaces —
// icon tile, label, chevron and one open group — instead of page-content bars
// appended after the links, which read as stray boxes at the bottom.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8')

test('the sidebar renders a navigation-shaped skeleton while permissions load', async () => {
  const jsx = await read('src/components/layout/Sidebar.jsx')
  assert.match(jsx, /function SidebarNavigationSkeleton/, 'dedicated navigation skeleton')
  assert.match(
    jsx,
    /<nav id="primary-navigation"[\s\S]*?access\.status === 'loading'[\s\S]*?<SidebarNavigationSkeleton \/>/,
    'the skeleton replaces the navigation list while access loads',
  )
  assert.match(jsx, /zrv-sidebar-skeleton__row/)
  assert.match(jsx, /zrv-sidebar-skeleton__icon/)
  assert.match(jsx, /zrv-sidebar-skeleton__label/)
  assert.match(jsx, /zrv-sidebar-skeleton__chevron/)
  assert.match(jsx, /zrv-sidebar-skeleton__links/, 'one open group mirrors a real expanded domain')
  assert.match(jsx, /role="status"/)
  assert.match(jsx, /className="sr-only"/)
  assert.doesNotMatch(
    jsx,
    /ContentSkeleton label="Loading navigation"/,
    'no generic page skeleton inside the panel',
  )
  assert.doesNotMatch(
    jsx,
    /zrv-sidebar-access">\s*<ContentSkeleton/,
    'the error-message row is not reused for the loading state',
  )
})

test('the navigation skeleton CSS matches the real sidebar rows', async () => {
  const css = await read('src/styles/workspace.css')
  assert.match(
    css,
    /\.zrv-sidebar-skeleton__row\s*\{[^}]*grid-template-columns:\s*44px minmax\(0, 1fr\) 16px/,
    'same column grid as a real domain row',
  )
  assert.match(css, /\.zrv-sidebar-skeleton__row\s*\{[^}]*min-height:\s*50px/)
  assert.match(css, /\.zrv-sidebar-skeleton__icon\s*\{[^}]*width:\s*44px/)
  assert.match(css, /\.zrv-sidebar-skeleton__link\s*\{[^}]*min-height:\s*42px/)
  assert.match(css, /@keyframes zrv-sidebar-skeleton-shimmer/)
})
