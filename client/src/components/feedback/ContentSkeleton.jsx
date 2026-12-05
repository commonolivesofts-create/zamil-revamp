import './ContentSkeleton.css'

const PageHead = ({ actions = 5 }) => (
  <div className="zrv-content-skeleton__page-head">
    <span className="zrv-content-skeleton__crumb" />

    <span className="zrv-content-skeleton__block zrv-content-skeleton__title" />

    <span className="zrv-content-skeleton__block zrv-content-skeleton__subtitle" />

    {actions > 0 && (
      <div className="zrv-content-skeleton__page-actions">
        {Array.from({ length: actions }, (_, action) => (
          <span
            className="zrv-content-skeleton__block zrv-content-skeleton__action"
            key={action}
          />
        ))}
      </div>
    )}
  </div>
)

const ListPanel = ({ rows = 6, filters = true }) => (
  <div className="zrv-content-skeleton__panel zrv-content-skeleton__list-panel">
    <div className="zrv-content-skeleton__report-head">
      <span className="zrv-content-skeleton__block zrv-content-skeleton__heading" />

      <span className="zrv-content-skeleton__block zrv-content-skeleton__head-tools" />
    </div>

    {filters && (
      <div className="zrv-content-skeleton__filters">
        <span className="zrv-content-skeleton__block zrv-content-skeleton__search" />

        <span className="zrv-content-skeleton__block zrv-content-skeleton__select" />
      </div>
    )}

    <div className="zrv-content-skeleton__list">
      {Array.from({ length: rows }, (_, row) => (
        <div
          className="zrv-content-skeleton__list-row"
          key={row}
        >
          <span className="zrv-content-skeleton__block zrv-content-skeleton__avatar" />

          <span className="zrv-content-skeleton__list-copy">
            <span className="zrv-content-skeleton__block zrv-content-skeleton__list-title" />

            <span className="zrv-content-skeleton__block zrv-content-skeleton__list-meta" />
          </span>

          <span className="zrv-content-skeleton__block zrv-content-skeleton__list-pill" />
        </div>
      ))}
    </div>

    <div className="zrv-content-skeleton__pager">
      <span className="zrv-content-skeleton__block" />

      <span className="zrv-content-skeleton__block" />
    </div>
  </div>
)

const DetailPanel = () => (
  <div className="zrv-content-skeleton__panel zrv-content-skeleton__detail-panel">
    <div className="zrv-content-skeleton__identity">
      <span className="zrv-content-skeleton__block zrv-content-skeleton__avatar zrv-content-skeleton__avatar--lg" />

      <span className="zrv-content-skeleton__list-copy">
        <span className="zrv-content-skeleton__block zrv-content-skeleton__title" />

        <span className="zrv-content-skeleton__block zrv-content-skeleton__subtitle" />
      </span>
    </div>

    <div className="zrv-content-skeleton__facts">
      {Array.from({ length: 4 }, (_, fact) => (
        <div
          className="zrv-content-skeleton__field"
          key={fact}
        >
          <span className="zrv-content-skeleton__block zrv-content-skeleton__label" />

          <span className="zrv-content-skeleton__block zrv-content-skeleton__value" />
        </div>
      ))}
    </div>

    <div className="zrv-content-skeleton__section">
      <span className="zrv-content-skeleton__block zrv-content-skeleton__heading" />

      {Array.from({ length: 3 }, (_, row) => (
        <span
          className="zrv-content-skeleton__block"
          key={row}
        />
      ))}
    </div>

    <div className="zrv-content-skeleton__actions">
      <span className="zrv-content-skeleton__block" />

      <span className="zrv-content-skeleton__block" />
    </div>
  </div>
)

const StatsPanel = ({ count = 4 }) => {
  if (count <= 0) {
    return null
  }

  return (
    <div
      className="zrv-content-skeleton__stats"
      style={{ '--stat-count': count }}
    >
      {Array.from({ length: count }, (_, stat) => (
        <div
          className="zrv-content-skeleton__stat"
          key={stat}
        >
          <span className="zrv-content-skeleton__block zrv-content-skeleton__stat-label" />

          <span className="zrv-content-skeleton__block zrv-content-skeleton__stat-value" />

          <span className="zrv-content-skeleton__block zrv-content-skeleton__stat-sub" />
        </div>
      ))}
    </div>
  )
}

