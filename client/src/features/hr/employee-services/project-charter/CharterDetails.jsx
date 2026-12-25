import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { COMMON_TEXT } from '@/features/hr/recruitment/shared/text/commonText.js'
import { enDate } from '@/features/hr/recruitment/shared/hrFormat.js'
import {
  DetailFacts,
  DetailSection,
  DetailSkeleton,
} from '@/features/hr/recruitment/shared/components/ReportDrawer.jsx'
import { charterService } from './charterService.js'
import { MILESTONES, scheduleProgress } from './charterModel.js'

const service = charterService
const LOADING_SECTIONS = Object.freeze([
  {
    title: 'Project details',
    icon: 'clipboard-list',
    description: 'Complete saved record and project details',
    columns: 3,
    rows: 3,
  },
  {
    title: 'Purpose and deliverables',
    icon: 'list-checks',
    description: 'Purpose of the project and expected deliverables',
    columns: 1,
    rows: 3,
  },
  {
    title: 'Team and resources',
    icon: 'user-round',
    tone: 'mint',
    description: 'Project team and support resources',
    columns: 1,
    rows: 2,
  },
  {
    title: 'Stakeholders and preparation',
    icon: 'handshake',
    tone: 'amber',
    description: 'Stakeholders, customers and preparation',
    columns: 2,
    rows: 2,
  },
  {
    title: 'Milestones',
    icon: 'milestone',
    description: 'Project schedule and milestone progress',
    columns: 1,
    rows: 5,
  },
])
const present = (value) => value !== null && value !== undefined && String(value).trim() !== ''
const date = (value) => (present(value) ? enDate(String(value).slice(0, 10)) : COMMON_TEXT.dash)

// Rich drawer content for one project charter: the project details, the
// purpose and deliverables, the team and stakeholders, the preparation and
// the milestone schedule. Long project text is laid out as reading blocks and
// the seven milestones read as a check list with a progress bar.
export function CharterDetails({ row }) {
  const record = useResource(`hr-charter-report-detail:${row.charterId}`, (signal) =>
    service.getById(row.charterId, { signal }),
  )
  if (record.status === 'loading') return <DetailSkeleton sections={LOADING_SECTIONS} />
  return (
    <ResourceState
      resource={record}
      label="charter details"
      notFound="No saved charter details are available."
      isEmpty={() => false}
    >
      {(detail) => {
        const progress = scheduleProgress(detail.milestones ?? {})
        const percent = progress.total ? Math.round((progress.completed / progress.total) * 100) : 0
        const milestones = MILESTONES.map((item) => {
          const state = detail.milestones?.[item.key] ?? { start: false, complete: false }
          const status = state.complete ? 'Complete' : state.start ? 'Started' : 'Not started'
          return {
            key: item.key,
            label: item.label,
            status,
            tone: state.complete ? 'is-complete' : state.start ? 'is-started' : '',
            icon: state.complete ? 'circle-check' : state.start ? 'hourglass' : 'circle-dashed',
          }
        })
        return (
          <>
            <DetailSection
              label="Project details"
              icon="clipboard-list"
              title="Project details"
              description={`Complete saved record for ${detail.projectName || detail.charterId}`}
              bare
            >
              <DetailFacts
                columns={3}
                facts={[
                  ['Idea #', detail.ideaNum],
                  ['Project name', detail.projectName],
                  ['Business unit', detail.businessUnit],
                  ['Project manager', detail.projectManager],
                  ['Process owner', detail.processOwner],
                  ['Status', detail.status],
                  ['Expected start', date(detail.expectedStartDate)],
                  ['Expected end', date(detail.expectedEndDate)],
                  ['Created', date(detail.creationDate)],
                  ['Reward exists', detail.rewardExists ? 'Yes' : 'No'],
                ]}
              />
            </DetailSection>

            <DetailSection
              label="Purpose and deliverables"
              icon="list-checks"
              title="Purpose & deliverables"
              description="Purpose of the project and expected deliverables"
            >
              {present(detail.purpose) && (
                <div className="zrv-ir-detail-text">
                  <b>Purpose of project</b>
                  <p>{String(detail.purpose).trim()}</p>
                </div>
              )}
              {present(detail.expectedDeliverables) && (
                <div className="zrv-ir-detail-text">
                  <b>Expected deliverables</b>
                  <p>{String(detail.expectedDeliverables).trim()}</p>
                </div>
              )}
              {present(detail.processImpacted) && (
                <div className="zrv-ir-detail-text">
                  <b>Process impacted</b>
                  <p>{String(detail.processImpacted).trim()}</p>
                </div>
              )}
            </DetailSection>

            <DetailSection
              label="Team and resources"
              icon="user-round"
              title="Team & resources"
              description="Project team and support resources"
              tone="mint"
            >
              {present(detail.projectTeam) && (
                <div className="zrv-ir-detail-text">
                  <b>Project team</b>
                  <p>{String(detail.projectTeam).trim()}</p>
                </div>
              )}
              {present(detail.supportResources) && (
                <div className="zrv-ir-detail-text">
                  <b>Support resources</b>
                  <p>{String(detail.supportResources).trim()}</p>
                </div>
              )}
              {present(detail.specialNeeds) && (
                <div className="zrv-ir-detail-text">
                  <b>Special needs</b>
                  <p>{String(detail.specialNeeds).trim()}</p>
                </div>
              )}
            </DetailSection>

            <DetailSection
              label="Stakeholders and preparation"
              icon="handshake"
              title="Stakeholders & preparation"
              description="Stakeholders, customers and preparation"
              tone="amber"
            >
              {present(detail.keyStakeholders) && (
                <div className="zrv-ir-detail-text">
                  <b>Key stakeholders</b>
                  <p>{String(detail.keyStakeholders).trim()}</p>
                </div>
              )}
              <DetailFacts
                columns={2}
                facts={[
                  ['Final customer', detail.finalCustomer],
                  ['Prepared by', detail.preparedBy],
                ]}
              />
            </DetailSection>

            <DetailSection
              label="Milestones"
              icon="milestone"
              title="Milestones"
              description={`${progress.completed} of ${progress.total} complete · ${progress.started} started`}
            >
              <div className="zrv-ir-detail-progress">
                <div className="zrv-ir-detail-progress__bar" aria-hidden="true">
                  <i style={{ '--w': `${percent}%` }} />
                </div>
                <div className="zrv-ir-detail-progress__meta">
                  <span>
                    Started {progress.started} of {progress.total}
                  </span>
                  <span>
                    Completed {progress.completed} of {progress.total} · {percent}%
                  </span>
                </div>
              </div>
              <ul className="zrv-ir-detail-milestones">
                {milestones.map((item) => (
                  <li
                    key={item.key}
                    className={`zrv-ir-detail-milestone${item.tone ? ` ${item.tone}` : ''}`}
                  >
                    <span className="zrv-ir-detail-milestone__dot" aria-hidden="true">
                      <OrvexaIcon name={item.icon} size={13} />
                    </span>
                    <span className="zrv-ir-detail-milestone__label">{item.label}</span>
                    <span className="zrv-ir-detail-milestone__state">{item.status}</span>
                  </li>
                ))}
              </ul>
            </DetailSection>
          </>
        )
      }}
    </ResourceState>
  )
}
