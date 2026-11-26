import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import usePermissions from '@/features/access/usePermissions.js'
import { AdminPage, Panel, ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { StatTile } from '../components/Wf2Ui.jsx'
import { PATHS, WF2 } from '../wf2Model.js'
import { wf2Service } from '../wf2Service.js'

const sum = (counts, states) => states.reduce((total, state) => total + (counts[state] ?? 0), 0)

const SETUP_STEPS = [
  ['Register the form', 'Code, owner, module and the events that start approval.'],
  ['Map its data', 'Connect the record, requester, department and values used by rules and emails.'],
  ['Design the workflow', 'Levels, approvers (fixed or dynamic), conditions, actions and FYI.'],
  ['Simulate and review', 'Test sample records, then an independent reviewer approves.'],
  ['Publish and go live', 'Publish the version, then switch live execution on per form.'],
]

// Workflow Manager V2 overview (GET /workflow-manager-v2/overview, OVERVIEW:VIEW): persisted
// configuration counts and the setup sequence. Tiles link only where the user may open the list.
export default function Wf2OverviewPage() {
  const { can } = usePermissions()
  const overview = useResource('wf2-overview', (signal) => wf2Service.getOverview({ signal }))

  return (
    <AdminPage
      eyebrow="Workflow Manager V2"
      title="Overview"
      description="One reusable approval engine for your forms. Register a form, map its data, design a workflow once and reuse it across forms."
      actions={
        can(WF2.FORMS_CREATE) && (
          <Link className="btn-primary zrv-wf2-primary-action" to={PATHS.newForm}>
            <OrvexaIcon name="plus" className="size-4" /> Register form
          </Link>
        )
      }
    >
      <ResourceState resource={overview} label="overview" empty="No data." isEmpty={() => false} loadingVariant="content" skeletonPageChrome={false}>
        {(data) => (
          <div className="zrv-wf2-stats">
            <StatTile
              icon="file-stack"
              label="Registered forms"
              value={data.forms.total}
              meta={`${data.forms.active} active · ${data.forms.runtimeEnabled} live`}
              to={can(WF2.FORMS_VIEW) ? PATHS.forms : undefined}
            />
            <StatTile
              icon="git-branch"
              label="Workflows"
              value={data.workflows.total}
              meta={`${data.workflows.versions.PUBLISHED ?? 0} published · ${sum(data.workflows.versions, ['DRAFT', 'REVIEW', 'APPROVED'])} in progress`}
              to={can(WF2.WORKFLOWS_VIEW) ? PATHS.workflows : undefined}
            />
            <StatTile
              icon="database"
              label="Data mappings"
              value={sum(data.mappings, ['DRAFT', 'REVIEW', 'APPROVED', 'PUBLISHED'])}
              meta={`${data.mappings.PUBLISHED ?? 0} published`}
            />
            <StatTile
              icon="mail"
              label="Email templates"
              value={data.templates.total}
              meta={`${data.templates.versions.PUBLISHED ?? 0} published`}
              to={can(WF2.TEMPLATES_VIEW) ? PATHS.templates : undefined}
            />
            <StatTile icon="clipboard-check" label="Waiting for review" value={data.pendingReviews} meta="Versions in review or approved" />
            <StatTile
              icon="user-round-check"
              label="Delegations"
              meta="Active now or upcoming"
              value={data.delegations.current}
              to={can(WF2.DELEGATION_ADMIN_VIEW) ? PATHS.delegations : can(WF2.MY_DELEGATIONS_VIEW) ? PATHS.myDelegations : undefined}
            />
          </div>
        )}
      </ResourceState>

      <Panel title="How a form gets its workflow" description="Every step is checked before the next one; publishing alone never starts live approvals.">
        <ol className="zrv-wf2-steps">
          {SETUP_STEPS.map(([title, detail]) => (
            <li key={title}>
              <b>{title}</b>
              <small>{detail}</small>
            </li>
          ))}
        </ol>
      </Panel>
    </AdminPage>
  )
}
