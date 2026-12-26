import { preload } from 'react-dom'
import { Outlet, useLocation } from 'react-router'

// The sign-in background (styles/auth.css) is otherwise discovered only after the lazy
// LoginPage chunk and its stylesheet have loaded; this layout is in the entry bundle, so
// the hint starts the download in parallel with them.
const LOGIN_BACKGROUND = '/assets/zamil-plastics-entrance.webp'

// Original sign-in and recovery pages own their distinct auth-shell/system-state markup.
// A shared wrapper would change the purchased template's CSS selectors and layout.
export default function AuthLayout() {
  const { pathname } = useLocation()
  if (pathname.replace(/\/+$/, '') === '/login') {
    preload(LOGIN_BACKGROUND, { as: 'image', fetchPriority: 'high' })
  }
  return <Outlet />
}
