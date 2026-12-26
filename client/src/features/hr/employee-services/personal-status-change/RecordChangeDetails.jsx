import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { enDate } from '@/features/hr/recruitment/shared/hrFormat.js'
import { COMMON_TEXT } from '@/features/hr/recruitment/shared/text/commonText.js'
import {
  DetailFacts,
  DetailSection,
  DetailSkeleton,
} from '@/features/hr/recruitment/shared/components/ReportDrawer.jsx'
import { ES_COMMON_TEXT as C, RECORD_CHANGE_TEXT as T } from '../shared/hrEmployeeServicesText.js'
import { hrEmployeeServices } from '../shared/hrEmployeeServicesService.js'
import {
  PAY_KEYS,
  amountDelta,
  changeTypes,
  familyStatusCode,
  recordTotal,
} from './recordChangeModel.js'

const service = hrEmployeeServices.recordChanges
// Mirrors the sections rendered below so the loading state has the same shape.
const LOADING_SECTIONS = Object.freeze([
  {
    title: 'Record change',
    icon: 'clipboard-list',
    description: 'Complete saved record and request details',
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
    title: 'What changes',
    icon: 'git-compare-arrows',
    tone: 'amber',
    description: 'Current record against the revised record',
    columns: 2,
    rows: 6,
  },
  {
    title: 'Remarks and approvals',
    icon: 'info',
    description: 'Remarks, views, attachments and the approval route',
    columns: 2,
    rows: 3,
  },
])
const present = (value) => value !== null && value !== undefined && String(value).trim() !== ''
const date = (value) => (present(value) ? enDate(String(value).slice(0, 10)) : COMMON_TEXT.dash)
const text = (value) => (present(value) ? String(value) : COMMON_TEXT.dash)
const amount = (value) => (present(value) ? C.sr(Number(value)) : COMMON_TEXT.dash)
const familyStatus = (value) => {
  const code = familyStatusCode(value)
  return code === 'S' ? 'Single' : code === 'M' ? 'Married' : ''
}
const itemLabel = (key) => T.items[key]?.[0] ?? key
const hasPay = (values) => PAY_KEYS.some((key) => present(values?.[key]))
const deltaText = (from, to) => {
  const delta = amountDelta(from, to)
  const percent =
    delta.percent === null ? '' : ` (${delta.percent > 0 ? '+' : ''}${delta.percent}%)`
  return `${C.signed(delta.amount)}${percent}`
}
const codeRow = (key, from, to) => {
  if (!present(from) && !present(to)) return null
  return {
    key,
    label: itemLabel(key),
    from: present(from) ? String(from) : COMMON_TEXT.dash,
    to: present(to) ? String(to) : COMMON_TEXT.dash,
    changed: present(to) && String(to) !== String(from),
  }
}

