import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { COMMON_TEXT } from '@/features/hr/recruitment/shared/text/commonText.js'
import { enDate } from '@/features/hr/recruitment/shared/hrFormat.js'
import {
  DetailFacts,
  DetailSection,
  DetailSkeleton,
} from '@/features/hr/recruitment/shared/components/ReportDrawer.jsx'
import { ES_COMMON_TEXT as C } from '../shared/esCommonText.js'
import { STATUS_TEXT } from '../shared/formRecords.js'
import { clearanceService } from './clearanceService.js'
import {
  DISABLED_UNTIL,
  IT_ACTIONS,
  IT_SUBJECTS,
  SECTIONS,
  SECTION_KEYS,
  hasCost,
  returnedCount,
} from './clearanceModel.js'
import EmptyState from '@/components/feedback/EmptyState.jsx'

const service = clearanceService
const LOADING_SECTIONS = Object.freeze([
  {
    title: 'Clearance details',
    icon: 'clipboard-list',
    description: 'Complete saved record and clearance details',
    columns: 3,
    rows: 2,
  },
  {
    title: 'Employee profile',
    icon: 'user-round',
    tone: 'mint',
    description: 'Employee details from the saved record',
    columns: 3,
    rows: 2,
  },
  {
    title: 'IT access',
    icon: 'computer',
    description: 'IT access actions for the employee',
    columns: 1,
    rows: 5,
  },
  {
    title: 'Approvals and sign-off',
    icon: 'workflow',
    tone: 'amber',
    description: 'Department manager, IT manager and computer receiver',
    columns: 1,
    rows: 4,
  },
  {
    title: 'Department clearance',
    icon: 'warehouse',
    description: 'Items returned per department',
    columns: 2,
    rows: 3,
  },
])
const present = (value) => value !== null && value !== undefined && String(value).trim() !== ''
const date = (value) => (present(value) ? enDate(String(value).slice(0, 10)) : COMMON_TEXT.dash)
const text = (value) => (present(value) ? String(value) : COMMON_TEXT.dash)
const actionLabel = (value) =>
  IT_ACTIONS.find((item) => item.value === value)?.label ??
  (present(value) ? String(value) : COMMON_TEXT.dash)
const sectionMeta = (key) => SECTIONS.find((section) => section.key === key)
const itemLabel = (sectionKey, code) =>
  sectionMeta(sectionKey)?.items.find((item) => item.code === code)?.label ?? code

