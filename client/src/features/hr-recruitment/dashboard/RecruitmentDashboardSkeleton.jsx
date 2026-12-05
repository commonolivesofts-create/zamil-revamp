
import '@/styles/hr-recruitment.css'
import '@/styles/hr-insight-report.css'
import '@/styles/hr-recruitment-dashboard.css'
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
    <header className="zrv-rd-head">
      <div>
        <Block width="230px" height="10px" />

        <h1 className="zrv-rd-title">
          <Block width="145px" height="22px" />
        </h1>

        <div className="zrv-rd-sub">
          <Block width="440px" height="13px" />
        </div>
      </div>

      <div className="zrv-rd-head__tools">
        <Block width="90px" height="12px" />

        <div className="zrv-rd-periods">
          {Array.from({ length: 5 }, (_, index) => (
            <Block
              key={index}
              width="42px"
              height="30px"
            />
          ))}
        </div>

        <Block width="38px" height="38px" />

        <Block width="154px" height="38px" />
      </div>
    </header>
  )
}

function BannerSkeleton() {
  return (
    <section className="zrv-rd-banner zrv-hds-banner">
      <div className="zrv-rd-banner__hero">
        <Block
          width="136px"
          height="28px"
          className="zrv-hds-pill"
        />

        <b>
          <Block width="62px" height="62px" />
        </b>

        <small>
          <Block width="210px" height="12px" />
          <Block width="155px" height="12px" />
        </small>

        <Block width="74px" height="12px" />
      </div>

      <ul className="zrv-rd-banner__counters">
        {Array.from({ length: 3 }, (_, index) => (
          <li key={index}>
            <span className="zrv-rd-banner__dot">
              <Block width="38px" height="38px" />
            </span>

            <span className="zrv-hds-copy">
              <Block width="42px" height="25px" />
              <Block width="92px" height="11px" />
              <Block width="65px" height="10px" />
            </span>
          </li>
        ))}
      </ul>

      <div className="zrv-rd-banner__gauge">
        <svg
          viewBox="0 0 200 112"
          aria-hidden="true"
        >
          <path
            d="M20 100 A80 80 0 0 1 180 100"
            className="zrv-rd-banner__track"
          />
        </svg>

        <div className="zrv-rd-banner__gauge-n">
          <Block width="65px" height="22px" />
          <Block width="80px" height="10px" />
          <Block width="100px" height="9px" />
        </div>
      </div>
    </section>
  )
}

function JourneySkeleton() {
  return (
    <section className="zrv-rd-journey">
      <header className="zrv-rd-journey__head">
        <h2>
          <Block width="180px" height="18px" />
        </h2>

        <p>
          <Block width="580px" height="12px" />
        </p>
      </header>

      <ol className="zrv-rd-journey__flow">
        {Array.from({ length: 5 }, (_, index) => (
          <li
            className="zrv-rd-stage"
            key={index}
            style={{
              '--i': index,
              '--c': 'var(--muted)',
            }}
          >
            <div className="zrv-rd-stage__card">
              <header className="zrv-rd-stage__head">
                <span className="zrv-rd-stage__icon">
                  <Block width="38px" height="38px" />
                </span>

                <span className="zrv-rd-stage__title">
                  <Block width="55px" height="9px" />
                  <Block width="90px" height="15px" />
                </span>

                <Block width="25px" height="25px" />
              </header>

              <ul className="zrv-rd-stage__kpis">
                {Array.from({ length: 3 }, (_, row) => (
                  <li key={row}>
                    <span className="zrv-rd-stage__label">
                      <Block width="90px" height="11px" />
                    </span>

                    <b className="zrv-rd-stage__value">
                      <Block width="35px" height="22px" />
                    </b>

                    <small className="zrv-rd-stage__hint">
                      <Block width="65px" height="9px" />
                    </small>
                  </li>
                ))}
              </ul>
            </div>

            {index < 4 && (
              <span className="zrv-rd-stage__link">
                <i />
              </span>
            )}
          </li>
        ))}
      </ol>
    </section>
  )
}

function LowerPanelsSkeleton() {
  return (
    <div className="zrv-rd-grid">
      <section className="zrv-hds-panel zrv-rd-span-8">
        <Block width="185px" height="20px" />

        <div className="zrv-hds-chart">
          {[40, 64, 55, 78, 60, 84, 50].map(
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

      <section className="zrv-hds-panel zrv-rd-span-4">
        <Block width="150px" height="20px" />

        {[100, 85, 70, 55, 40].map(
          (width, index) => (
            <div
              key={index}
              className="zrv-hds-funnel-row"
            >
              <Block width="80px" height="12px" />
              <Block width={`${width}%`} height="24px" />
            </div>
          ),
        )}
      </section>
    </div>
  )
}

export default function RecruitmentDashboardSkeleton() {
  return (
    <div
      className="zrv-hr zrv-hr--recruitment-dashboard zrv-rd zrv-hds"
      role="status"
      aria-label="Loading recruitment dashboard"
      aria-busy="true"
    >
      <div aria-hidden="true">
        <HeaderSkeleton />
        <BannerSkeleton />
        <JourneySkeleton />
        <LowerPanelsSkeleton />
      </div>
    </div>
  )
}