// Rich drawer content for one personnel record change: what changes between
// the current and revised record, the request details, the employee profile
// and the remarks with the approval route. The comparison puts the previous
// and revised values side by side so each change reads at a glance. Internal
// position codes are never shown; a position appears only when its name is on
// the record.
export function RecordChangeDetails({ row }) {
  const record = useResource(`hr-record-change-report-detail:${row.requestId}`, (signal) =>
    service.getById(row.requestId, { signal }),
  )
  if (record.status === 'loading') return <DetailSkeleton sections={LOADING_SECTIONS} />
  return (
    <ResourceState
      resource={record}
      label="record change details"
      notFound="No saved record change details are available."
      isEmpty={() => false}
    >
      {(detail) => {
        const employee = detail.employee ?? {}
        const current = employee.current ?? {}
        const revised = detail.revised ?? {}
        const currentPosition =
          (present(current.positionName) ? current.positionName : '') ||
          (present(row.position) ? row.position : '')
        const revisedPosition =
          (present(revised.positionName) ? revised.positionName : '') ||
          (present(revised.positionCode) &&
          revised.positionCode === current.positionCode &&
          present(currentPosition)
            ? currentPosition
            : '')
        const previousTotal = hasPay(current) ? recordTotal(current) : null
        const revisedTotal = hasPay(revised) ? recordTotal(revised) : null
        const types = changeTypes(current, revised).map((code) => T.changeTypes[code] ?? code)
        const assignmentRows = [
          {
            key: 'positionCode',
            label: itemLabel('positionCode'),
            from: present(currentPosition) ? currentPosition : COMMON_TEXT.dash,
            to: present(revisedPosition) ? revisedPosition : COMMON_TEXT.dash,
            changed: present(revisedPosition) && revisedPosition !== currentPosition,
          },
          codeRow('gradeCode', current.gradeCode, revised.gradeCode),
          codeRow('levelCode', current.levelCode, revised.levelCode),
          codeRow(
            'familyStatusCode',
            familyStatus(current.familyStatusCode),
            familyStatus(revised.familyStatusCode),
          ),
        ].filter(Boolean)
        const payRows = PAY_KEYS.filter(
          (key) => present(current[key]) || present(revised[key]),
        ).map((key) => {
          const from = current[key]
          const to = revised[key]
          const changed = present(to) && (present(from) ? Number(from) !== Number(to) : true)
          return {
            key,
            label: itemLabel(key),
            from: amount(from),
            to: amount(to),
            changed,
            delta: changed && present(from) && present(to) ? deltaText(from, to) : '',
          }
        })
        const compareRows = [...assignmentRows, ...payRows]
        const approvals = detail.approvals ?? []
        const routeLabel = (code) =>
          (T.route ?? []).find((item) => item.code === code)?.label ?? code
        const attachmentNames = (detail.attachments ?? [])
          .map((item) => item.fileName ?? item.name ?? '')
          .filter((name) => present(name))
        const signatures = approvals.map((step) => {
          const state =
            C.approval?.[step.state] ?? C.status[step.state] ?? step.state ?? COMMON_TEXT.dash
          return {
            role: step.role,
            label: routeLabel(step.role),
            value: present(step.date) ? `${state} · ${date(step.date)}` : String(state),
          }
        })
        const totalChange =
          previousTotal !== null && revisedTotal !== null
            ? Math.round((revisedTotal - previousTotal) * 100) / 100
            : null
        const totalPercent =
          previousTotal && revisedTotal !== null
            ? Math.round((totalChange / previousTotal) * 1000) / 10
            : null
        return (
          <>
            <DetailSection
              label="Record change"
              icon="clipboard-list"
              title="Record change"
              description={`Complete saved record for ${detail.requestNumber || row.requestNumber || detail.requestId}`}
              bare
            >
              <DetailFacts
                columns={3}
                facts={[
                  ['Ref #', detail.requestNumber || row.requestNumber],
                  ['Status', C.status[detail.status] ?? detail.status],
                  ['Request date', date(detail.requestDate || row.requestDate)],
                  ['Effective date', date(detail.effectiveDate || row.effectiveDate)],
                  ...(present(detail.requestedBy?.name)
                    ? [['Requested by', detail.requestedBy.name]]
                    : []),
                  ...(present(detail.updatedAt) ? [['Updated', date(detail.updatedAt)]] : []),
                ]}
              />
              {types.length > 0 && (
                <ul className="zrv-ir-detail-tags" aria-label="Change types">
                  {types.map((type) => (
                    <li key={type} className="zrv-ir-detail-tag">
                      {type}
                    </li>
                  ))}
                </ul>
              )}
            </DetailSection>

            <DetailSection
              label="Employee profile"
              icon="user-round"
              title="Employee profile"
              description={text(employee.name || row.employeeName)}
              tone="mint"
            >
              <DetailFacts
                columns={3}
                facts={[
                  ['Employee', employee.name || row.employeeName],
                  ['Employee number', employee.employeeNumber || row.employeeNumber],
                  ...(present(employee.nationality) ? [['Nationality', employee.nationality]] : []),
                  [
                    'Department',
                    present(employee.departmentName) ? employee.departmentName : row.department,
                  ],
                  ['Section', present(employee.sectionName) ? employee.sectionName : row.section],
                  ...(present(currentPosition) ? [['Position', currentPosition]] : []),
                  ...(present(employee.startDate)
                    ? [['Start date', date(employee.startDate)]]
                    : []),
                  ...(familyStatus(detail.currentFamilyStatus) ||
                  familyStatus(current.familyStatusCode)
                    ? [
                        [
                          'Current family status',
                          familyStatus(detail.currentFamilyStatus) ||
                            familyStatus(current.familyStatusCode),
                        ],
                      ]
                    : []),
                ]}
              />
            </DetailSection>

            <DetailSection
              label="What changes"
              icon="git-compare-arrows"
              title="What changes"
              description={`${compareRows.filter((item) => item.changed).length} of ${compareRows.length} fields change · previous to revised`}
              tone="amber"
            >
              <div className="zrv-ir-detail-compare__head">
                <span />
                <span>Current</span>
                <span />
                <span>Revised</span>
              </div>
              <ul className="zrv-ir-detail-compare">
                {compareRows.map((item) => (
                  <li
                    key={item.key}
                    className={`zrv-ir-detail-compare__row${item.changed ? ' is-changed' : ''}${
                      item.delta?.startsWith('−') ? ' is-down' : ''
                    }`}
                  >
                    <span className="zrv-ir-detail-compare__label">{item.label}</span>
                    <span className="zrv-ir-detail-compare__old">
                      <span className="zrv-hr-sr">Current: </span>
                      {item.from}
                    </span>
                    <span className="zrv-ir-detail-compare__arrow" aria-hidden="true">
                      <OrvexaIcon name="arrow-right" size={14} />
                    </span>
                    <span className="zrv-ir-detail-compare__new">
                      <span className="zrv-hr-sr">Revised: </span>
                      {item.to}
                      {item.delta && (
                        <small className="zrv-ir-detail-compare__delta">{item.delta}</small>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
              {(previousTotal !== null || revisedTotal !== null) && (
                <div className="zrv-ir-detail-total">
                  <span className="zrv-ir-detail-total__pair">
                    <small>Previous total SR</small>
                    <b>{previousTotal === null ? COMMON_TEXT.dash : C.sr(previousTotal)}</b>
                  </span>
                  <span className="zrv-ir-detail-total__pair">
                    <small>Revised total SR</small>
                    <b>{revisedTotal === null ? COMMON_TEXT.dash : C.sr(revisedTotal)}</b>
                  </span>
                  {totalChange !== null && (
                    <span className="zrv-ir-detail-total__change">
                      {C.signed(totalChange)}
                      {totalPercent === null
                        ? ''
                        : ` (${totalPercent > 0 ? '+' : ''}${totalPercent}%)`}
                    </span>
                  )}
                </div>
              )}
            </DetailSection>

            <DetailSection
              label="Remarks and approvals"
              icon="info"
              title="Remarks & approvals"
              description="Remarks, views, attachments and the approval route"
            >
              {present(detail.remarks) && (
                <div className="zrv-ir-detail-text">
                  <b>Remarks</b>
                  <p>{String(detail.remarks).trim()}</p>
                </div>
              )}
              {present(detail.views) && (
                <div className="zrv-ir-detail-text">
                  <b>Views & suggestions</b>
                  <p>{String(detail.views).trim()}</p>
                </div>
              )}
              {attachmentNames.length > 0 && (
                <ul className="zrv-ir-detail-lines">
                  {attachmentNames.map((name, index) => (
                    <li key={`${name}-${index}`} className="zrv-ir-detail-line">
                      <span className="zrv-ir-detail-line__label">Attachment {index + 1}</span>
                      <span className="zrv-ir-detail-line__value">{name}</span>
                    </li>
                  ))}
                </ul>
              )}
              {signatures.length > 0 && (
                <ul className="zrv-ir-detail-lines">
                  {signatures.map((step) => (
                    <li key={step.role} className="zrv-ir-detail-line">
                      <span className="zrv-ir-detail-line__label">{step.label}</span>
                      <span className="zrv-ir-detail-line__value">{step.value}</span>
                    </li>
                  ))}
                </ul>
              )}
            </DetailSection>
          </>
        )
      }}
    </ResourceState>
  )
}
