import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { COMMON_TEXT } from '@/features/hr/recruitment/shared/text/commonText.js'
import { enDate } from '@/features/hr/recruitment/shared/hrFormat.js'
import {
  DetailFacts,
  DetailSection,
  DetailSkeleton,
} from '@/features/hr/recruitment/shared/components/ReportDrawer.jsx'
import { STATUS_TEXT } from '../shared/formRecords.js'
import { ideaService } from './ideaService.js'
import { formatSar } from './ideaModel.js'

const service = ideaService
// Mirrors the sections rendered below so the loading state has the same shape.
const LOADING_SECTIONS = Object.freeze([
  {
    title: 'Idea',
    icon: 'lightbulb',
    description: 'Complete saved record, title and idea text',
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
    title: 'Investment and saving',
    icon: 'wallet',
    tone: 'amber',
    description: 'Investment, saving and feasibility',
    columns: 3,
    rows: 2,
  },
  {
    title: 'Attachments',
    icon: 'paperclip',
    description: 'Files attached to the idea',
    columns: 1,
    rows: 2,
  },
])
const present = (value) => value !== null && value !== undefined && String(value).trim() !== ''
const date = (value) => (present(value) ? enDate(String(value).slice(0, 10)) : COMMON_TEXT.dash)
const text = (value) => (present(value) ? String(value) : COMMON_TEXT.dash)
const nameOf = (list, value) =>
  (list ?? []).find((item) => item.value === value)?.label ??
  (present(value) ? String(value) : COMMON_TEXT.dash)
const metric = (value) => (value === null || value === undefined ? COMMON_TEXT.dash : String(value))

// Rich drawer content for one idea: the idea and its text, the employee
// profile, the investment, saving and feasibility figures, and any
// attachments. The title and idea text are laid out as reading blocks; the
// classification and money figures stay in compact fact cards.
export function IdeaDetails({ row }) {
  const record = useResource(`hr-idea-report-detail:${row.ideaId}`, async (signal) => {
    const [detail, lookups] = await Promise.all([
      service.getById(row.ideaId, { signal }),
      // Labels come from the lookups; if that load fails the codes still show.
      service.getLookups({ signal }).catch(() => null),
    ])
    return { detail, lookups }
  })
  if (record.status === 'loading') return <DetailSkeleton sections={LOADING_SECTIONS} />
  return (
    <ResourceState
      resource={record}
      label="idea details"
      notFound="No saved idea details are available."
      isEmpty={() => false}
    >
      {({ detail, lookups }) => {
        const employee = detail.employee ?? {}
        const divisions = lookups?.divisions ?? []
        const projectTypes = lookups?.projectTypes ?? []
        const investmentCategories = lookups?.investmentCategories ?? []
        const divisionLabel = divisions.find((item) => item.value === detail.division)?.label
        const divisionName = divisionLabel || detail.divisionName || ''
        const investmentCategory = investmentCategories.find(
          (item) => item.value === detail.investmentCategory,
        )
        const feasibility = detail.feasibility ?? {}
        const hasFeasibility = Object.values(feasibility).some((value) => present(value))
        const attachments = (detail.attachments ?? [])
          .map((item) => ({
            name: item.fileName ?? '',
            attachedOn: item.attachedOn,
          }))
          .filter((item) => present(item.name))
        const hasInvestment = detail.hasInvestment === 'yes'
        const statusLabel = STATUS_TEXT[detail.status] ?? detail.status ?? COMMON_TEXT.dash
        return (
          <>
            <DetailSection
              label="Idea"
              icon="lightbulb"
              title="Idea"
              description={`Complete saved record for ${detail.idNo || detail.ideaId}`}
              bare
            >
              <DetailFacts
                columns={3}
                facts={[
                  ['Idea no.', detail.idNo],
                  ['Status', statusLabel],
                  ['Created', date(detail.creationDate)],
                  ['Division', divisionName],
                  ['Project type', nameOf(projectTypes, detail.projectType)],
                  ...(present(detail.investmentCategory)
                    ? [
                        [
                          'Investment category',
                          nameOf(investmentCategories, detail.investmentCategory),
                        ],
                      ]
                    : []),
                  ...(investmentCategory?.depreciationYears
                    ? [['Depreciation years', String(investmentCategory.depreciationYears)]]
                    : []),
                ]}
              />
              <div className="zrv-ir-detail-text">
                <b>Title</b>
                <p>{text(detail.title)}</p>
              </div>
              <div className="zrv-ir-detail-text">
                <b>Idea</b>
                <p>{text(detail.idea)}</p>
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
                  ...(present(employee.departmentName)
                    ? [['Department', employee.departmentName]]
                    : []),
                ]}
              />
            </DetailSection>

            <DetailSection
              label="Investment and saving"
              icon="wallet"
              title="Investment & saving"
              description="Investment, yearly saving and feasibility figures"
              tone="amber"
            >
              <DetailFacts
                columns={3}
                facts={[
                  ['Has investment', hasInvestment ? 'Yes' : 'No'],
                  ...(hasInvestment && detail.investmentValue != null
                    ? [['Investment', formatSar(detail.investmentValue)]]
                    : []),
                  ['Saving / year', formatSar(detail.saving)],
                  ...(hasFeasibility
                    ? [
                        ...(feasibility.depreciation != null
                          ? [['Depreciation', metric(feasibility.depreciation)]]
                          : []),
                        ...(feasibility.irr != null ? [['IRR', metric(feasibility.irr)]] : []),
                        ...(feasibility.npv != null ? [['NPV', metric(feasibility.npv)]] : []),
                        ...(feasibility.roi != null ? [['ROI', metric(feasibility.roi)]] : []),
                      ]
                    : []),
                ]}
              />
            </DetailSection>

            {attachments.length > 0 && (
              <DetailSection
                label="Attachments"
                icon="paperclip"
                title="Attachments"
                description={`${attachments.length} file${attachments.length === 1 ? '' : 's'} attached`}
              >
                <ul className="zrv-ir-detail-lines">
                  {attachments.map((file, index) => (
                    <li key={`${file.name}-${index}`} className="zrv-ir-detail-line">
                      <span className="zrv-ir-detail-line__label">
                        File {index + 1} · {file.name}
                      </span>
                      {present(file.attachedOn) && (
                        <span className="zrv-ir-detail-line__value">{date(file.attachedOn)}</span>
                      )}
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
