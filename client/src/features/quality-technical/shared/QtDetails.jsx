import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import {
  DetailFacts,
  DetailSection,
  DetailSkeleton,
} from '@/features/hr/recruitment/shared/components/ReportDrawer.jsx'
import { consumptionTable, describe } from './qtSpec.js'
import { QtTable } from './QtTable.jsx'

// The report drawer: every section of the saved record with the answers given so far.
export function QtDetails({ spec, service, row }) {
  const record = useResource(`${spec.key}-detail:${row.id}`, async (signal) => {
    const [detail, lookups] = await Promise.all([
      service.getById(row.id, { signal }),
      // Labels come from the lookups; if that load fails the codes still show.
      service.getLookups({ signal }).catch(() => null),
    ])
    return { detail, lookups }
  })
  if (record.status === 'loading')
    return (
      <DetailSkeleton
        sections={spec.sections.slice(0, 4).map(({ title, icon, tone }) => ({
          title,
          icon,
          tone,
          columns: 3,
          rows: 2,
        }))}
      />
    )
  return (
    <ResourceState
      resource={record}
      label={`${spec.noun.toLowerCase()} details`}
      empty="No saved details are available."
      isEmpty={() => false}
    >
      {({ detail, lookups }) => {
        const consumption = consumptionTable(detail)
        return (
          <>
            {describe(spec, detail.form, lookups).map((section, index) => {
              const facts = section.facts.filter(([, value]) => value)
              const empty = !facts.length && !section.texts.length && !section.tables.length
              return (
                <DetailSection
                  key={section.key}
                  label={section.title}
                  icon={section.icon}
                  title={section.title}
                  tone={section.tone}
                  description={empty ? 'Nothing recorded yet' : undefined}
                  bare={index === 0}
                >
                  {facts.length > 0 && <DetailFacts columns={3} facts={facts} />}
                  {section.texts.map(([label, value]) => (
                    <div key={label} className="zrv-ir-detail-text">
                      <b>{label}</b>
                      <p>{value}</p>
                    </div>
                  ))}
                  {section.tables.map((table) => (
                    <QtTable key={table.title} table={table} />
                  ))}
                </DetailSection>
              )
            })}
            {consumption && (
              <DetailSection
                label="Consumption report"
                icon="package"
                title="Consumption report"
                tone="amber"
              >
                <QtTable table={consumption} />
              </DetailSection>
            )}
          </>
        )
      }}
    </ResourceState>
  )
}
