import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { COMMON_TEXT } from '../../recruitment/shared/text/commonText.js'
import { enDate } from '../../recruitment/shared/hrFormat.js'
import {
  DetailFacts,
  DetailSection,
  DetailSkeleton,
} from '../../recruitment/shared/components/ReportDrawer.jsx'
import { STATUS_TEXT } from '../../employee-services/shared/formRecords.js'
import { rewardService } from './rewardService.js'
import { DEPARTMENT_TEXT, ratingSummary } from './rewardModel.js'

const RATING_TEXT = Object.freeze({
  A: 'At Standard',
  AS: 'Above Standard',
  CS: 'Close to Standard',
  BS: 'Below Standard',
})
const RATING_CODES = Object.freeze(['AS', 'A', 'CS', 'BS'])
// Mirrors the sections rendered below so the loading state has the same shape.
const LOADING_SECTIONS = Object.freeze([
  {
    title: 'Nomination details',
    icon: 'clipboard-list',
    description: 'Complete saved record and nomination details',
    columns: 3,
    rows: 2,
  },
  {
    title: 'Nominee profile',
    icon: 'user-round',
    tone: 'mint',
    description: 'Nominee details from the saved record',
    columns: 3,
    rows: 2,
  },
  {
    title: 'Ratings and evidence',
    icon: 'list-checks',
    description: 'Every area with its rating and evidence',
    columns: 2,
    rows: 4,
  },
  {
    title: 'Overall feedback',
    icon: 'trophy',
    tone: 'amber',
    description: 'Overall rating and the nomination remark',
    columns: 2,
    rows: 1,
  },
])
const date = (value) => (value ? enDate(String(value).slice(0, 10)) : COMMON_TEXT.dash)
const text = (value) => value || COMMON_TEXT.dash
const ratingLabel = (code) => (code ? `${code} · ${RATING_TEXT[code] ?? code}` : COMMON_TEXT.dash)

// Rich drawer content for one reward nomination: the nomination details, the
// nominee profile, a rating distribution with every area's rating and
// evidence, and the overall feedback with its remark.
export function RewardDetails({ row }) {
  const record = useResource(`hr-reward-report-detail:${row.nominationId}`, (signal) =>
    rewardService.getById(row.nominationId, { signal }),
  )
  if (record.status === 'loading') return <DetailSkeleton sections={LOADING_SECTIONS} />
  return (
    <ResourceState
      resource={record}
      label="nomination details"
      notFound="No saved nomination details are available."
      isEmpty={() => false}
    >
      {(detail) => {
        const employee = detail.employee ?? {}
        const lines = detail.lines ?? []
        const summary = ratingSummary(lines)
        const distribution = RATING_CODES.map((code) => ({
          code,
          count: summary.counts[code] ?? 0,
        }))
        const peak = Math.max(1, ...distribution.map((item) => item.count))
        const department = DEPARTMENT_TEXT[detail.department]?.name
        const evidence = lines
          .map((line) => ({
            key: line.lineNumber,
            label: line.criterion || `Area ${line.lineNumber + 1}`,
            remark: String(line.remark ?? '').trim(),
          }))
          .filter((item) => item.remark)
        const hasRatings = lines.length > 0
        return (
          <>
            <DetailSection
              label="Nomination details"
              icon="clipboard-list"
              title="Nomination details"
              description={`Complete saved record for ${detail.requestNo || detail.nominationId}`}
              bare
            >
              <DetailFacts
                columns={3}
                facts={[
                  ['Request no.', detail.requestNo],
                  ['Status', STATUS_TEXT[detail.status] ?? detail.status],
                  ['Section', department],
                  ['Effective date', date(detail.activityDate)],
                  ['Created', date(detail.createdAt)],
                  ...(row.requestor ? [['Requested by', row.requestor]] : []),
                ]}
              />
            </DetailSection>

            <DetailSection
              label="Nominee profile"
              icon="user-round"
              title="Nominee profile"
              description={text(employee.name)}
              tone="mint"
            >
              <DetailFacts
                columns={3}
                facts={[
                  ['Employee', employee.name],
                  ['Employee number', employee.employeeNumber],
                  ['Position', employee.position],
                  ['Department', employee.departmentName],
                  ['Email', employee.email],
                ]}
              />
            </DetailSection>

            {hasRatings && (
              <DetailSection
                label="Ratings and evidence"
                icon="list-checks"
                title="Ratings & evidence"
                description={`${summary.rated} of ${summary.total} areas rated`}
              >
                <ul className="zrv-ir-detail-ratings" aria-label="Rating distribution">
                  {distribution.map((item) => (
                    <li key={item.code} className="zrv-ir-detail-rating">
                      <span className="zrv-ir-detail-rating__label">
                        {item.code} · {RATING_TEXT[item.code]}
                      </span>
                      <span className="zrv-ir-detail-rating__track" aria-hidden="true">
                        <i style={{ '--w': `${(item.count / peak) * 100}%` }} />
                      </span>
                      <span className="zrv-ir-detail-rating__value">{item.count}</span>
                    </li>
                  ))}
                </ul>
                <ul className="zrv-ir-detail-lines">
                  {lines.map((line) => (
                    <li key={line.lineNumber} className="zrv-ir-detail-line">
                      <span className="zrv-ir-detail-line__label">
                        {line.criterion || `Area ${line.lineNumber + 1}`}
                      </span>
                      <span className="zrv-ir-detail-line__value">{ratingLabel(line.rating)}</span>
                    </li>
                  ))}
                </ul>
                {evidence.map((item) => (
                  <div key={item.key} className="zrv-ir-detail-note">
                    <b>{item.label} — evidence: </b>
                    {item.remark}
                  </div>
                ))}
              </DetailSection>
            )}

            <DetailSection
              label="Overall feedback"
              icon="trophy"
              title="Overall feedback"
              description="Overall rating and the nomination remark"
              tone="amber"
            >
              <div className="zrv-ir-detail-total">
                <span className="zrv-ir-detail-total__pair">
                  <small>Overall feedback</small>
                  <b>{ratingLabel(detail.overallRating)}</b>
                </span>
                <span className="zrv-ir-detail-total__pair">
                  <small>Areas rated</small>
                  <b>
                    {summary.rated} of {summary.total}
                  </b>
                </span>
              </div>
              <div className="zrv-ir-detail-text">
                <b>Remark</b>
                <p>{text(detail.remark)}</p>
              </div>
            </DetailSection>
          </>
        )
      }}
    </ResourceState>
  )
}
