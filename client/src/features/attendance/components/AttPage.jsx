import { RecruitmentHeader } from '@/features/hr/recruitment/shared/components/RecruitmentShell.jsx'
import { ATT_BREADCRUMB } from '../attFormat.js'
import '@/styles/hr-recruitment.css'
import '@/styles/hr-recruitment-responsive.css'
import '@/styles/attendance.css'

/**
 * An Attendance page in the HR module's frame (`zrv-hr`): breadcrumb Human resources ›
 * Attendance, title, optional subtitle and header actions, like ThPage and the Talent pages.
 * Access is the route's permission (central RBAC); there is no hub profile to resolve.
 *
 * `bare`: the page draws its own header (InsightReport report pages, the dashboard masthead);
 * AttPage then only loads the shared styles.
 */
export default function AttPage({
  title,
  subtitle,
  actions,
  bare = false,
  variant = 'report',
  children,
}) {
  if (bare) return children
  return (
    <div className={`zrv-hr zrv-hr--${variant} att-page`}>
      <RecruitmentHeader
        title={title}
        subtitle={subtitle}
        breadcrumb={ATT_BREADCRUMB}
        rightContent={actions ? <div className="att-head-actions">{actions}</div> : null}
      />
      {children}
    </div>
  )
}
