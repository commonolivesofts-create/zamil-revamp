// Job Skills Matrix dialogs: add / replace a profile skill, copy a profile, edit a position,
// return a submitted profile, delete a position. HR inputs (HrField, SearchableLookup,
// RadioCards, ChoiceCards) on the shared dialog.
import { useId, useMemo, useState } from 'react'
import {
  ConfirmDialog,
  Dialog,
  DialogActions,
  Feedback,
} from '@/features/security-administration/components/AdminUi.jsx'
import { useAdminAction } from '@/features/security-administration/useAdminData.js'
import {
  ChoiceCards,
  HrField,
  RadioCards,
  SearchableLookup,
} from '@/features/hr/recruitment/shared/components/RecruitmentInputs.jsx'
import { LEVEL_LABEL } from '../../thFormat.js'
import { trainingHubService } from '../../trainingHubService.js'
import { byId } from '../../trainingHubLookups.js'
import { LevelPips } from './skillsUi.jsx'

/** Form dialog: runs `operation` on submit, then `onSaved(result)` and closes. */
export function FormDialog({
  title,
  description,
  confirmLabel,
  danger,
  disabled,
  operation,
  success,
  onSaved,
  onClose,
  wide,
  children,
}) {
  const action = useAdminAction()
  const submit = async (event) => {
    event.preventDefault()
    if (disabled) return
    const outcome = await action.run(operation, { success })
    if (outcome.status === 'success') {
      onSaved?.(outcome.value)
      onClose()
    } else if (outcome.status === 'unknown') {
      onSaved?.(null)
    }
  }
  return (
    <Dialog
      title={title}
      description={description}
      onClose={onClose}
      busy={action.pending}
      wide={wide}
    >
      <form onSubmit={submit} className="th-hs-stack" noValidate>
        {children}
        <Feedback feedback={action.feedback?.kind === 'success' ? null : action.feedback} />
        <DialogActions
          submit
          onCancel={onClose}
          pending={action.pending}
          confirmLabel={confirmLabel}
          danger={danger}
          confirmDisabled={disabled}
        />
      </form>
    </Dialog>
  )
}

/** Active library skills not already in the profile, as a searchable HR lookup. */
function SkillChooser({ id, lookups, exclude, value, onChange }) {
  const cats = useMemo(() => byId(lookups?.categories), [lookups])
  const options = useMemo(
    () =>
      (lookups?.skills ?? [])
        .filter((s) => s.active && !exclude.has(s.id))
        .map((s) => ({
          code: s.id,
          name: s.name,
          description: [cats.get(s.categoryId)?.name, s.description].filter(Boolean).join(' · '),
          searchText: s.code,
        })),
    [lookups, exclude, cats],
  )
  return (
    <HrField
      id={id}
      label="Skill"
      required
      hint={`${options.length} library skills available. Retired skills are not offered.`}
    >
      <SearchableLookup
        id={id}
        value={value ?? ''}
        options={options}
        onChange={(option) => onChange(option.code)}
        placeholder="Search the skills library…"
        noResults="No skills left to add"
        required
      />
    </HrField>
  )
}

const REQUIREMENTS = Object.freeze([
  { value: 'R', title: 'Required', desc: 'Must reach the target; counts toward readiness.' },
  { value: 'O', title: 'Optional', desc: 'Good to have; also counts toward readiness.' },
  { value: 'U', title: 'Not needed', desc: 'Listed for reference, not measured.' },
])

function RequirementFields({ value, onChange, critical = true }) {
  const id = useId()
  return (
    <>
      <RadioCards
        name={`${id}-req`}
        label="Requirement"
        options={REQUIREMENTS}
        value={value.r}
        onChange={(r) => onChange({ ...value, r, c: r === 'R' && value.c })}
      />
      <div>
        <span className="zrv-hr-label" id={`${id}-level`}>
          Target level · {`L${value.l} ${LEVEL_LABEL[value.l]}`}
        </span>
        <LevelPips
          name={`${id}-level`}
          label="Target level"
          levels={[1, 2, 3, 4]}
          value={value.l}
          onChange={(l) => onChange({ ...value, l })}
        />
      </div>
      {critical && value.r === 'R' && (
        <ChoiceCards
          compact
          label="Critical"
          value={value.c ? 'critical' : ''}
          onChange={(next) => onChange({ ...value, c: next === 'critical' })}
          options={[
            {
              value: 'critical',
              icon: 'star',
              title: 'Critical skill',
              desc: 'Gaps in it are flagged first in readiness and gap analysis.',
              tone: 'fail',
            },
          ]}
        />
      )}
    </>
  )
}

