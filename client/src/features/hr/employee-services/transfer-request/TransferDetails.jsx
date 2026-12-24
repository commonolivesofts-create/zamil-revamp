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
import { ES_COMMON_TEXT as C, TRANSFER_TEXT as T } from '../shared/hrEmployeeServicesText.js'
import { hrEmployeeServices } from '../shared/hrEmployeeServicesService.js'
import { transferMoves } from './transferModel.js'

const service = hrEmployeeServices.transfers
// Mirrors the sections rendered below so the loading state has the same shape.
const LOADING_SECTIONS = Object.freeze([
  {
    title: 'Transfer changes',
    icon: 'arrow-right-left',
    description: 'Current assignment against the proposed assignment',
    columns: 1,
    rows: 3,
  },
  {
    title: 'Request details',
    icon: 'clipboard-list',
    description: 'Complete saved record and request details',
    columns: 3,
    rows: 3,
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
    title: 'Approval route',
    icon: 'workflow',
    tone: 'amber',
    description: 'Approval steps from the saved record',
    columns: 2,
    rows: 3,
  },
  {
    title: 'HR, IT and Admin sign-offs',
    icon: 'shield-check',
    description: 'Office sign-offs after the approval route',
    columns: 2,
    rows: 3,
  },
])
const present = (value) => value !== null && value !== undefined && String(value).trim() !== ''
const date = (value) => (present(value) ? enDate(String(value).slice(0, 10)) : COMMON_TEXT.dash)

