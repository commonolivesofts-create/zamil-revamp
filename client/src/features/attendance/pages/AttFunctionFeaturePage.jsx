// Function & Feature (CI3 /function_feature): the attendance roadmap catalogue with search and
// category / status / priority filters. Static content (no API); HUB:VIEW opens it.
import { useDeferredValue, useId, useMemo, useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { Badge } from '@/features/security-administration/components/AdminUi.jsx'
import AttPage from '../components/AttPage.jsx'
import {
  EMPTY_FEATURE_FILTERS,
  FEATURE_GROUPS,
  filterFeatures,
  summarize,
} from '../functionFeatureCatalogue.js'
import '@/styles/attendance-ops.css'

const SUMMARY = summarize(FEATURE_GROUPS)
const PRIORITY_TONE = Object.freeze({ high: 'bad', medium: 'warn', low: 'neutral' })
const CARDS = [
  ['Total features', SUMMARY.total, 'Across all attendance modules'],
  ['Available features', SUMMARY.existing, 'Already available or currently developed'],
  ['Proposed features', SUMMARY.proposed, 'Recommended for future phases'],
  ['High priority', SUMMARY.high, 'Recommended before lower-priority items'],
]

export default function AttFunctionFeaturePage() {
  const id = useId().replace(/:/g, '')
  const [filters, setFilters] = useState(EMPTY_FEATURE_FILTERS)
  const deferred = useDeferredValue(filters)
  const groups = useMemo(() => filterFeatures(FEATURE_GROUPS, deferred), [deferred])
  const shown = groups.reduce((count, group) => count + group.features.length, 0)
  const set = (key) => (event) =>
    setFilters((current) => ({ ...current, [key]: event.target.value }))

  return (
    <AttPage
      title="Function & Features"
      subtitle="What the attendance system does today and what is proposed next."
    >
      <section className="att-section zrv-ir-card" aria-label="Summary">
        <dl className="att-facts">
          {CARDS.map(([label, value, note]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                <b>{value}</b> <small className="att-muted">{note}</small>
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <form
        className="att-feature-filters"
        aria-label="Filter features"
        onSubmit={(e) => e.preventDefault()}
      >
        <div className="field zrv-admin-field">
          <label htmlFor={`${id}-search`}>Search</label>
          <input
            id={`${id}-search`}
            type="search"
            className="ux-input"
            maxLength={100}
            placeholder="Search features"
            value={filters.search}
            onChange={set('search')}
          />
        </div>
        <div className="field zrv-admin-field">
          <label htmlFor={`${id}-category`}>Category</label>
          <select
            id={`${id}-category`}
            className="ux-select"
            value={filters.category}
            onChange={set('category')}
          >
            <option value="">All categories</option>
            {FEATURE_GROUPS.map((group) => (
              <option key={group.key} value={group.key}>
                {group.title}
              </option>
            ))}
          </select>
        </div>
        <div className="field zrv-admin-field">
          <label htmlFor={`${id}-status`}>Status</label>
          <select
            id={`${id}-status`}
            className="ux-select"
            value={filters.status}
            onChange={set('status')}
          >
            <option value="">All statuses</option>
            <option value="existing">Available</option>
            <option value="new">Proposed</option>
          </select>
        </div>
        <div className="field zrv-admin-field">
          <label htmlFor={`${id}-priority`}>Priority</label>
          <select
            id={`${id}-priority`}
            className="ux-select"
            value={filters.priority}
            onChange={set('priority')}
          >
            <option value="">All priorities</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </div>
        <button
          type="button"
          className="zrv-ir-btn"
          onClick={() => setFilters(EMPTY_FEATURE_FILTERS)}
        >
          <OrvexaIcon name="rotate-ccw" size={15} />
          Clear
        </button>
      </form>

      <p className="att-muted" role="status">
        {shown} {shown === 1 ? 'feature' : 'features'} shown
      </p>
      {groups.length === 0 ? (
        <p className="att-empty" role="status">
          No features match the selected filters.
        </p>
      ) : (
        groups.map((group) => (
          <section
            key={group.key}
            className="zrv-ir-card att-feature-group"
            aria-labelledby={`${id}-${group.key}`}
          >
            <h2 id={`${id}-${group.key}`}>
              <OrvexaIcon name={group.icon} size={18} /> {group.title}
            </h2>
            <p className="att-muted">{group.description}</p>
            <ul className="att-feature-grid">
              {group.features.map((feature) => (
                <li key={feature.title} className="att-feature-card">
                  <div className="att-feature-card__badges">
                    <Badge tone={feature.status === 'existing' ? 'good' : 'neutral'}>
                      {feature.status === 'existing' ? 'Available' : 'Proposed'}
                    </Badge>
                    <Badge tone={PRIORITY_TONE[feature.priority]}>
                      {feature.priority.charAt(0).toUpperCase() + feature.priority.slice(1)}{' '}
                      priority
                    </Badge>
                  </div>
                  <h3>{feature.title}</h3>
                  <p>{feature.description}</p>
                  <p className="att-feature-card__benefit">
                    <OrvexaIcon name="target" size={14} /> {feature.benefit}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </AttPage>
  )
}
