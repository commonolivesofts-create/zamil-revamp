import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import ContentSkeleton from '@/components/feedback/ContentSkeleton.jsx'
import usePermissions from '@/features/access/usePermissions.js'
import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import {
  Card,
  Distribution,
  Foot,
  Hero,
} from '@/features/hr/recruitment/shared/components/InsightCards.jsx'
import ThPage from '../components/ThPage.jsx'
import { useTrainingHub } from '../TrainingHubContext.js'
import { trainingHubService } from '../trainingHubService.js'
import { invalidateLookups, loadLookups } from '../trainingHubLookups.js'
import JsmProfiles from './skills/JsmProfiles.jsx'
import { SkillsFrame } from './skills/skillsUi.jsx'

// Job Skills Matrix, an HR workspace: position profiles (add / update / replace / remove / copy
// skills, submit, HR approval), the position × skill matrix, gap analysis, the skills library
// (the only place it is edited) and Fusion job mapping. Only the profiles tab loads with the
// page; the other tabs load on first open. The selected position is kept in ?position=.
const JsmMatrix = lazy(() => import('./skills/JsmMatrix.jsx'))
const JsmGaps = lazy(() => import('./skills/JsmGaps.jsx'))
const JsmLibrary = lazy(() => import('./skills/JsmLibrary.jsx'))
const JsmJobs = lazy(() => import('./skills/JsmJobs.jsx'))

const loadPositions = (signal) => trainingHubService.positions(signal)

const STATUS = Object.freeze([
  ['APPROVED', 'Approved', 'ok'],
  ['PENDING', 'Pending HR', 'progress'],
  ['RETURNED', 'Returned', 'bad'],
  ['DRAFT', 'Draft', 'draft'],
])

export default function ThJsmPage() {
  return (
    <ThPage
      title="Job Skills Matrix"
      subtitle="Define the skills each position needs, approve profile versions and see where people fall short."
    >
      <Jsm />
    </ThPage>
  )
}

