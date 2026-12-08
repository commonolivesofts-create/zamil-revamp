import { isValidElement } from 'react'
import '@/styles/hr-print.css'

const placeholder = (value) => {
  if (value === null || value === undefined) return 'Not provided'
  if (typeof value === 'number' && Number.isNaN(value)) return 'Not provided'
  if (isValidElement(value)) return value
  const text = String(value).trim()
  return text === '' ? 'Not provided' : text
}

export function PrintDocument({
  title,
  module,
  submodule,
  info = [],
  sections = [],
  className = '',
}) {
  return (
    <article className={`zrv-print-doc ${className}`.trim()} aria-hidden="true">
      <header className="zrv-print-doc__header">
        <div className="zrv-print-doc__brand">ZAMIL PLASTIC / DIGITALIZATION</div>
        <h1 className="zrv-print-doc__title">{title}</h1>
        {(module || submodule) && (
          <div className="zrv-print-doc__sub">
            {[module, submodule].filter(Boolean).join(' / ')}
          </div>
        )}
      </header>

      {info.length > 0 && (
        <div className="zrv-print-doc__info">
          {info.map((item, index) => (
            <div className="zrv-print-doc__info-cell" key={index}>
              <span className="zrv-print-doc__label">{item.label}</span>
              <span className="zrv-print-doc__value">{placeholder(item.value)}</span>
            </div>
          ))}
        </div>
      )}

      {sections.map((section, sectionIndex) => (
        <section className="zrv-print-doc__section" key={sectionIndex}>
          <div className="zrv-print-doc__section-head">
            <span className="zrv-print-doc__section-num">
              {String(sectionIndex + 1).padStart(2, '0')}
            </span>
            <span className="zrv-print-doc__section-title">{section.title}</span>
          </div>
          <div
            className={`zrv-print-doc__grid zrv-print-doc__grid--${
              section.columns === 1 ? '1' : section.columns === 2 ? '2' : '3'
            }`}
          >
            {(section.fields || []).map((field, fieldIndex) => (
              <div
                className={`zrv-print-doc__cell${field.wide ? ' zrv-print-doc__cell--wide' : ''}`}
                key={fieldIndex}
              >
                <span className="zrv-print-doc__label">{field.label}</span>
                <span className="zrv-print-doc__value">{placeholder(field.value)}</span>
              </div>
            ))}
          </div>
          {section.note && <p className="zrv-print-doc__note">{section.note}</p>}
        </section>
      ))}

      <footer className="zrv-print-doc__footer">
      </footer>
    </article>
  )
}

export default PrintDocument