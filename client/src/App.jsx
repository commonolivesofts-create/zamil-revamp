import { matchRoutes, RouterProvider } from 'react-router'
import { router } from '@/app/router.jsx'
import { safeReturnTo } from '@/config/authRouting.js'
import LoginEntrance from '@/features/login-entrance/LoginEntrance.jsx'

const preloadPages = (matches) => {
  for (const { route } of matches ?? []) {
    route.element?.type?.preload?.()?.catch?.(() => {})
  }
}

// Start downloading the page chunk(s) for the URL being opened now, in parallel
// with session restoration. Otherwise the guard renders the startup screen first
// and the lazy page only begins loading once /auth/me and /auth/csrf have returned.
// Guards still decide what renders; this only warms the module cache.
preloadPages(router.state.matches)

// The same for the page a visitor lands on after signing in, fetched while they type.
const preloadSignInDestination = () =>
  preloadPages(matchRoutes(router.routes, safeReturnTo(router.state.location.state?.from)))

export default function App() {
  return (
    <>
      <RouterProvider router={router} />
      <LoginEntrance preloadDestination={preloadSignInDestination} />
    </>
  )
}
