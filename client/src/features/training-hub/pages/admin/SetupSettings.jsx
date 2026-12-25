// Setup → Settings: hub-wide values (definitions and values from GET /setup/settings), saved
// together with PUT /setup/settings.
import { useCallback, useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useAdminAction, useResource } from '@/features/security-administration/useAdminData.js'
import { trainingHubService } from '../../trainingHubService.js'
import { plural } from '../../thFormat.js'
import { ThCard } from '../delivery/deliveryKit.jsx'

const GROUPS = [
  [
    'Skill levels & results',
    'award',
    'How passing a session changes skill levels, and the exam defaults.',
    [
      'LEVEL_RAISE_ON_PASS',
      'LEVEL_CAP_AT_TARGET',
      'NO_EXAM_RAISES_LEVEL',
      'PASS_THEORY_DEFAULT',
      'PASS_PRACTICAL_DEFAULT',
      'MIN_QUESTIONS',
    ],
  ],
  [
    'Requests',
    'clipboard-list',
    'Waitlist, reminders and the yearly training budget.',
    ['WAITLIST_AUTO_PROMOTE', 'REMIND_AFTER_DAYS', 'ANNUAL_BUDGET_SAR'],
  ],
  [
    'Job Skills Matrix validation',
    'grid-3x3',
    'Checks every position profile must pass.',
    ['JSM_HR_APPROVAL', 'JSM_MIN_REQUIRED', 'JSM_REQUIRE_BEHAVIOURAL', 'JSM_MANDATORY_SKILLS'],
  ],
]

/** Upper bounds the API applies to some whole-number settings. */
const MAX = Object.freeze({
  PASS_THEORY_DEFAULT: 100,
  PASS_PRACTICAL_DEFAULT: 10,
  LEVEL_RAISE_ON_PASS: 4,
})
const MIN = Object.freeze({ MIN_QUESTIONS: 1 })

/** Known groups first, then any setting the server defines that no group lists. */
function groupsOf(definitions) {
  const listed = new Set(GROUPS.flatMap(([, , , keys]) => keys))
  const others = Object.keys(definitions).filter((key) => !listed.has(key))
  return [...GROUPS, ['Other', 'settings', 'Further Training Hub settings.', others]]
    .map(([title, icon, hint, keys]) => [title, icon, hint, keys.filter((key) => definitions[key])])
    .filter(([, , , keys]) => keys.length)
}

/** Client checks matching the setting types and the API's ranges; the server stays the authority. */
function validate(definitions, values) {
  const errors = {}
  for (const [key, def] of Object.entries(definitions)) {
    const value = String(values[key] ?? '').trim()
    if (def.type === 'int') {
      if (!/^\d+$/.test(value)) errors[key] = 'Enter a whole number (0 or more).'
      else if (MAX[key] !== undefined && Number(value) > MAX[key])
        errors[key] = `Enter a number from ${MIN[key] ?? 0} to ${MAX[key]}.`
      else if (MIN[key] !== undefined && Number(value) < MIN[key])
        errors[key] = `Enter at least ${MIN[key]}.`
    }
    if (def.type === 'text' && value.length > 1000) errors[key] = 'Keep it under 1000 characters.'
  }
  return errors
}

/** @param {{ canManage: boolean }} props */
export default function SetupSettings({ canManage }) {
  const load = useCallback((signal) => trainingHubService.settings(signal), [])
  const settings = useResource('training-hub:setup:settings', load, { preserveDataOnError: true })
  return (
    <ResourceState
      resource={settings}
      label="Training Hub settings"
      loadingVariant="split"
      empty="No settings are defined."
      isEmpty={(data) => !data || !Object.keys(data.definitions ?? {}).length}
    >
      {(data) => (
        // Keyed by the saved values: the form starts again from the server copy after a save.
        <SettingsForm
          key={JSON.stringify(data.values)}
          data={data}
          canManage={canManage}
          onSaved={settings.reload}
        />
      )}
    </ResourceState>
  )
}