function Jsm() {
  const { me } = useTrainingHub()
  const { can } = usePermissions()
  const perms = {
    hr: can('TRAINING_HUB.POSITIONS:MANAGE'),
    approver: can('TRAINING_HUB.POSITIONS:APPROVE'),
    setup: can('TRAINING_HUB.SETUP:VIEW') || can('TRAINING_HUB.SETUP:MANAGE'),
    // Library and job-mapping changes need SETUP:MANAGE; SETUP:VIEW sees them read-only.
    setupManage: can('TRAINING_HUB.SETUP:MANAGE'),
  }
  const [params, setParams] = useSearchParams()
  const [tab, setTab] = useState('profiles')
  const [status, setStatus] = useState('')
  const positions = useResource('training-hub:positions', loadPositions, {
    preserveDataOnError: true,
  })
  const lookups = useResource('training-hub:lookups', loadLookups, { preserveDataOnError: true })
  const { reload: reloadPositions } = positions
  const { reload: reloadLookups } = lookups

  /** After any change to a position, a profile or the library: fresh list and lookups. */
  const onChanged = useCallback(() => {
    invalidateLookups()
    reloadLookups()
    reloadPositions()
  }, [reloadLookups, reloadPositions])

  const list = positions.data
  const pinned = Number(params.get('position')) || null
  // A pinned id missing from the loaded list (deleted, or a stale link) falls back to the default.
  const pinnedValid = !list || !pinned || list.some((p) => p.id === pinned)
  const owned = list?.filter((p) => perms.hr || p.ownerPersonId === me.personId) ?? []
  const fallback =
    (perms.approver && list?.find((p) => p.status === 'PENDING')?.id) ||
    owned.find((p) => p.id === me.positionId)?.id ||
    owned.find((p) => p.headcount > 0)?.id ||
    list?.[0]?.id ||
    null
  const sel = pinned && pinnedValid ? pinned : fallback
  const select = useCallback(
    (id) => setParams(id ? { position: String(id) } : {}, { replace: true }),
    [setParams],
  )
  // Pin the default choice in the URL so the selection does not jump when statuses change.
  useEffect(() => {
    if (list && sel && sel !== pinned) select(sel)
  }, [list, sel, pinned, select])

  const counts = useMemo(() => {
    const c = { APPROVED: 0, PENDING: 0, RETURNED: 0, DRAFT: 0, covered: 0, changed: 0 }
    for (const p of list ?? []) {
      c[p.status] = (c[p.status] ?? 0) + 1
      if (p.versionNo > 0) c.covered += p.headcount
      if (p.draftChanged || p.versionNo === 0) c.changed += 1
    }
    return c
  }, [list])
  const ready = positions.status === 'ready' && Boolean(list)

  const tabs = [
    { value: 'profiles', label: 'Position profiles', hint: 'Edit and approve', icon: 'id-card' },
    { value: 'matrix', label: 'Matrix', hint: 'Positions × skills', icon: 'grid-3x3' },
    { value: 'gaps', label: 'Gap analysis', hint: 'Who needs what', icon: 'chart-no-axes-column' },
    ...(perms.setup
      ? [
          {
            value: 'library',
            label: 'Skills library',
            hint: 'Categories & skills',
            icon: 'library',
          },
          { value: 'jobs', label: 'Fusion jobs', hint: 'Jobs → positions', icon: 'link' },
        ]
      : []),
  ]
  const index = Math.max(
    0,
    tabs.findIndex((t) => t.value === tab),
  )
  const tabRefs = useRef({})
  const onTabKey = (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
    if (!step && event.key !== 'Home' && event.key !== 'End') return
    event.preventDefault()
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? tabs.length - 1
          : (index + step + tabs.length) % tabs.length
    setTab(tabs[next].value)
    tabRefs.current[tabs[next].value]?.focus()
  }
  const pickStatus = (value) => {
    setStatus((current) => (current === value ? '' : value))
    setTab('profiles')
  }

  return (
    <SkillsFrame>
      {positions.status !== 'error' && (
        <section className="zrv-ir-overview" aria-label="Job Skills Matrix overview">
          <div className="zrv-ir-overview__slot">
            <Card index={0} icon="layers" label="Position profiles" theme="mint">
              <Distribution
                total={ready ? list.length : undefined}
                all={() => setStatus('')}
                items={STATUS.map(([key, label, tone]) => ({
                  key,
                  label,
                  tone,
                  count: ready ? counts[key] : undefined,
                  active: status === key,
                  onPick: () => pickStatus(key),
                }))}
              />
            </Card>
          </div>
          <div className="zrv-ir-overview__slot">
            <Card index={1} icon="hourglass" label="Awaiting HR approval" theme="amber">
              <Hero value={ready ? counts.PENDING : undefined} unit="profiles" />
              <Foot>
                {ready &&
                  (perms.approver && counts.PENDING
                    ? 'Open one to approve or return it'
                    : 'Submitted by profile owners')}
              </Foot>
            </Card>
          </div>
          <div className="zrv-ir-overview__slot">
            <Card index={2} icon="users" label="Employees covered" theme="primary">
              <Hero value={ready ? counts.covered : undefined} unit="employees" />
              <Foot>{ready && 'In positions with an approved profile'}</Foot>
            </Card>
          </div>
          <div className="zrv-ir-overview__slot">
            <Card index={3} icon="file-pen-line" label="Changes not in force" theme="mint">
              <Hero value={ready ? counts.changed : undefined} unit="profiles" />
              <Foot>{ready && 'Draft edits or never-approved profiles'}</Foot>
            </Card>
          </div>
        </section>
      )}

      <div
        className="zrv-hr-track th-hs-tabs"
        role="tablist"
        aria-label="Job Skills Matrix"
        style={{ '--step': index, '--n': tabs.length }}
      >
        <span className="zrv-hr-track__fill" aria-hidden="true" />
        {tabs.map((t) => {
          const on = tab === t.value
          const count = t.value === 'profiles' && perms.approver ? counts.PENDING : 0
          return (
            <button
              key={t.value}
              ref={(node) => {
                tabRefs.current[t.value] = node
              }}
              type="button"
              role="tab"
              id={`th-jsm-tab-${t.value}`}
              aria-selected={on}
              aria-controls="th-jsm-panel"
              tabIndex={on ? 0 : -1}
              className="zrv-hr-track__step"
              onClick={() => setTab(t.value)}
              onKeyDown={onTabKey}
            >
              <span className="zrv-hr-track__n">
                <OrvexaIcon name={t.icon} size={15} />
                {count > 0 && (
                  <span className="th-hs-tab-count" aria-label={`${count} pending`}>
                    {count}
                  </span>
                )}
              </span>
              <span className="zrv-hr-track__t">
                <b>{t.label}</b>
                <small>{t.hint}</small>
              </span>
            </button>
          )
        })}
      </div>

      <div id="th-jsm-panel" role="tabpanel" aria-labelledby={`th-jsm-tab-${tab}`}>
        <Suspense
          fallback={<ContentSkeleton variant="table" label="Loading this section" rows={6} />}
        >
          {tab === 'library' ? (
            <JsmLibrary lookups={lookups} canManage={perms.setupManage} onChanged={onChanged} />
          ) : tab === 'matrix' ? (
            <JsmMatrix
              lookups={lookups}
              onOpen={(id) => {
                select(id)
                setTab('profiles')
              }}
            />
          ) : (
            <ResourceState
              resource={positions}
              label="positions"
              loadingVariant="table"
              isEmpty={() => false}
            >
              {(rows) =>
                tab === 'gaps' ? (
                  <JsmGaps positions={rows} lookups={lookups} />
                ) : tab === 'jobs' ? (
                  <JsmJobs positions={rows} canManage={perms.setupManage} onChanged={onChanged} />
                ) : (
                  <JsmProfiles
                    positions={rows}
                    sel={sel}
                    onSelect={select}
                    status={status}
                    onStatus={setStatus}
                    lookups={lookups}
                    perms={perms}
                    onChanged={onChanged}
                  />
                )
              }
            </ResourceState>
          )}
        </Suspense>
      </div>
    </SkillsFrame>
  )
}
