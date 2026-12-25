import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { COMMON_TEXT } from '../../recruitment/shared/text/commonText.js'
import { enDate } from '../../recruitment/shared/hrFormat.js'
import {
  DetailFacts,
  DetailSection,
  DetailSkeleton,
} from '../../recruitment/shared/components/ReportDrawer.jsx'
import { BandBar } from '../../recruitment/shared/components/InsightCards.jsx'
import {
  APPRAISAL_TEXT as T,
  ES_COMMON_TEXT as C,
} from '../../employee-services/shared/hrEmployeeServicesText.js'
import { hrEmployeeServices } from '../../employee-services/shared/hrEmployeeServicesService.js'
import { DEFAULT_SCALE, ratedCount } from './appraisalModel.js'

const service = hrEmployeeServices.appraisals
const GRADE_TITLES = Object.freeze({
  A: 'Consistently Exceeds',
  B: 'Meets and Exceeds',
  C: 'Successfully Meets',
  D: 'Meets Some',
  E: 'Below Expectations',
})
const GRADE_TONE = Object.freeze({
  A: 'primary',
  B: 'mint',
  C: 'amber',
  D: 'bad',
  E: 'bad',
})
// Mirrors the sections rendered below so the loading state has the same shape.
const LOADING_SECTIONS = Object.freeze([
  {
    title: 'Appraisal details',
    icon: 'clipboard-list',
    description: 'Complete saved record and review details',
    columns: 3,
    rows: 2,
  },
  {
    title: 'Employee profile',
    icon: 'user-round',
    tone: 'mint',
    description: 'Employee details from the saved record',
    columns: 3,
    rows: 3,
  },
  {
    title: 'Result and development',
    icon: 'gauge',
    tone: 'amber',
    description: 'Rating, grade, goals and training',
    columns: 3,
    rows: 2,
  },
  {
    title: 'Criteria ratings',
    icon: 'list-checks',
    description: 'All 20 criteria with their ratings',
    columns: 2,
    rows: 10,
  },
  {
    title: 'Meeting and remarks',
    icon: 'message-square',
    description: 'Remarks and signatures from the review meeting',
    columns: 2,
    rows: 2,
  },
])
const date = (value) => (value ? enDate(String(value).slice(0, 10)) : COMMON_TEXT.dash)
const text = (value) => value || COMMON_TEXT.dash
const lines = (values) => (values ?? []).map((value) => String(value ?? '').trim()).filter(Boolean)
const signed = (value) => {
  if (!value) return 'Not signed'
  const image = typeof value === 'string' ? null : value.image
  const when = typeof value === 'string' ? value : value.date
  if (image) return when ? `Signed · ${date(when)}` : 'Signed'
  return when ? `Signed · ${date(when)}` : 'Not signed'
}

