
import '@/components/feedback/ContentSkeleton.css'
import './DashboardSkeleton.css'

function SkeletonBlock({
  className = '',
  width,
  height,
}) {
  return (
    <span
      className={`zrv-content-skeleton__block zrv-dws-block ${className}`.trim()}
      style={{ width, height }}
    />
  )
}

function SocialSkeleton({ share = false }) {
  return (
    <div
      className={`zrv-dws-social${
        share ? ' zrv-dws-social--share' : ''
      }`}
    >
      {share && (
        <SkeletonBlock className="zrv-dws-social-icon" />
      )}

      <SkeletonBlock
        width={share ? '125px' : '112px'}
        height="11px"
      />

      <div className="zrv-dws-social-buttons">
        {[86, 96, 50].map((width, index) => (
          <div
            className="zrv-dws-social-pill"
            key={index}
            style={{ width }}
          >
            <SkeletonBlock className="zrv-dws-social-circle" />

            <SkeletonBlock
              width="65%"
              height="8px"
            />
          </div>
        ))}
      </div>
    </div>
  )
}

function BrandingSkeleton() {
  return (
    <div className="zrv-dws-brandbar">
      <div className="zrv-dws-brand">
        <div className="zrv-dws-logo">
          <SkeletonBlock
            width="85%"
            height="30px"
          />
        </div>

        <div className="zrv-dws-brand-copy">
          <SkeletonBlock
            width="154px"
            height="11px"
          />

          <SkeletonBlock
            width="128px"
            height="8px"
          />
        </div>
      </div>

      <SocialSkeleton />
    </div>
  )
}

function ProfileSkeleton() {
  return (
    <section className="zrv-dws-profile">
      <SkeletonBlock
        className="zrv-dws-date"
        width="85%"
        height="9px"
      />

      <div className="zrv-dws-greeting">
        <SkeletonBlock
          width="36px"
          height="2px"
        />

        <SkeletonBlock
          width="240px"
          height="10px"
        />
      </div>

      <div className="zrv-dws-avatar-ring">
        <SkeletonBlock className="zrv-dws-avatar" />
      </div>

      <SkeletonBlock
        className="zrv-dws-name"
        width="82%"
        height="52px"
      />

      <div className="zrv-dws-profile-facts">
        {[90, 110, 90].map((width, index) => (
          <div
            className="zrv-dws-profile-fact"
            key={index}
          >
            <SkeletonBlock
              width="55px"
              height="8px"
            />

            <SkeletonBlock
              width={`${width}px`}
              height="13px"
            />
          </div>
        ))}
      </div>

      <SocialSkeleton share />
    </section>
  )
}

function WorkspaceRowSkeleton() {
  return (
    <div className="zrv-dws-workspace-row">
      <SkeletonBlock className="zrv-dws-row-icon" />

      <div className="zrv-dws-row-copy">
        <SkeletonBlock
          width="65%"
          height="11px"
        />

        <SkeletonBlock
          width="30%"
          height="8px"
        />
      </div>

      <SkeletonBlock className="zrv-dws-row-arrow" />
    </div>
  )
}

function WorkspaceNavigationSkeleton() {
  return (
    <div className="zrv-dws-navigation">
      {Array.from({ length: 5 }, (_, index) => (
        <div
          key={index}
          className={`zrv-dws-nav-card${
            index === 0
              ? ' zrv-dws-nav-card--active'
              : ''
          }`}
        >
          <SkeletonBlock className="zrv-dws-nav-icon" />

          <div className="zrv-dws-nav-copy">
            <SkeletonBlock
              width="85%"
              height="10px"
            />

            <SkeletonBlock
              width="100%"
              height="8px"
            />
          </div>
        </div>
      ))}
    </div>
  )
}

function WorkspaceSkeleton() {
  return (
    <section className="zrv-dws-workspace">
      <div className="zrv-dws-workspace-label">
        <SkeletonBlock
          width="9px"
          height="9px"
          className="zrv-dws-dot"
        />

        <SkeletonBlock
          width="220px"
          height="10px"
        />
      </div>

      <div className="zrv-dws-workspace-layout">
        <div className="zrv-dws-card-stack">
          <article className="zrv-dws-workspace-card">
            <div className="zrv-dws-card-header">
              <SkeletonBlock
                width="78px"
                height="9px"
              />

              <SkeletonBlock className="zrv-dws-card-icon" />
            </div>

            <SkeletonBlock
              className="zrv-dws-card-title"
              width="78%"
              height="27px"
            />

            <SkeletonBlock
              className="zrv-dws-card-description"
              width="68%"
              height="10px"
            />

            <div className="zrv-dws-workspace-rows">
              {Array.from({ length: 4 }, (_, index) => (
                <WorkspaceRowSkeleton key={index} />
              ))}
            </div>
          </article>
        </div>

        <WorkspaceNavigationSkeleton />
      </div>
    </section>
  )
}

export default function DashboardSkeleton() {
  return (
    <div
      className="zrv-ws zrv-dashboard-skeleton"
      role="status"
      aria-label="Loading dashboard"
      aria-busy="true"
    >
      <div
        className="scene zrv-dws-scene"
        aria-hidden="true"
      >
        <div className="zrv-dws-shell">
          <BrandingSkeleton />

          <div className="zrv-dws-main">
            <ProfileSkeleton />

            <WorkspaceSkeleton />
          </div>
        </div>
      </div>
    </div>
  )
}