// Rich drawer content for one transfer request: what changes in the move,
// the request details, the employee profile, the approval route and the
// office sign-offs. The first block compares the current assignment with the
// proposed one so the move reads at a glance. Destination codes are resolved
// through the transfer lookups; an unresolved code is left out instead of
// showing the code itself.
export function TransferDetails({ row }) {
  const record = useResource(`hr-transfer-report-detail:${row.transferId}`, async (signal) => {
    const [detail, lookups] = await Promise.all([
      service.getById(row.transferId, { signal }),
      // The destination names come from the lookups; if that load fails the
      // report row names still show instead of hiding the whole record.
      service.getLookups({ signal }).catch(() => null),
    ])
    return { detail, lookups }
  })
  if (record.status === 'loading') return <DetailSkeleton sections={LOADING_SECTIONS} />
  return (
    <ResourceState
      resource={record}
      label="transfer details"
      notFound="No saved transfer details are available."
      isEmpty={() => false}
    >
      {({ detail, lookups }) => {
        const employee = detail.employee ?? {}
        const to = detail.to ?? {}
        const byCode = (items) => new Map((items ?? []).map((item) => [item.code, item]))
        const departments = byCode(lookups?.departments)
        const sections = byCode(
          (lookups?.departments ?? []).flatMap((department) => department.sections ?? []),
        )
        const jobTitles = byCode(lookups?.jobTitles)
        const bloodTypes = byCode(lookups?.bloodTypes)
        const companies = byCode(lookups?.companies)
        const director = (lookups?.directors ?? []).find(
          (item) => String(item.directorId) === String(detail.directorId ?? ''),
        )
        const currentDepartment =
          (present(employee.departmentName) ? employee.departmentName : '') ||
          row.fromDepartmentName ||
          ''
        const currentSection = present(employee.sectionName) ? employee.sectionName : ''
        const currentJob = present(employee.jobTitleCode)
          ? (jobTitles.get(employee.jobTitleCode)?.name ?? '')
          : ''
        const newDepartment =
          (present(to.departmentCode) ? departments.get(to.departmentCode)?.name : '') ||
          row.toDepartmentName ||
          ''
        const newSection =
          (present(to.sectionCode) ? sections.get(to.sectionCode)?.name : '') ||
          row.toSectionName ||
          ''
        const newJob = present(to.jobTitleCode) ? (jobTitles.get(to.jobTitleCode)?.name ?? '') : ''
        const moves = transferMoves(employee, to)
        const changes = [
          {
            key: 'departmentCode',
            label: T.moveStep.rows.department,
            from: currentDepartment,
            to: newDepartment,
          },
          {
            key: 'sectionCode',
            label: T.moveStep.rows.section,
            from: currentSection,
            to: newSection,
          },
          { key: 'jobTitleCode', label: T.moveStep.rows.jobTitle, from: currentJob, to: newJob },
        ].map((item) => ({
          ...item,
          changed:
            present(item.to) &&
            (!present(item.from) || item.from !== item.to || moves.includes(item.key)),
        }))
        const changeCount = changes.filter((item) => item.changed).length
        const company = present(detail.companyCode) ? companies.get(detail.companyCode)?.name : ''
        const bloodType =
          (present(detail.bloodType) ? bloodTypes.get(detail.bloodType)?.name : '') ||
          (present(detail.bloodType) ? detail.bloodType : '') ||
          (present(employee.bloodType) ? bloodTypes.get(employee.bloodType)?.name : '') ||
          (present(employee.bloodType) ? employee.bloodType : '')
        const approvals = detail.approvals ?? []
        const approved = approvals.filter((step) => step.state === 'APPROVED').length
        const office = detail.office ?? []
        return (
          <>
            <DetailSection
              label="Transfer changes"
              icon="arrow-right-left"
              title="Transfer changes"
              description={
                changeCount
                  ? `${changeCount} of ${changes.length} assignment fields change · current to proposed`
                  : 'The proposed assignment matches the current one'
              }
              bare
            >
              <div className="zrv-ir-detail-compare__head">
                <span />
                <span>{T.moveStep.current}</span>
                <span />
                <span>{T.moveStep.transferTo}</span>
              </div>
              <ul className="zrv-ir-detail-compare">
                {changes.map((item) => (
                  <li
                    key={item.key}
                    className={`zrv-ir-detail-compare__row${item.changed ? ' is-changed' : ''}`}
                  >
                    <span className="zrv-ir-detail-compare__label">{item.label}</span>
                    <span className="zrv-ir-detail-compare__old">
                      <span className="zrv-hr-sr">Current: </span>
                      {item.from || COMMON_TEXT.dash}
                    </span>
                    <span className="zrv-ir-detail-compare__arrow" aria-hidden="true">
                      <OrvexaIcon name="arrow-right" size={14} />
                    </span>
                    <span className="zrv-ir-detail-compare__new">
                      <span className="zrv-hr-sr">Transfer to: </span>
                      {item.to || COMMON_TEXT.dash}
                    </span>
                  </li>
                ))}
              </ul>
            </DetailSection>

            <DetailSection
              label="Request details"
              icon="clipboard-list"
              title="Request details"
              description={`Complete saved record for ${detail.transferNumber || row.transferNumber || detail.transferId}`}
            >
              <DetailFacts
                columns={3}
                facts={[
                  ['Ref #', detail.transferNumber || row.transferNumber],
                  ['Status', C.status[detail.status] ?? detail.status],
                  ['Request date', date(detail.requestDate || row.requestDate)],
                  ['Effective date', date(detail.effectiveDate || row.effectiveDate)],
                  ...(present(detail.requestedBy?.name)
                    ? [['Requested by', detail.requestedBy.name]]
                    : []),
                  ...(present(company) ? [['Company', company]] : []),
                  ...(present(director?.name)
                    ? [
                        [
                          T.approvalsStep.director,
                          present(director.area)
                            ? `${director.name} · ${director.area}`
                            : director.name,
                        ],
                      ]
                    : []),
                  ...(present(bloodType) ? [[T.detailsStep.bloodType, bloodType]] : []),
                  ...(present(detail.salaryChange) || present(detail.budgetedSalary)
                    ? [
                        [
                          T.report.columns.salary,
                          T.report.salary(detail.salaryChange, detail.budgetedSalary),
                        ],
                      ]
                    : []),
                  ...(present(detail.updatedAt) ? [['Updated', date(detail.updatedAt)]] : []),
                ]}
              />
            </DetailSection>

            <DetailSection
              label="Employee profile"
              icon="user-round"
              title="Employee profile"
              description={employee.name || row.employeeName || COMMON_TEXT.dash}
              tone="mint"
            >
              <DetailFacts
                columns={3}
                facts={[
                  ['Employee', employee.name || row.employeeName],
                  ['Employee number', employee.employeeNumber || row.employeeNumber],
                  ...(present(employee.nationality) ? [['Nationality', employee.nationality]] : []),
                  ...(present(employee.startDate) ? [['Joined', date(employee.startDate)]] : []),
                ]}
              />
            </DetailSection>

            <DetailSection
              label="Approval route"
              icon="workflow"
              title="Approval route"
              description={
                approvals.length
                  ? `${approved} of ${approvals.length} approval steps complete`
                  : 'Approval steps from the saved record'
              }
              tone="amber"
            >
              <ul className="zrv-ir-detail-lines">
                {approvals.map((step) => (
                  <li key={step.role} className="zrv-ir-detail-line">
                    <span className="zrv-ir-detail-line__label">
                      {T.route[step.role] ?? step.role}
                    </span>
                    <span className="zrv-ir-detail-line__value">
                      {T.approvalsStep.state[step.state] ?? step.state ?? COMMON_TEXT.dash}
                    </span>
                  </li>
                ))}
              </ul>
            </DetailSection>

            {office.length > 0 && (
              <DetailSection
                label="HR, IT and Admin sign-offs"
                icon="shield-check"
                title={T.approvalsStep.office}
                description={T.approvalsStep.officeDesc}
              >
                <ul className="zrv-ir-detail-lines">
                  {office.map((step) => (
                    <li key={step.role} className="zrv-ir-detail-line">
                      <span className="zrv-ir-detail-line__label">
                        {T.office[step.role] ?? step.role}
                      </span>
                      <span className="zrv-ir-detail-line__value">
                        {present(step.date)
                          ? `${T.approvalsStep.state[step.state] ?? step.state} · ${date(step.date)}`
                          : String(
                              T.approvalsStep.state[step.state] ?? step.state ?? COMMON_TEXT.dash,
                            )}
                      </span>
                    </li>
                  ))}
                </ul>
              </DetailSection>
            )}
          </>
        )
      }}
    </ResourceState>
  )
}
