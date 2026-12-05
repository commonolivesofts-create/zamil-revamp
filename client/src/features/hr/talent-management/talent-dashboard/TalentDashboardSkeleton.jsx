
import '@/styles/hr-talent-dashboard.css'
import '@/styles/HrDashboardSkeleton.css'

function Block({ width, height, className = '' }) {
  return (
    <span
      className={`zrv-hds-block ${className}`.trim()}
      style={{ width, height }}
      aria-hidden="true"
    />
  )
}

function HeaderSkeleton() {
  return (
    <div className="td-masthead__bar">
      <Block width="235px" height="12px" />

      <div className="td-masthead__tools">
        <div className="td-years">
          {Array.from({ length: 5 }, (_, index) => (
            <Block
              key={index}
              width="54px"
              height="30px"
            />
          ))}
        </div>

        <Block width="36px" height="36px" />

        <Block
          width="144px"
          height="37px"
          className="zrv-hds-pill"
        />
      </div>
    </div>
  )
}

function PulseSkeleton() {
  return (
    <ul className="td-pulse">
      {Array.from({ length: 4 }, (_, index) => (
        <li key={index}>
          <span className="td-pulse__icon">
            <Block width="28px" height="28px" />
          </span>

          <span className="td-pulse__label">
            <Block width="92px" height="12px" />
          </span>

          <span className="td-pulse__row">
            <b className="td-pulse__value">
              <Block width="72px" height="26px" />
            </b>
          </span>
        </li>
      ))}
    </ul>
  )
}

function IndexSkeleton() {
  return (
    <div className="td-index">
      <div className="td-index__dial">
        <svg
          viewBox="0 0 220 124"
          aria-hidden="true"
        >
          {Array.from({ length: 21 }, (_, index) => {
            const angle =
              Math.PI - (index / 20) * Math.PI

            const inner = index % 5 ? 99 : 95

            return (
              <line
                key={index}
                x1={110 + Math.cos(angle) * inner}
                y1={112 - Math.sin(angle) * inner}
                x2={110 + Math.cos(angle) * 104}
                y2={112 - Math.sin(angle) * 104}
                className="td-index__tick"
              />
            )
          })}

          <path
            d="M20 112 A90 90 0 0 1 200 112"
            className="td-index__track"
          />
        </svg>

        <div className="td-index__score">
          <b>
            <Block width="145px" height="42px" />
          </b>

          <Block width="95px" height="10px" />
        </div>
      </div>

      <ul className="td-index__parts">
        {Array.from({ length: 6 }, (_, index) => (
          <li key={index}>
            <Block
              width="8px"
              height="8px"
              className="zrv-hds-circle"
            />

            <Block width="110px" height="10px" />

            <b>
              <Block width="35px" height="11px" />
            </b>
          </li>
        ))}
      </ul>
    </div>
  )
}

function MastheadSkeleton() {
  return (
    <header className="td-masthead">
      <div
        className="td-masthead__glow"
        aria-hidden="true"
      >
        <i />
        <i />
        <i />
      </div>

      <HeaderSkeleton />

      <div className="td-masthead__hero">
        <div className="td-masthead__intro">
          <h1>
            <Block
              width="350px"
              height="48px"
              className="zrv-hds-title"
            />
          </h1>

          <p>
            <Block width="490px" height="14px" />
          </p>

          <PulseSkeleton />

          <div className="td-masthead__stamp">
            <Block
              width="9px"
              height="9px"
              className="zrv-hds-circle"
            />

            <Block width="90px" height="11px" />
          </div>
        </div>

        <IndexSkeleton />
      </div>
    </header>
  )
}

function LowerPanelsSkeleton() {
  return (
    <>
      <section className="td-ticker zrv-hds-ticker">
        {Array.from({ length: 6 }, (_, index) => (
          <div className="zrv-hds-ticker-item" key={index}>
            <Block width="16px" height="16px" />
            <Block width="90px" height="12px" />
            <Block width="35px" height="15px" />
          </div>
        ))}
      </section>

      <div className="td-bento">
        <section className="td-card td-span-7 zrv-hds-panel">
          <Block width="170px" height="20px" />

          <div className="zrv-hds-talent-summary">
            <div className="zrv-hds-ring" />

            <div className="zrv-hds-copy">
              <Block width="95px" height="38px" />
              <Block width="125px" height="12px" />
            </div>
          </div>

          <div className="zrv-hds-mini-grid">
            {Array.from({ length: 3 }, (_, index) => (
              <div key={index}>
                <Block width="100%" height="12px" />
                <Block width="65px" height="26px" />
              </div>
            ))}
          </div>
        </section>

        <section className="td-card td-span-5 zrv-hds-panel">
          <Block width="170px" height="20px" />
          <Block width="100px" height="42px" />

          <div className="zrv-hds-chart">
            {[30, 50, 42, 70, 65, 85].map(
              (height, index) => (
                <Block
                  key={index}
                  width="100%"
                  height={`${height}%`}
                />
              ),
            )}
          </div>
        </section>
      </div>
    </>
  )
}

export default function TalentDashboardSkeleton() {
  return (
    <div
      className="td zrv-hds"
      role="status"
      aria-label="Loading talent dashboard"
      aria-busy="true"
    >
      <div aria-hidden="true">
        <MastheadSkeleton />
        <LowerPanelsSkeleton />
      </div>
    </div>
  )
}
