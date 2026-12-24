import { enDate } from '@/features/hr/recruitment/shared/hrFormat.js'
import { STATUS_TEXT } from '@/features/hr/employee-services/shared/formRecords.js'
import { consumptionTable, describe, reference } from './qtSpec.js'
import { QT_DEMO } from './qtConfig.js'
import { QtTable } from './QtTable.jsx'
import '@/styles/quality-technical-print.css'

// Chrome starts a new page between a table's caption and its rows when the sheet uses a named
// @page, so the title is printed as a line above the table and the caption is hidden.
function PrintTable({ table }) {
  return (
    <>
      <p className="zrv-qt-print__title">{table.title}</p>
      <QtTable table={table} />
    </>
  )
}

// The A4 sheet of one saved record; hidden on screen, the only content when printing.
export default function QtPrintSheet({ spec, record, lookups }) {
  const consumption = consumptionTable(record)
  return (
    <div className="zrv-qt-print-cover" aria-hidden="true">
      <article className="zrv-qt-print">
        <header className="zrv-qt-print__head">
          <img src="/zamil-logo.png" alt="" />
          <div>
            <h1>{spec.title}</h1>
            <p>{spec.formCode}</p>
          </div>
          <dl>
            <div>
              <dt>{spec.short} no.</dt>
              <dd>{reference(record)}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>{STATUS_TEXT[record.status]}</dd>
            </div>
            <div>
              <dt>Created</dt>
              <dd>{record.createdAt ? enDate(record.createdAt) : '—'}</dd>
            </div>
          </dl>
        </header>
        {QT_DEMO && <p className="zrv-qt-print__demo">Demo data: not an official record</p>}
        {describe(spec, record.form, lookups).map((section) => (
          <section key={section.key}>
            <h2>{section.title}</h2>
            <dl className="zrv-qt-print__facts">
              {section.facts.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value || '—'}</dd>
                </div>
              ))}
            </dl>
            {section.texts.map(([label, value]) => (
              <div key={label} className="zrv-qt-print__text">
                <b>{label}</b>
                <p>{value}</p>
              </div>
            ))}
            {section.tables.map((table) => (
              <PrintTable key={table.title} table={table} />
            ))}
          </section>
        ))}
        {consumption && (
          <section>
            <h2>Consumption report</h2>
            <PrintTable table={consumption} />
          </section>
        )}
      </article>
    </div>
  )
}
