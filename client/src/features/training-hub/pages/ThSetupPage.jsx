// Training Hub Setup (ported from traininghub/apps/web/src/pages/setup.tsx) as an HR settings
// workspace: a section track, then the chosen section. The skills library lives on the Job
// Skills Matrix page, as in the hub. Each section is lazily loaded; it shows only when the caller
// holds a permission its API reads need (the API stays the authority).
import { Suspense, lazy, useRef } from 'react'
import { useSearchParams } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import ContentSkeleton from '@/components/feedback/ContentSkeleton.jsx'
import usePermissions from '@/features/access/usePermissions.js'
import ThPage from '../components/ThPage.jsx'

const SetupRules = lazy(() => import('./admin/SetupRules.jsx'))
const SetupSettings = lazy(() => import('./admin/SetupSettings.jsx'))
const SetupEmployees = lazy(() => import('./admin/SetupEmployees.jsx'))
const SetupIntegration = lazy(() => import('./admin/SetupIntegration.jsx'))
const SetupRouting = lazy(() => import('./admin/SetupRouting.jsx'))

const P = (resource, action) => `TRAINING_HUB.${resource}:${action}`
const SETUP = [P('SETUP', 'VIEW'), P('SETUP', 'MANAGE')]

/** Sections with the permissions (any one) their reads need, matching the server routes. */
const TABS = Object.freeze([
  {
    value: 'rules',
    label: 'Eligibility rules',
    hint: 'Block, warn or ignore',
    icon: 'shield-check',
    needs: SETUP,
  },
  {
    value: 'settings',
    label: 'Settings',
    hint: 'Levels, requests, matrix',
    icon: 'sliders-horizontal',
    needs: SETUP,
  },
  {
    value: 'people',
    label: 'Employees & positions',
    hint: 'Fusion directory',
    icon: 'users',
    needs: [P('DIRECTORY', 'VIEW')],
  },
  {
    value: 'integration',
    label: 'Fusion integration',
    hint: 'Status, sync and history',
    icon: 'refresh-cw',
    needs: [P('INTEGRATION', 'VIEW'), P('INTEGRATION', 'RUN')],
  },
  {
    value: 'routing',
    label: 'Approval routing',
    hint: 'Workflow Manager V2',
    icon: 'workflow',
    needs: null,
  },
])

export default function ThSetupPage() {
  const { can } = usePermissions()
  const [params, setParams] = useSearchParams()
  const tabs = TABS.filter((t) => t.needs === null || t.needs.some((key) => can(key)))
  const index = Math.max(
    0,
    tabs.findIndex((t) => t.value === params.get('tab')),
  )
  const tab = tabs[index].value
  const canManage = can(P('SETUP', 'MANAGE'))
  const refs = useRef([])

  const choose = (next, focus = false) => {
    const target = tabs[(next + tabs.length) % tabs.length]
    setParams({ tab: target.value }, { replace: true })
    if (focus) refs.current[(next + tabs.length) % tabs.length]?.focus()
  }
  const onKeyDown = (event) => {
    const moves = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: tabs.length - 1 }
    if (!(event.key in moves)) return
    event.preventDefault()
    choose(moves[event.key], true)
  }

  return (
    <ThPage
      title="Training setup"
      subtitle="Everything here is data, not code. Changes apply to new requests; requests already in approval keep their route. Every change is audited."
    >
      <div
        className="zrv-hr-track th-ds-tabs"
        role="tablist"
        aria-label="Setup sections"
        style={{ '--step': index, '--n': tabs.length }}
        onKeyDown={onKeyDown}
      >
        <span className="zrv-hr-track__fill" aria-hidden="true" />
        {tabs.map((t, i) => (
          <button
            key={t.value}
            ref={(node) => {
              refs.current[i] = node
            }}
            type="button"
            role="tab"
            id={`th-setup-tab-${t.value}`}
            aria-selected={t.value === tab}
            aria-controls="th-setup-panel"
            tabIndex={t.value === tab ? 0 : -1}
            className="zrv-hr-track__step"
            onClick={() => choose(i)}
          >
            <span className="zrv-hr-track__n" aria-hidden="true">
              <OrvexaIcon name={t.icon} size={15} />
            </span>
            <span className="zrv-hr-track__t">
              <b>{t.label}</b>
              <small>{t.hint}</small>
            </span>
          </button>
        ))}
      </div>
      <div
        id="th-setup-panel"
        role="tabpanel"
        className="th-ds-work"
        aria-labelledby={`th-setup-tab-${tab}`}
      >
        <Suspense fallback={<ContentSkeleton variant="table" label="Loading this section" />}>
          {tab === 'rules' && <SetupRules canManage={canManage} />}
          {tab === 'settings' && <SetupSettings canManage={canManage} />}
          {tab === 'people' && <SetupEmployees canManage={canManage} />}
          {tab === 'integration' && <SetupIntegration canRun={can(P('INTEGRATION', 'RUN'))} />}
          {tab === 'routing' && <SetupRouting />}
        </Suspense>
      </div>
    </ThPage>
  )
}