export default function ContentSkeleton({
  label = 'Loading content',
  variant = 'content',
  columns = 6,
  rows = 8,
  pageChrome = true,
  stats = true,
  filters = true,
  actions = variant === 'form' ? 4 : 5,
  tableChrome = true,
  statCount = 4,
  stepCount = 4,
  fieldCount = 6,
  summary = true,
}) {
  return (
    <div
      className={`zrv-content-skeleton zrv-content-skeleton--${variant}`}
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <span className="sr-only">{label}</span>

      <div
        className="zrv-content-skeleton__visual"
        aria-hidden="true"
      >
        {variant === 'form' ? (
          <>
            {pageChrome && (
              <PageHead actions={actions} />
            )}

            {stepCount > 0 && (
              <div
                className="zrv-content-skeleton__steps"
                style={{
                  gridTemplateColumns: `repeat(${stepCount}, minmax(0, 1fr))`,
                }}
              >
                {Array.from(
                  { length: stepCount },
                  (_, index) => (
                    <span
                      className="zrv-content-skeleton__block"
                      key={index}
                    />
                  ),
                )}
              </div>
            )}

            <div
              className="zrv-content-skeleton__layout"
              style={
                summary
                  ? undefined
                  : {
                      gridTemplateColumns: 'minmax(0, 1fr)',
                    }
              }
            >
              <div className="zrv-content-skeleton__panel">
                <span className="zrv-content-skeleton__block zrv-content-skeleton__heading" />

                {fieldCount > 0 && (
                  <div className="zrv-content-skeleton__fields">
                    {Array.from(
                      { length: fieldCount },
                      (_, index) => (
                        <div
                          className="zrv-content-skeleton__field"
                          key={index}
                        >
                          <span className="zrv-content-skeleton__block zrv-content-skeleton__label" />

                          <span className="zrv-content-skeleton__block zrv-content-skeleton__input" />
                        </div>
                      ),
                    )}
                  </div>
                )}

                <div className="zrv-content-skeleton__actions">
                  <span className="zrv-content-skeleton__block" />

                  <span className="zrv-content-skeleton__block" />
                </div>
              </div>

              {summary && (
                <div className="zrv-content-skeleton__panel zrv-content-skeleton__summary">
                  <span className="zrv-content-skeleton__block zrv-content-skeleton__heading" />

                  <span className="zrv-content-skeleton__block" />

                  <span className="zrv-content-skeleton__block" />

                  <span className="zrv-content-skeleton__block" />
                </div>
              )}
            </div>
          </>
        ) : variant === 'table' ? (
          <>
            {pageChrome && (
              <PageHead actions={actions} />
            )}

            {pageChrome && stats && (
              <StatsPanel count={statCount} />
            )}

            <div
              className={`zrv-content-skeleton__panel zrv-content-skeleton__table-panel${
                tableChrome
                  ? ''
                  : ' zrv-content-skeleton__table-panel--embedded'
              }`}
            >
              {tableChrome && (
                <div className="zrv-content-skeleton__report-head">
                  <span className="zrv-content-skeleton__block zrv-content-skeleton__heading" />

                  <span className="zrv-content-skeleton__block zrv-content-skeleton__head-tools" />
                </div>
              )}

              <div
                className="zrv-content-skeleton__table-head"
                style={{ '--cols': columns }}
              >
                {Array.from(
                  { length: columns },
                  (_, column) => (
                    <span
                      className="zrv-content-skeleton__th"
                      key={column}
                    />
                  ),
                )}
              </div>

              <div
                className="zrv-content-skeleton__table"
                style={{ '--cols': columns }}
              >
                {Array.from({ length: rows }, (_, row) => (
                  <div
                    className={`zrv-content-skeleton__row zrv-content-skeleton__row--tone${row % 3}`}
                    key={row}
                  >
                    {Array.from(
                      { length: columns },
                      (_, column) => (
                        <span
                          className={`zrv-content-skeleton__block zrv-content-skeleton__td zrv-content-skeleton__td--w${
                            (row * columns + column) % 5
                          }${
                            column === 0
                              ? ' zrv-content-skeleton__td--first'
                              : ''
                          }`}
                          key={column}
                        />
                      ),
                    )}
                  </div>
                ))}
              </div>

              <div className="zrv-content-skeleton__pager">
                <span className="zrv-content-skeleton__block" />

                <span className="zrv-content-skeleton__block" />
              </div>
            </div>
          </>
        ) : variant === 'list' ? (
          <>
            {pageChrome && (
              <PageHead actions={actions} />
            )}

            <ListPanel
              rows={rows}
              filters={filters}
            />
          </>
        ) : variant === 'detail' ? (
          <>
            {pageChrome && (
              <PageHead actions={actions} />
            )}

            <DetailPanel />
          </>
        ) : variant === 'dashboard' ? (
          <>
            {pageChrome && (
              <PageHead actions={actions} />
            )}

            {stats && (
              <StatsPanel count={statCount} />
            )}

            <div className="zrv-content-skeleton__dash-panels">
              <div className="zrv-content-skeleton__panel">
                <span className="zrv-content-skeleton__block zrv-content-skeleton__heading" />

                <div className="zrv-content-skeleton__chart">
                  {Array.from({ length: 7 }, (_, bar) => (
                    <span
                      className="zrv-content-skeleton__block"
                      key={bar}
                    />
                  ))}
                </div>

                <div className="zrv-content-skeleton__pager">
                  <span className="zrv-content-skeleton__block" />

                  <span className="zrv-content-skeleton__block" />
                </div>
              </div>

              <div className="zrv-content-skeleton__panel">
                <span className="zrv-content-skeleton__block zrv-content-skeleton__heading" />

                {Array.from({ length: 5 }, (_, row) => (
                  <div
                    className="zrv-content-skeleton__list-row"
                    key={row}
                  >
                    <span className="zrv-content-skeleton__block zrv-content-skeleton__avatar" />

                    <span className="zrv-content-skeleton__list-copy">
                      <span className="zrv-content-skeleton__block zrv-content-skeleton__list-title" />

                      <span className="zrv-content-skeleton__block zrv-content-skeleton__list-meta" />
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </>
        ) : variant === 'split' ? (
          <>
            {pageChrome && (
              <PageHead actions={actions} />
            )}

            <div className="zrv-content-skeleton__split">
              <ListPanel
                rows={rows}
                filters={filters}
              />

              <DetailPanel />
            </div>
          </>
        ) : (
          <>
            {pageChrome && variant !== 'inline' && (
              <PageHead actions={actions} />
            )}

            <span className="zrv-content-skeleton__block zrv-content-skeleton__heading" />

            <span className="zrv-content-skeleton__block" />

            <span className="zrv-content-skeleton__block" />

            {variant !== 'inline' && (
              <span className="zrv-content-skeleton__block" />
            )}

            {variant !== 'inline' && (
              <div className="zrv-content-skeleton__stats">
                {Array.from({ length: 4 }, (_, stat) => (
                  <div
                    className="zrv-content-skeleton__stat"
                    key={stat}
                  >
                    <span className="zrv-content-skeleton__block zrv-content-skeleton__stat-label" />

                    <span className="zrv-content-skeleton__block zrv-content-skeleton__stat-value" />

                    <span className="zrv-content-skeleton__block zrv-content-skeleton__stat-sub" />
                  </div>
                ))}
              </div>
            )}

            {variant !== 'inline' && (
              <div className="zrv-content-skeleton__panel">
                {Array.from({ length: 5 }, (_, row) => (
                  <span
                    className="zrv-content-skeleton__block"
                    key={row}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}