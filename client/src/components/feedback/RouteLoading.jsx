import { useLocation } from 'react-router'

import { findAppRoute } from '@/config/appNavigation.js'

import ContentSkeleton from './ContentSkeleton.jsx'
import RecruitmentRouteSkeleton from './RecruitmentRouteSkeleton.jsx'

import DashboardSkeleton from '@/features/dashboard/components/DashboardSkeleton.jsx'
import RecruitmentDashboardSkeleton from '@/features/hr/recruitment/recruitment-dashboard/RecruitmentDashboardSkeleton.jsx'
import TalentDashboardSkeleton from '@/features/hr/talent-management/talent-dashboard/TalentDashboardSkeleton.jsx'

import { skeletonVariant } from './routeSkeletons.js'

import './RouteLoading.css'

// HR form routes that render RecruitmentLoader. The route fallback uses the
// same header, flow and body shape as the loader's own loading frame, so the
// user sees one skeleton instead of a generic skeleton followed by a page one.
const RECRUITMENT_FORM_ROUTES = new Set([
  'hr-requisition',
  'hr-requisition-record',
  'hr-interview',
  'hr-interview-record',
  'hr-offer',
  'hr-offer-record',
  'hr-orientation',
  'hr-orientation-record',
  'hr-probation',
  'hr-probation-record',
  'hr-record-change',
  'hr-record-change-record',
  'hr-transfer',
  'hr-transfer-record',
  'hr-appraisal',
  'hr-appraisal-record',
  'hr-reward',
  'hr-reward-record',
  'hr-idea',
  'hr-idea-record',
  'hr-clearance',
  'hr-clearance-record',
  'hr-charter',
  'hr-charter-record',
  'hr-salary-certificate',
  'hr-salary-certificate-record',
  'hr-business-visa',
  'hr-business-visa-record',
  'hr-business-visa-letter',
  'hr-business-visa-letter-record',
  'hr-tourist-visa',
  'hr-tourist-visa-record',
  'hr-warning-letter',
  'hr-warning-letter-record',
  'qt-tool-trial',
  'qt-tool-trial-record',
  'qt-tool-trial-consumption',
  'qt-trial',
  'qt-trial-record',
  'qt-trial-consumption',
  'qt-validation',
  'qt-validation-record',
  'qt-validation-consumption',
])

const FLOW_STEP = Object.freeze({
  'hr-requisition': 0,
  'hr-requisition-record': 0,
  'hr-interview': 1,
  'hr-interview-record': 1,
  'hr-offer': 2,
  'hr-offer-record': 2,
  'hr-orientation': 3,
  'hr-orientation-record': 3,
  'hr-probation': 4,
  'hr-probation-record': 4,
})

export default function RouteLoading() {
  const { pathname, search } = useLocation()

  const normalizedPath = pathname.replace(/\/+$/, '') || '/'

  const isAtlasView = new URLSearchParams(search).get('view') === 'atlas'

  // Main digital workspace dashboard.
  if (normalizedPath === '/dashboard' && !isAtlasView) {
    return (
      <div className="zrv-route-loading">
        <DashboardSkeleton />
      </div>
    )
  }

  // Recruitment dashboard: the exact dashboard skeleton, imported eagerly so
  // it never sits behind a second generic skeleton.
  if (normalizedPath === '/hr/recruitment/dashboard') {
    return (
      <div className="zrv-route-loading">
        <RecruitmentDashboardSkeleton />
      </div>
    )
  }

  // Talent management dashboard: the exact skeleton, with no nested fallback.
  if (normalizedPath === '/hr/talent-management/dashboard') {
    return (
      <div className="zrv-route-loading">
        <TalentDashboardSkeleton />
      </div>
    )
  }

  const route = findAppRoute(pathname)

  // HR forms: match the RecruitmentLoader frame instead of the generic form.
  if (RECRUITMENT_FORM_ROUTES.has(route?.id)) {
    return (
      <div className="zrv-route-loading">
        <RecruitmentRouteSkeleton
          flow={route.id in FLOW_STEP}
          current={FLOW_STEP[route.id] ?? 0}
          label={`Loading ${route?.label ?? 'page'}`}
        />
      </div>
    )
  }

  // Survey form: match its page skeleton (form variant, no flow stepper).
  if (route?.id === 'hr-survey-form') {
    return (
      <div className="zrv-route-loading">
        <RecruitmentRouteSkeleton flow={false} label="Loading Employee survey" />
      </div>
    )
  }

  const variant = skeletonVariant(route)

  const stats = ['human-resources', 'quality-technical'].includes(route?.section)

  return (
    <div className="zrv-route-loading">
      <ContentSkeleton
        variant={variant}
        label="Loading page"
        pageChrome
        stats={stats}
        rows={variant === 'list' || variant === 'split' ? 6 : undefined}
      />
    </div>
  )
}