// Rich drawer content for one appraisal: the result with its average against
// the rating scale, the employee profile, all 20 criteria as rating meters
// (with their explanations) and the meeting remarks and signatures.
export function AppraisalDetails({ row }) {
  const record = useResource(`hr-appraisal-report-detail:${row.appraisalId}`, async (signal) => {
    const [detail, lookups] = await Promise.all([
      service.getById(row.appraisalId, { signal }),
      // The criteria labels come from the lookups; if that load fails the
      // ratings still show (by code) instead of hiding the whole record.
      hrEmployeeServices.performance.lookups({ signal }).catch(() => null),
    ])
    return { detail, lookups }
  })
  if (record.status === 'loading') return <DetailSkeleton sections={LOADING_SECTIONS} />
  return (
    <ResourceState
      resource={record}
      label="appraisal details"
      notFound="No saved appraisal details are available."
      isEmpty={() => false}
    >
      {({ detail, lookups }) => {
        const employee = detail.employee ?? {}
        const criteria =
          lookups?.criteria ??
          Object.keys(detail.ratings ?? {})
            .sort()
            .map((code) => ({ code, label: code }))
        const scale = lookups?.scale?.length ? lookups.scale : DEFAULT_SCALE
        const bands = [...scale]
          .sort((left, right) => left.min - right.min)
          .map((item) => [item.min, item.grade])
        const rated = criteria.length ? ratedCount(detail.ratings ?? {}, criteria) : 0
        const ratingText =
          detail.rating == null ? COMMON_TEXT.dash : Number(detail.rating).toFixed(2)
        const band = scale.find((item) => item.grade === detail.grade) ?? null
        const bandTitle = band?.title ?? (detail.grade ? GRADE_TITLES[detail.grade] : null)
        const explanations = criteria
          .map((item) => [item, String(detail.ratings?.[item.code]?.explanation ?? '').trim()])
          .filter(([, explanation]) => explanation)
        const goals = lines(detail.goals)
        const training = lines(detail.training)
        const hasResult =
          detail.rating != null || detail.grade != null || goals.length > 0 || training.length > 0
        const hasMeeting = Boolean(
          String(detail.employeeRemarks ?? '').trim() ||
          String(detail.appraiserRemarks ?? '').trim() ||
          detail.signatures?.employee ||
          detail.signatures?.appraiser,
        )
        return (
          <>
            <DetailSection
              label="Appraisal details"
              icon="clipboard-list"
              title="Appraisal details"
              description={`Complete saved record for ${detail.appraisalNumber || detail.appraisalId}`}
              bare
            >
              <DetailFacts
                columns={3}
                facts={[
                  ['Appraisal no.', detail.appraisalNumber],
                  ['Status', C.status[detail.status] ?? detail.status],
                  [T.employeeStep.period, detail.periodCode],
                  [T.employeeStep.info.appraiser, detail.appraiser?.name],
                  ['Updated', date(detail.updatedAt)],
                ]}
              />
            </DetailSection>

            <DetailSection
              label="Employee profile"
              icon="user-round"
              title="Employee profile"
              description={text(employee.name)}
              tone="mint"
            >
              <DetailFacts
                columns={3}
                facts={[
                  [T.card.employee, employee.name],
                  [T.employeeStep.info.employeeNumber, employee.employeeNumber],
                  [T.employeeStep.info.jobTitle, employee.jobTitle],
                  [T.employeeStep.info.grade, employee.grade],
                  [T.employeeStep.info.company, employee.companyName],
                  [T.employeeStep.info.department, employee.departmentName],
                  [
                    T.employeeStep.info.yearsCompany,
                    employee.yearsInCompany == null
                      ? COMMON_TEXT.dash
                      : String(employee.yearsInCompany),
                  ],
                  [
                    T.employeeStep.info.yearsPosition,
                    employee.yearsInPosition == null
                      ? COMMON_TEXT.dash
                      : String(employee.yearsInPosition),
                  ],
                  ['Joined', date(employee.joinedDate)],
                  ...(employee.positionDate
                    ? [['In current position since', date(employee.positionDate)]]
                    : []),
                ]}
              />
            </DetailSection>

            {hasResult && (
              <DetailSection
                label="Result and development"
                icon="gauge"
                title="Result & development"
                description="Rating against the scale, goals and training"
                tone="amber"
              >
                <div className="zrv-ir-detail-scores">
                  <BandBar
                    name="Average rating"
                    value={detail.rating == null ? undefined : Number(detail.rating)}
                    max={5}
                    bands={bands}
                    label={bandTitle ?? (detail.grade ? `Grade ${detail.grade}` : 'Not graded yet')}
                    tone={GRADE_TONE[detail.grade] ?? 'mint'}
                  />
                </div>
                <DetailFacts
                  columns={3}
                  facts={[
                    [T.resultStep.rating, ratingText],
                    [T.resultStep.grade, detail.grade ?? COMMON_TEXT.dash],
                    [
                      'Grade band',
                      detail.grade
                        ? bandTitle
                          ? `${detail.grade} · ${bandTitle}`
                          : detail.grade
                        : COMMON_TEXT.dash,
                    ],
                    ['Criteria rated', `${rated} of ${criteria.length}`],
                  ]}
                />
                {(goals.length > 0 || training.length > 0) && (
                  <ul className="zrv-ir-detail-lines">
                    {goals.map((goal, index) => (
                      <li key={`goal-${index}`} className="zrv-ir-detail-line">
                        <span className="zrv-ir-detail-line__label">
                          Development goal {index + 1}
                        </span>
                        <span className="zrv-ir-detail-line__value">{goal}</span>
                      </li>
                    ))}
                    {training.map((item, index) => (
                      <li key={`training-${index}`} className="zrv-ir-detail-line">
                        <span className="zrv-ir-detail-line__label">Training need {index + 1}</span>
                        <span className="zrv-ir-detail-line__value">{item}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </DetailSection>
            )}

            <DetailSection
              label="Criteria ratings"
              icon="list-checks"
              title="Criteria ratings"
              description={`${rated} of ${criteria.length} rated${
                detail.rating == null ? '' : ` · average ${ratingText}`
              }`}
            >
              <ul className="zrv-ir-detail-ratings">
                {criteria.map((item) => {
                  const value = detail.ratings?.[item.code]?.rating
                  const valid =
                    value !== null && value !== undefined && Number.isFinite(Number(value))
                  const width = valid ? Math.max(0, Math.min(100, (Number(value) / 5) * 100)) : 0
                  return (
                    <li key={item.code} className="zrv-ir-detail-rating">
                      <span className="zrv-ir-detail-rating__label">{item.label}</span>
                      <span className="zrv-ir-detail-rating__track" aria-hidden="true">
                        <i style={{ '--w': `${width}%` }} />
                      </span>
                      <span className="zrv-ir-detail-rating__value">
                        {valid ? `${value} / 5` : COMMON_TEXT.dash}
                      </span>
                    </li>
                  )
                })}
              </ul>
              {explanations.map(([item, explanation]) => (
                <div key={item.code} className="zrv-ir-detail-note">
                  <b>{item.label}: </b>
                  {explanation}
                </div>
              ))}
            </DetailSection>

            {hasMeeting && (
              <DetailSection
                label="Meeting and remarks"
                icon="message-square"
                title="Meeting & remarks"
                description="Remarks and signatures from the review meeting"
              >
                {String(detail.employeeRemarks ?? '').trim() && (
                  <div className="zrv-ir-detail-text">
                    <b>{T.meetingStep.employeeRemarks}</b>
                    <p>{String(detail.employeeRemarks).trim()}</p>
                  </div>
                )}
                {String(detail.appraiserRemarks ?? '').trim() && (
                  <div className="zrv-ir-detail-text">
                    <b>{T.meetingStep.appraiserRemarks}</b>
                    <p>{String(detail.appraiserRemarks).trim()}</p>
                  </div>
                )}
                <DetailFacts
                  columns={2}
                  facts={[
                    ['Employee signature', signed(detail.signatures?.employee)],
                    ['Appraiser signature', signed(detail.signatures?.appraiser)],
                  ]}
                />
              </DetailSection>
            )}
          </>
        )
      }}
    </ResourceState>
  )
}