export function AddSkillDialog({ p, lookups, onClose, onSaved }) {
  const id = useId()
  const [skill, setSkill] = useState(null)
  const [v, setV] = useState({ r: 'R', l: 2, c: false })
  const exclude = useMemo(() => new Set(p.skills.map((s) => s.skillId)), [p.skills])
  return (
    <FormDialog
      wide
      title={`Add a skill to ${p.name}`}
      confirmLabel="Add skill"
      disabled={!skill}
      success="Skill added to the profile"
      operation={() =>
        trainingHubService.addPositionSkill(p.id, {
          skillId: skill,
          requirement: v.r,
          targetLevel: v.l,
          critical: v.c,
        })
      }
      onSaved={onSaved}
      onClose={onClose}
    >
      <SkillChooser
        id={`${id}-skill`}
        lookups={lookups}
        exclude={exclude}
        value={skill}
        onChange={setSkill}
      />
      <RequirementFields value={v} onChange={setV} />
    </FormDialog>
  )
}

export function ReplaceSkillDialog({ p, from, lookups, onClose, onSaved }) {
  const id = useId()
  const cur = p.skills.find((s) => s.skillId === from)
  const [skill, setSkill] = useState(null)
  const [v, setV] = useState({
    r: cur?.requirement ?? 'R',
    l: cur?.targetLevel ?? 2,
    c: cur?.critical ?? false,
  })
  const exclude = useMemo(() => new Set(p.skills.map((s) => s.skillId)), [p.skills])
  const name = lookups?.skills?.find((s) => s.id === from)?.name ?? `skill ${from}`
  return (
    <FormDialog
      wide
      title={`Replace ${name}`}
      description="The new skill takes over this skill's requirement and target level unless you change them."
      confirmLabel="Replace"
      disabled={!skill}
      success="Skill replaced"
      operation={() =>
        trainingHubService.replacePositionSkills(p.id, {
          fromSkillId: from,
          toSkillId: skill,
          requirement: v.r,
          targetLevel: v.l,
        })
      }
      onSaved={onSaved}
      onClose={onClose}
    >
      <SkillChooser
        id={`${id}-skill`}
        lookups={lookups}
        exclude={exclude}
        value={skill}
        onChange={setSkill}
      />
      {/* The replace endpoint takes the requirement and level only. */}
      <RequirementFields value={v} onChange={setV} critical={false} />
    </FormDialog>
  )
}

export function CopyProfileDialog({ p, positions, onClose, onSaved }) {
  const id = useId()
  const options = useMemo(
    () =>
      positions
        .filter((x) => x.id !== p.id)
        .map((x) => ({
          code: x.id,
          name: x.name,
          description: `${x.counts.R + x.counts.O + x.counts.U} skills${x.grade ? ` · ${x.grade}` : ''}`,
        })),
    [positions, p.id],
  )
  const [from, setFrom] = useState(null)
  const [mode, setMode] = useState('merge')
  return (
    <FormDialog
      wide
      title={`Copy skills into ${p.name}`}
      confirmLabel="Copy skills"
      disabled={!from}
      danger={mode === 'replace'}
      success={(r) =>
        mode === 'replace' ? 'Profile replaced' : `${r?.added ?? 0} skills added to the profile`
      }
      operation={() => trainingHubService.copyPosition(p.id, { fromPositionId: from, mode })}
      onSaved={onSaved}
      onClose={onClose}
    >
      <HrField id={`${id}-from`} label="Copy from" required>
        <SearchableLookup
          id={`${id}-from`}
          value={from ?? ''}
          options={options}
          onChange={(option) => setFrom(option.code)}
          placeholder="Search positions…"
          noResults="No other positions"
          required
        />
      </HrField>
      <RadioCards
        name={`${id}-mode`}
        label="How to copy"
        value={mode}
        onChange={setMode}
        options={[
          {
            value: 'merge',
            title: 'Add missing skills',
            desc: 'Keeps this profile’s skills and adds the ones it does not have.',
          },
          {
            value: 'replace',
            title: 'Replace this profile',
            desc: 'This profile becomes an exact copy of the other one.',
            tone: 'fail',
          },
        ]}
      />
    </FormDialog>
  )
}

