// Function & Feature (CI3 /function_feature): the attendance roadmap catalogue with search and
// category / status / priority filters. Static content (no API); HUB:VIEW opens it.
import { useDeferredValue, useId, useMemo, useState } from 'react'
import EmptyState from '@/components/feedback/EmptyState.jsx'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { Badge } from '@/features/security-administration/components/AdminUi.jsx'
import AttPage from '../components/AttPage.jsx'
import {
  EMPTY_FEATURE_FILTERS,
  FEATURE_GROUPS,
  filterFeatures,
  summarize,
} from '../functionFeatureCatalogue.js'
import '@/styles/hr-insight-report.css'
import '@/styles/attendance-ops.css'

const SUMMARY = summarize(FEATURE_GROUPS)
const PRIORITY = Object.freeze({
  high: 'High priority',
  medium: 'Medium priority',
  low: 'Low priority',
})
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

  const clear = () => setFilters(EMPTY_FEATURE_FILTERS)

  return (
    <AttPage
      title="Function & Features"
      subtitle="What the attendance system does today and what is proposed next."
    >
      <section className="zrv-hr-card att-ops" aria-label="Summary">
        <dl className="att-totals">
          {CARDS.map(([label, value, note]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
              <dd>{note}</dd>
            </div>
          ))}
        </dl>
      </section>

      <form
        className="zrv-ir-filters att-ops"
        aria-label="Filter features"
        onSubmit={(e) => e.preventDefault()}
      >
        <label className="zrv-ir-field zrv-ir-field--search" htmlFor={`${id}-search`}>
          <span>Search</span>
          <span className="zrv-ir-search">
            <OrvexaIcon name="search" size={16} />
            <input
              id={`${id}-search`}
              type="search"
              maxLength={100}
              placeholder="Search features"
              value={filters.search}
              onChange={set('search')}
            />
          </span>
        </label>
        <label className="zrv-ir-field" htmlFor={`${id}-category`}>
          <span>Category</span>
          <select id={`${id}-category`} value={filters.category} onChange={set('category')}>
            <option value="">All categories</option>
            {FEATURE_GROUPS.map((group) => (
              <option key={group.key} value={group.key}>
                {group.title}
              </option>
            ))}
          </select>
        </label>
        <label className="zrv-ir-field" htmlFor={`${id}-status`}>
          <span>Status</span>
          <select id={`${id}-status`} value={filters.status} onChange={set('status')}>
            <option value="">All statuses</option>
            <option value="existing">Available</option>
            <option value="new">Proposed</option>
          </select>
        </label>
        <label className="zrv-ir-field" htmlFor={`${id}-priority`}>
          <span>Priority</span>
          <select id={`${id}-priority`} value={filters.priority} onChange={set('priority')}>
            <option value="">All priorities</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </label>
        <div className="zrv-ir-filters__actions">
          <button type="button" className="zrv-ir-btn" onClick={clear}>
            <OrvexaIcon name="rotate-ccw" size={15} />
            Clear
          </button>
        </div>
      </form>

      <p className="att-muted att-feature-count" role="status">
        {shown} {shown === 1 ? 'feature' : 'features'} shown
      </p>
      {groups.length === 0 ? (
        <section className="zrv-hr-card" aria-label="Features">
          <EmptyState
            kind="filtered"
            role={null}
            title="No features match the selected filters"
            text="Try another search or clear the filters."
            action={
              <button type="button" className="zrv-ir-btn" onClick={clear}>
                <OrvexaIcon name="rotate-ccw" size={15} />
                Clear filters
              </button>
            }
          />
        </section>
      ) : (
        groups.map((group) => (
          <section key={group.key} className="zrv-hr-card" aria-labelledby={`${id}-${group.key}`}>
            <header className="att-panel__head">
              <h2 id={`${id}-${group.key}`}>{group.title}</h2>
              <p className="att-muted">{group.description}</p>
            </header>
            <ul className="att-feature-list">
              {group.features.map((feature) => (
                <li key={feature.title} className="att-feature">
                  <div>
                    <h3>{feature.title}</h3>
                    <p className="att-muted">{feature.description}</p>
                  </div>
                  <p className="att-feature__benefit">{feature.benefit}</p>
                  <span>
                    <Badge tone={feature.status === 'existing' ? 'good' : 'neutral'}>
                      {feature.status === 'existing' ? 'Available' : 'Proposed'}
                    </Badge>
                  </span>
                  <span
                    className={`att-feature__priority att-feature__priority--${feature.priority}`}
                  >
                    {PRIORITY[feature.priority]}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </AttPage>
  )
}