// Rich drawer content for one clearance: the reference, the employee profile,
// the IT access actions, the sign-offs and one block per filled department
// tab. The IT access rows and the department tabs keep their form wording so
// the drawer matches the saved request.
export function ClearanceDetails({ row }) {
  const record = useResource(`hr-clearance-report-detail:${row.clearanceId}`, (signal) =>
    service.getById(row.clearanceId, { signal }),
  )
  if (record.status === 'loading') return <DetailSkeleton sections={LOADING_SECTIONS} />
  return (
    <ResourceState
      resource={record}
      label="clearance details"
      notFound="No saved clearance details are available."
      isEmpty={() => false}
    >
      {(detail) => {
        const employee = detail.employee ?? {}
        const itRows = (detail.itMatrix ?? []).map((line, index) => {
          const subject = IT_SUBJECTS[index]
          const action = line?.action
          const accessTo = line?.accessTo
          const target =
            action === DISABLED_UNTIL && present(accessTo)
              ? date(accessTo)
              : present(accessTo)
                ? String(accessTo)
                : ''
          return {
            key: subject,
            label: subject.replace(':', ''),
            action: actionLabel(action),
            target,
          }
        })
        const signoff = [
          ...(present(detail.departmentManager?.name)
            ? [
                {
                  key: 'departmentManager',
                  label: 'Department manager',
                  value: present(detail.departmentManager.date)
                    ? `${detail.departmentManager.name} · ${date(detail.departmentManager.date)}`
                    : detail.departmentManager.name,
                },
              ]
            : []),
          ...(present(detail.departmentManager?.signature)
            ? [
                {
                  key: 'departmentSignature',
                  label: 'Department manager signature',
                  value: detail.departmentManager.signature,
                },
              ]
            : []),
          ...(present(detail.itManager?.name)
            ? [
                {
                  key: 'itManager',
                  label: 'IT manager',
                  value: present(detail.itManager.date)
                    ? `${detail.itManager.name} · ${date(detail.itManager.date)}`
                    : detail.itManager.name,
                },
              ]
            : []),
          ...(present(detail.itManager?.signature)
            ? [
                {
                  key: 'itSignature',
                  label: 'IT manager signature',
                  value: detail.itManager.signature,
                },
              ]
            : []),
          ...(present(detail.computerReceivedBy)
            ? [
                {
                  key: 'receiver',
                  label: 'Computer received by',
                  value: detail.computerReceivedBy,
                },
              ]
            : []),
          ...(present(detail.computerSignature)
            ? [
                {
                  key: 'computerSignature',
                  label: 'Computer signature',
                  value: detail.computerSignature,
                },
              ]
            : []),
        ]
        const filledTabs = SECTION_KEYS.filter((key) => {
          const section = detail.sections?.[key]
          const items = section?.items ?? []
          return (
            items.length > 0 ||
            present(section?.comments) ||
            present(section?.approver) ||
            present(section?.signature)
          )
        })
        return (
          <>
            <DetailSection
              label="Clearance details"
              icon="clipboard-list"
              title="Clearance details"
              description={`Complete saved record for ${detail.referenceNo || detail.clearanceId}`}
              bare
            >
              <DetailFacts
                columns={3}
                facts={[
                  ['Reference no.', detail.referenceNo],
                  ['Status', STATUS_TEXT[detail.status] ?? detail.status],
                  ['Contact', detail.contact],
                  ['Purpose', detail.purpose],
                  ['Vacation from', date(detail.vacationFrom)],
                  ['Vacation to', date(detail.vacationTo)],
                ]}
              />
              <div className="zrv-ir-detail-total">
                <span className="zrv-ir-detail-total__pair">
                  <small>Items returned</small>
                  <b>{returnedCount(detail.sections)}</b>
                </span>
                <span className="zrv-ir-detail-total__pair">
                  <small>Departments with entries</small>
                  <b>
                    {filledTabs.length} of {SECTION_KEYS.length}
                  </b>
                </span>
              </div>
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
                  ...(present(employee.jobTitle) ? [['Job title', employee.jobTitle]] : []),
                  ...(present(employee.departmentName)
                    ? [['Department', employee.departmentName]]
                    : []),
                  ...(present(employee.division) ? [['Division', employee.division]] : []),
                ]}
              />
            </DetailSection>

            <DetailSection
              label="IT access"
              icon="computer"
              title="IT access"
              description="Access action and target for each IT service"
            >
              <ul className="zrv-ir-detail-lines">
                {itRows.map((item) => (
                  <li key={item.key} className="zrv-ir-detail-line">
                    <span className="zrv-ir-detail-line__label">{item.label}</span>
                    <span className="zrv-ir-detail-line__value">
                      {item.action}
                      {item.target ? ` · ${item.target}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </DetailSection>

            {signoff.length > 0 && (
              <DetailSection
                label="Approvals and sign-off"
                icon="workflow"
                title="Approvals & sign-off"
                description="Department manager, IT manager and computer receiver"
                tone="amber"
              >
                <ul className="zrv-ir-detail-lines">
                  {signoff.map((item) => (
                    <li key={item.key} className="zrv-ir-detail-line">
                      <span className="zrv-ir-detail-line__label">{item.label}</span>
                      <span className="zrv-ir-detail-line__value">{item.value}</span>
                    </li>
                  ))}
                </ul>
              </DetailSection>
            )}

            <DetailSection
              label="Department clearance"
              icon="warehouse"
              title="Department clearance"
              description={
                filledTabs.length
                  ? `${filledTabs.length} department${filledTabs.length === 1 ? '' : 's'} with entries`
                  : 'No department entries are recorded'
              }
            >
              {filledTabs.length > 0 ? (
                <div className="zrv-ir-detail-tabs">
                  {filledTabs.map((key) => {
                    const section = detail.sections?.[key] ?? {}
                    const meta = sectionMeta(key)
                    const items = (section.items ?? []).map((code) => itemLabel(key, code))
                    const metaRows = [
                      ...(hasCost(key) && present(section.cost)
                        ? [['Cost', C.money(section.cost)]]
                        : []),
                      ...(present(section.approver) ? [['Approver', section.approver]] : []),
                      ...(key === 'admin' && present(section.appDate)
                        ? [['Approval date', date(section.appDate)]]
                        : []),
                      ...(key === 'admin' && present(section.visaExpiry)
                        ? [['Visa expiry', date(section.visaExpiry)]]
                        : []),
                      ...(present(section.comments) ? [['Comments', section.comments]] : []),
                    ]
                    return (
                      <article key={key} className="zrv-ir-detail-tab">
                        <div className="zrv-ir-detail-tab__head">
                          <b>{meta?.label ?? key}</b>
                          <span>
                            {present(section.signature)
                              ? `Signature: ${section.signature}`
                              : 'Not signed'}
                          </span>
                        </div>
                        {items.length > 0 && (
                          <ul className="zrv-ir-detail-tags" aria-label="Items returned">
                            {items.map((label) => (
                              <li key={label} className="zrv-ir-detail-tag">
                                {label}
                              </li>
                            ))}
                          </ul>
                        )}
                        {metaRows.length > 0 && (
                          <dl className="zrv-ir-detail-tab__meta">
                            {metaRows.map(([label, value]) => (
                              <div key={label}>
                                <dt>{label}</dt>
                                <dd>{value}</dd>
                              </div>
                            ))}
                          </dl>
                        )}
                      </article>
                    )
                  })}
                </div>
              ) : (
                <EmptyState
                  variant="compact"
                  title="No department returned items or sign-offs are recorded yet"
                />
              )}
            </DetailSection>
          </>
        )
      }}
    </ResourceState>
  )
}