/** Create (no `p`) or edit a position's details. `onSaved` receives the saved position. */
export function PositionDialog({ p, lookups, hr, onClose, onSaved }) {
  const id = useId()
  const [v, setV] = useState({
    name: p?.name ?? '',
    grade: p?.grade ?? '',
    department: p?.department ?? '',
    jobNames: p?.jobNames?.join('\n') ?? '',
    ownerPersonId: p?.ownerPersonId ?? null,
    requestLimit: p?.requestLimit ?? '',
  })
  const set = (key) => (event) => setV((cur) => ({ ...cur, [key]: event.target.value }))
  const people = useMemo(
    () =>
      (lookups?.people ?? []).map((x) => ({
        code: x.personId,
        name: x.fullName,
        description: `#${x.personNumber}`,
        searchText: String(x.personNumber),
      })),
    [lookups],
  )
  const limit = String(v.requestLimit ?? '').trim()
  const limitError =
    limit !== '' && !(Number.isInteger(Number(limit)) && Number(limit) >= 1 && Number(limit) <= 50)
  const jobList = v.jobNames
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean)
  const jobsError =
    jobList.length > 20
      ? 'At most 20 Fusion jobs per position.'
      : jobList.some((x) => x.length > 240)
        ? 'A Fusion job name has at most 240 characters.'
        : undefined
  const nameError = v.name.trim().length === 1 ? 'Use at least 2 characters.' : undefined
  const operation = () => {
    const body = {
      ...v,
      name: v.name.trim(),
      jobNames: jobList,
      requestLimit: limit === '' ? null : Number(limit),
    }
    return p
      ? trainingHubService.updatePosition(p.id, body)
      : trainingHubService.createPosition(body)
  }
  return (
    <FormDialog
      wide
      title={p ? `Edit ${p.name}` : 'New position'}
      confirmLabel={p ? 'Save details' : 'Create position'}
      disabled={v.name.trim().length < 2 || Boolean(limitError) || Boolean(jobsError)}
      success="Position saved"
      operation={operation}
      onSaved={onSaved}
      onClose={onClose}
    >
      <div className="zrv-hr-grid zrv-hr-is-2">
        <HrField id={`${id}-name`} label="Position name" required wide error={nameError}>
          <input
            id={`${id}-name`}
            className="ux-input zrv-hr-input"
            value={v.name}
            maxLength={150}
            onChange={set('name')}
            aria-required="true"
            data-autofocus
          />
        </HrField>
        <HrField id={`${id}-grade`} label="Grade">
          <input
            id={`${id}-grade`}
            className="ux-input zrv-hr-input"
            value={v.grade}
            maxLength={20}
            onChange={set('grade')}
          />
        </HrField>
        <HrField id={`${id}-dept`} label="Department">
          <input
            id={`${id}-dept`}
            className="ux-input zrv-hr-input"
            value={v.department}
            maxLength={150}
            onChange={set('department')}
          />
        </HrField>
        {hr && (
          <HrField
            id={`${id}-owner`}
            label="Profile owner"
            hint="The manager who maintains this profile."
            wide
          >
            <SearchableLookup
              id={`${id}-owner`}
              value={v.ownerPersonId ?? ''}
              options={people}
              onChange={(option) => setV((cur) => ({ ...cur, ownerPersonId: option.code }))}
              onClear={() => setV((cur) => ({ ...cur, ownerPersonId: null }))}
              placeholder="Search by name or employee number…"
              noResults="No matching employees"
            />
          </HrField>
        )}
        {hr && (
          <HrField
            id={`${id}-jobs`}
            label="Fusion job names"
            hint="One per line, up to 20. Employees whose Fusion job matches are mapped to this position."
            error={jobsError}
            wide
          >
            <textarea
              id={`${id}-jobs`}
              className="ux-input zrv-hr-input"
              rows={3}
              value={v.jobNames}
              onChange={set('jobNames')}
            />
          </HrField>
        )}
        {hr && (
          <HrField
            id={`${id}-limit`}
            label="Yearly request limit"
            hint="Leave blank to use the rule default."
            error={limitError ? 'Enter a whole number from 1 to 50.' : undefined}
          >
            <input
              id={`${id}-limit`}
              className="ux-input zrv-hr-input"
              inputMode="numeric"
              value={v.requestLimit}
              onChange={set('requestLimit')}
            />
          </HrField>
        )}
      </div>
    </FormDialog>
  )
}

export function ReturnDialog({ p, onClose, onSaved }) {
  const [comment, setComment] = useState('')
  const id = useId()
  return (
    <FormDialog
      title={`Return ${p.name}`}
      description="The profile goes back to its owner with your comment."
      confirmLabel="Return profile"
      danger
      disabled={comment.trim().length < 5}
      success="Returned to the owner"
      operation={() =>
        trainingHubService.decidePosition(p.id, { action: 'return', comment: comment.trim() })
      }
      onSaved={onSaved}
      onClose={onClose}
    >
      <HrField id={id} label="What needs to change?" required hint="At least 5 characters.">
        <textarea
          id={id}
          className="ux-input zrv-hr-input"
          rows={4}
          maxLength={1000}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          aria-required="true"
          data-autofocus
        />
      </HrField>
    </FormDialog>
  )
}

export function DeletePositionDialog({ p, onClose, onSaved }) {
  const action = useAdminAction()
  const confirm = async () => {
    const outcome = await action.run(() => trainingHubService.deletePosition(p.id), {
      success: `${p.name} deleted`,
    })
    if (outcome.status === 'success') {
      onSaved()
      onClose()
    }
  }
  return (
    <ConfirmDialog
      title={`Delete ${p.name}?`}
      description="The profile and its approved versions are removed. This is only allowed when no active employee is mapped to the position."
      confirmLabel="Delete position"
      danger
      pending={action.pending}
      feedback={action.feedback}
      onConfirm={confirm}
      onClose={onClose}
    />
  )
}