function SettingsForm({ data, canManage, onSaved }) {
  const [values, setValues] = useState(() => ({ ...data.values }))
  const [tried, setTried] = useState(false)
  const action = useAdminAction()
  const errors = tried ? validate(data.definitions, values) : {}
  const changed = Object.keys(data.definitions).filter(
    (key) => String(values[key] ?? '') !== String(data.values[key] ?? ''),
  ).length
  const locked = !canManage || action.pending

  const save = async (event) => {
    event.preventDefault()
    setTried(true)
    const found = validate(data.definitions, values)
    if (Object.keys(found).length) {
      document.getElementById(`th-setting-${Object.keys(found)[0]}`)?.focus()
      return
    }
    const clean = Object.fromEntries(
      Object.keys(data.definitions).map((key) => [key, String(values[key] ?? '').trim()]),
    )
    const outcome = await action.run(() => trainingHubService.saveSettings({ values: clean }), {
      success: 'Settings saved.',
    })
    if (outcome.status === 'success' || outcome.status === 'unknown') onSaved()
  }

  return (
    <form className="th-ds-work" onSubmit={save} noValidate>
      <div className="th-ds-settings">
        {groupsOf(data.definitions).map(([title, icon, hint, keys]) => (
          <ThCard key={title} title={title} hint={hint} icon={icon}>
            <div className="th-ds-setting-list">
              {keys.map((key) => (
                <SettingRow
                  key={key}
                  id={`th-setting-${key}`}
                  settingKey={key}
                  def={data.definitions[key]}
                  value={values[key] ?? ''}
                  changed={String(values[key] ?? '') !== String(data.values[key] ?? '')}
                  error={errors[key]}
                  disabled={locked}
                  onChange={(value) => setValues((cur) => ({ ...cur, [key]: value }))}
                />
              ))}
            </div>
          </ThCard>
        ))}
      </div>
      {canManage && (
        <div className={`th-ds-unsaved th-ds-unsaved--sticky${changed ? '' : ' is-idle'}`}>
          <span role="status">
            <OrvexaIcon name={changed ? 'pencil' : 'circle-check'} size={15} />{' '}
            {changed ? plural(changed, 'unsaved change') : 'All settings are saved'}
          </span>
          <div className="th-ds-actions">
            <button
              type="button"
              className="btn-secondary zrv-hr-btn"
              disabled={!changed || action.pending}
              onClick={() => {
                setValues({ ...data.values })
                setTried(false)
              }}
            >
              Discard
            </button>
            <button
              type="submit"
              className="btn-primary zrv-hr-btn"
              disabled={!changed || action.pending}
            >
              <OrvexaIcon name="save" size={16} /> {action.pending ? 'Saving…' : 'Save settings'}
            </button>
          </div>
        </div>
      )}
    </form>
  )
}

function SettingRow({ id, settingKey, def, value, changed, error, disabled, onChange }) {
  const flag = def.type === 'flag'
  return (
    <div className={`th-ds-setting${changed ? ' is-changed' : ''}`}>
      <div className="th-ds-setting__label">
        <label htmlFor={id}>{def.label}</label>
        <small className="zrv-hr-mono">{settingKey}</small>
      </div>
      <div className="th-ds-setting__control">
        {flag ? (
          <span className="th-ds-switch-row th-ds-switch-row--inline">
            <input
              id={id}
              type="checkbox"
              role="switch"
              className="th-ds-switch"
              checked={value === 'Y'}
              disabled={disabled}
              onChange={(event) => onChange(event.target.checked ? 'Y' : 'N')}
            />
            <span aria-hidden="true">{value === 'Y' ? 'On' : 'Off'}</span>
          </span>
        ) : (
          <input
            id={id}
            className={`ux-input zrv-hr-input ${def.type === 'text' ? 'th-ds-input--wide' : 'th-ds-input--narrow'}`}
            inputMode={def.type === 'int' ? 'numeric' : undefined}
            maxLength={def.type === 'text' ? 1000 : 12}
            value={value}
            disabled={disabled}
            placeholder={def.type === 'text' ? 'Comma-separated codes' : undefined}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            onChange={(event) => onChange(event.target.value)}
          />
        )}
        {error && (
          <small id={`${id}-error`} className="th-ds-error">
            {error}
          </small>
        )}
      </div>
    </div>
  )
}
