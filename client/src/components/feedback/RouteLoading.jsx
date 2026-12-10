
import { lazy, Suspense } from 'react'
import { useLocation } from 'react-router'

import { findAppRoute } from '@/config/appNavigation.js'

import ContentSkeleton from './ContentSkeleton.jsx'

import DashboardSkeleton from '@/features/dashboard/components/DashboardSkeleton.jsx'

// The HR dashboard skeletons import their dashboards' stylesheets (~350 KB of
// CSS). Loading them lazily keeps that CSS out of the entry bundle, which every
// page (login included) downloads before first paint.
const RecruitmentDashboardSkeleton = lazy(
  () => import('@/features/hr/recruitment/recruitment-dashboard/RecruitmentDashboardSkeleton.jsx'),
)

const TalentDashboardSkeleton = lazy(
  () => import('@/features/hr/talent-management/talent-dashboard/TalentDashboardSkeleton.jsx'),
)

// A lazy skeleton must not suspend the route's own boundary (it is that
// boundary's fallback), so it gets its own with the generic dashboard shape.
function LazySkeleton({ children }) {
  return (
    <Suspense fallback={<ContentSkeleton variant="dashboard" label="Loading page" pageChrome stats />}>
      {children}
    </Suspense>
  )
}

import { skeletonVariant } from './routeSkeletons.js'

import './RouteLoading.css'

export default function RouteLoading() {
  const { pathname, search } = useLocation()

  const normalizedPath =
    pathname.replace(/\/+$/, '') || '/'

  const isAtlasView =
    new URLSearchParams(search).get('view') === 'atlas'

  // Main digital workspace dashboard.
  if (normalizedPath === '/dashboard' && !isAtlasView) {
    return (
      <div className="zrv-route-loading">
        <DashboardSkeleton />
      </div>
    )
  }

  // Recruitment dashboard.
  if (normalizedPath === '/hr/recruitment/dashboard') {
    return (
      <div className="zrv-route-loading">
        <LazySkeleton>
          <RecruitmentDashboardSkeleton />
        </LazySkeleton>
      </div>
    )
  }

  // Talent management dashboard.
  if (
    normalizedPath === '/hr/talent-management/dashboard'
  ) {
    return (
      <div className="zrv-route-loading">
        <LazySkeleton>
          <TalentDashboardSkeleton />
        </LazySkeleton>
      </div>
    )
  }

  // Preserve existing loading for all remaining routes.
  const route = findAppRoute(pathname)

  const variant = skeletonVariant(route)

  const stats = route?.section === 'human-resources'

  return (
    <div className="zrv-route-loading">
      <ContentSkeleton
        variant={variant}
        label="Loading page"
        pageChrome
        stats={stats}
        rows={
          variant === 'list' || variant === 'split'
            ? 6
            : undefined
        }
      />
    </div>
  )
}
