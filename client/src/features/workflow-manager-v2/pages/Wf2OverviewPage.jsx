import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import usePermissions from '@/features/access/usePermissions.js'
import { Panel, ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { StatTile, Wf2Page } from '../components/Wf2Ui.jsx'
import { PATHS, WF2 } from '../wf2Model.js'
import { wf2Service } from '../wf2Service.js'

const sum = (counts, states) => states.reduce((total, state) => total + (counts[state] ?? 0), 0)

// The one-time set-up of a form, in order, each linked to where it is done. No step needs
// someone else's approval.
const STEPS = [
  { title: 'Register the form', detail: 'Pick it from the permission catalogue.', to: PATHS.forms, key: WF2.FORMS_VIEW, link: 'Forms' },
  { title: 'Map its data', detail: 'Find its record and values, then publish.', to: PATHS.forms, key: WF2.FORMS_VIEW, link: 'Open a form' },
  { title: 'Set up the emails', detail: 'Which email people get at each moment.', to: PATHS.templates, key: WF2.TEMPLATES_VIEW, link: 'Email templates' },
  { title: 'Design the workflow', detail: 'Who approves, in which order.', to: PATHS.workflows, key: WF2.WORKFLOWS_VIEW, link: 'Workflows' },
  { title: 'Simulate and publish', detail: 'Try a real request, then publish. No approval needed.', to: PATHS.workflows, key: WF2.WORKFLOWS_VIEW, link: 'Workflows' },
  { title: 'Go live', detail: 'Switch the form on when it is ready.', to: PATHS.forms, key: WF2.FORMS_VIEW, link: 'Forms' },
]

// Shortcuts by role; only the ones the user may open are shown.
const SHORTCUTS = [
  { icon: 'inbox', title: 'My approvals', detail: 'Requests waiting for you', to: PATHS.worklist, key: WF2.WORKLIST_VIEW },
  { icon: 'file-stack', title: 'Forms', detail: 'Register, map and switch on', to: PATHS.forms, key: WF2.FORMS_VIEW },
  { icon: 'git-branch', title: 'Workflows', detail: 'Design and publish routes', to: PATHS.workflows, key: WF2.WORKFLOWS_VIEW },
  { icon: 'mail', title: 'Email templates', detail: 'Messages for each event', to: PATHS.templates, key: WF2.TEMPLATES_VIEW },
  { icon: 'activity', title: 'Monitoring', detail: 'Every request and what is late', to: PATHS.monitor, key: WF2.MONITOR_VIEW },
]

// Workflow Manager V2 home (OVERVIEW:VIEW): headline numbers, how a form gets its approval
// route, and shortcuts to the screens the user may open.
export default function Wf2OverviewPage() {
  const { can } = usePermissions()
  const overview = useResource('wf2-overview', (signal) => wf2Service.getOverview({ signal }))
  const shortcuts = SHORTCUTS.filter((s) => can(s.key))

  return (
    <Wf2Page
      eyebrow="Workflow Manager V2 · Overview"
      title="Workflow Manager"
      description="Set up an approval route once and reuse it for every form that needs it."
      actions={
        can(WF2.FORMS_CREATE) && (
          <Link className="btn-primary" to={PATHS.newForm}>
            <OrvexaIcon name="plus" className="size-4" /> Register form
          </Link>
        )
      }
    >
      <ResourceState resource={overview} label="overview" empty="No data." isEmpty={() => false} loadingVariant="dashboard" skeletonPageChrome={false}>
        {(data) => (
          <div className="zrv-wf2-stats">
            <StatTile icon="file-stack" label="Forms" value={data.forms.total} meta={`${data.forms.runtimeEnabled} live`} to={can(WF2.FORMS_VIEW) ? PATHS.forms : undefined} />
            <StatTile
              icon="git-branch"
              label="Workflows"
              value={data.workflows.total}
              meta={`${data.workflows.versions.PUBLISHED ?? 0} published`}
              to={can(WF2.WORKFLOWS_VIEW) ? PATHS.workflows : undefined}
            />
            <StatTile icon="database" label="Data mappings" value={sum(data.mappings, ['DRAFT', 'REVIEW', 'APPROVED', 'PUBLISHED'])} meta={`${data.mappings.PUBLISHED ?? 0} published`} />
            <StatTile
              icon="mail"
              label="Email templates"
              value={data.templates.total}
              meta={`${data.templates.versions.PUBLISHED ?? 0} published`}
              to={can(WF2.TEMPLATES_VIEW) ? PATHS.templates : undefined}
            />
            <StatTile icon="clipboard-check" label="Left in review" value={data.pendingReviews} meta="From before reviews were removed — publish them" />
            <StatTile
              icon="user-round-check"
              label="Delegations"
              value={data.delegations.current}
              meta="Active or upcoming"
              to={can(WF2.DELEGATION_ADMIN_VIEW) ? PATHS.delegations : can(WF2.MY_DELEGATIONS_VIEW) ? PATHS.myDelegations : undefined}
            />
          </div>
        )}
      </ResourceState>

        <Panel title="How it works" description="Each step is checked before the next. Publishing never starts live approvals on its own.">
          <ol className="zrv-wf2-track">
            {STEPS.map((step) => (
              <li key={step.title}>
                <b>{step.title}</b>
                <small>{step.detail}</small>
                {can(step.key) && (
                  <Link className="zrv-admin-link" to={step.to}>
                    {step.link} →
                  </Link>
                )}
              </li>
            ))}
          </ol>
        </Panel>
        {shortcuts.length > 0 && (
          <Panel title="Go to">
            <ul className="zrv-wf2-links">
              {shortcuts.map((s) => (
                <li key={s.title}>
                  <Link to={s.to}>
                    <OrvexaIcon name={s.icon} />
                    <span>
                      <b>{s.title}</b>
                      <small>{s.detail}</small>
                    </span>
                    <OrvexaIcon name="chevron-right" className="size-4" />
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
        )}
    </Wf2Page>
  )
}
