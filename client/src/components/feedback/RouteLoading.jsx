
import { useLocation } from 'react-router'

import { findAppRoute } from '@/config/appNavigation.js'

import ContentSkeleton from './ContentSkeleton.jsx'

import DashboardSkeleton from '@/features/dashboard/components/DashboardSkeleton.jsx'

import RecruitmentDashboardSkeleton from '@/features/hr/recruitment/recruitment-dashboard/RecruitmentDashboardSkeleton.jsx'

import TalentDashboardSkeleton from '@/features/hr/talent-management/talent-dashboard/TalentDashboardSkeleton.jsx'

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
        <RecruitmentDashboardSkeleton />
      </div>
    )
  }

  // Talent management dashboard.
  if (
    normalizedPath === '/hr/talent-management/dashboard'
  ) {
    return (
      <div className="zrv-route-loading">
        <TalentDashboardSkeleton />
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
