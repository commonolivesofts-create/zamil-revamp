import { RouterProvider } from 'react-router'
import { router } from '@/app/router.jsx'

// Start downloading the page chunk(s) for the URL being opened now, in parallel
// with session restoration. Otherwise the guard renders the startup screen first
// and the lazy page only begins loading once /auth/me and /auth/csrf have returned.
// Guards still decide what renders; this only warms the module cache.
for (const { route } of router.state.matches ?? []) {
  route.element?.type?.preload?.()?.catch?.(() => {})
}

export default function App() {
  return <RouterProvider router={router} />
}
