// Job Skills Matrix → Position profiles: the position list and the selected profile's editor
// (inline requirement / target / critical changes, add / replace / remove / copy skills, submit,
// HR approve / return, position details and delete).
import { useCallback, useMemo, useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useAdminAction, useResource } from '@/features/security-administration/useAdminData.js'
import { useTrainingHub } from '../../TrainingHubContext.js'
import { REQUIREMENT_LABEL, fmtDateY, plural } from '../../thFormat.js'
import { trainingHubService } from '../../trainingHubService.js'
import { byId } from '../../trainingHubLookups.js'
import {
  AddSkillDialog,
  CopyProfileDialog,
  DeletePositionDialog,
  PositionDialog,
  ReplaceSkillDialog,
  ReturnDialog,
} from './JsmDialogs.jsx'
import { CatDot, ReqChip } from './skillsBits.jsx'
import {
  EmptyState,
  FilterSelect,
  LevelPips,
  Pager,
  Pill,
  PositionPill,
  RequirementPips,
  Search,
  TableCard,
  Ticket,
  Toolbar,
} from './skillsUi.jsx'
import { paginate } from './skillsUtils.js'

const LIST_SIZE = 12

export default function JsmProfiles({
  positions,
  sel,
  onSelect,
  status,
  onStatus,
  lookups,
  perms,
  onChanged,
}) {
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [create, setCreate] = useState(false)
  const needle = query.trim().toLowerCase()
  const list = positions.filter(
    (p) =>
      (!status || p.status === status) &&
      (!needle ||
        `${p.name} ${p.grade ?? ''} ${p.department ?? ''} ${p.ownerName ?? ''}`
          .toLowerCase()
          .includes(needle)),
  )
  const { visible, pagination } = paginate(list, page, LIST_SIZE)

  return (
    <div className="th-hs-split">
      <TableCard
        title="Positions"
        count={
          list.length === positions.length
            ? positions.length
            : `${list.length} of ${positions.length}`
        }
        tools={
          <>
            <Search
              full
              label="Search positions"
              placeholder="Position, grade, department or owner"
              value={query}
              onChange={(value) => {
                setQuery(value)
                setPage(1)
              }}
            />
            <FilterSelect
              label="Status"
              value={status}
              onChange={(value) => {
                onStatus(value)
                setPage(1)
              }}
            >
              <option value="">All statuses</option>
              <option value="APPROVED">Approved</option>
              <option value="PENDING">Pending HR</option>
              <option value="RETURNED">Returned</option>
              <option value="DRAFT">Draft</option>
            </FilterSelect>
            {perms.hr && (
              <button
                type="button"
                className="zrv-ir-btn zrv-ir-btn--primary"
                onClick={() => setCreate(true)}
              >
                <OrvexaIcon name="plus" size={15} /> New position
              </button>
            )}
          </>
        }
      >
        {list.length ? (
          <>
            <ul className="th-hs-list" aria-label="Positions">
              {visible.map((p) => {
                const total = p.counts.R + p.counts.O + p.counts.U
                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      className="th-hs-item th-hs-item--plain"
                      aria-pressed={sel === p.id}
                      onClick={() => onSelect(p.id)}
                    >
                      <span>
                        <b>{p.name}</b>
                        <small>
                          {[
                            p.grade || 'No grade',
                            plural(p.headcount, 'employee'),
                            p.versionNo ? `v${p.versionNo}` : 'Never approved',
                            p.draftChanged ? 'Draft changes' : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </small>
                      </span>
                      <span className="th-hs-item__end">
                        <PositionPill status={p.status} />
                        <small>{plural(total, 'skill')}</small>
                      </span>
                      <span className="th-sk-mix" aria-hidden="true">
                        {total > 0 &&
                          ['R', 'O', 'U'].map((r) => (
                            <i
                              key={r}
                              className={`th-sk-mix--${r.toLowerCase()}`}
                              style={{ width: `${(p.counts[r] / total) * 100}%` }}
                            />
                          ))}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
            <Pager pagination={pagination} onPage={setPage} label="Position pages" />
          </>
        ) : (
          <EmptyState
            icon={positions.length ? 'search-x' : 'inbox'}
            title={positions.length ? 'No positions match' : 'No positions yet'}
          >
            {positions.length
              ? 'Try another search or status.'
              : perms.hr
                ? 'Create a position, or import the Fusion jobs as draft positions.'
                : 'HR creates positions and assigns profile owners.'}
          </EmptyState>
        )}
      </TableCard>

      {sel ? (
        <Editor
          key={sel}
          id={sel}
          positions={positions}
          lookups={lookups}
          perms={perms}
          onChanged={onChanged}
          onDeleted={() => onSelect(positions.find((x) => x.id !== sel)?.id ?? null)}
        />
      ) : (
        <TableCard title="Position profile">
          <EmptyState icon="id-card" title="Select a position">
            Choose a position on the left to see and edit its skill profile.
          </EmptyState>
        </TableCard>
      )}
      {create && (
        <PositionDialog
          lookups={lookups.data}
          hr={perms.hr}
          onClose={() => setCreate(false)}
          onSaved={(saved) => {
            onChanged()
            if (saved?.id) onSelect(saved.id)
          }}
        />
      )}
    </div>
  )
}

function Editor({ id, positions, lookups, perms, onChanged, onDeleted }) {
  const { me } = useTrainingHub()
  const load = useCallback((signal) => trainingHubService.position(id, signal), [id])
  const detail = useResource(`training-hub:position:${id}`, load, { preserveDataOnError: true })
  const action = useAdminAction()
  const [modal, setModal] = useState(null)
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const skills = useMemo(() => byId(lookups.data?.skills), [lookups.data])
  const cats = useMemo(() => byId(lookups.data?.categories), [lookups.data])
  const { reload } = detail

  const refresh = useCallback(() => {
    reload()
    onChanged()
  }, [reload, onChanged])
  const mutate = async (operation, success) => {
    const outcome = await action.run(operation, { success })
    if (outcome.status === 'success' || outcome.status === 'unknown') refresh()
    return outcome
  }
  const close = () => setModal(null)

  return (
    <div className="th-hs-stack">
      <ResourceState
        resource={detail}
        label="position profile"
        loadingVariant="detail"
        notFound="This position no longer exists."
      >
        {(p) => {
          const canEdit = perms.hr || p.ownerPersonId === me.personId
          const approved = new Map(p.approvedSkills.map((s) => [s.skillId, s]))
          const needle = query.trim().toLowerCase()
          const rows = p.skills
            .filter((s) => !needle || skills.get(s.skillId)?.name.toLowerCase().includes(needle))
            .sort(
              (a, b) =>
                (cats.get(skills.get(a.skillId)?.categoryId)?.sortOrder ?? 0) -
                  (cats.get(skills.get(b.skillId)?.categoryId)?.sortOrder ?? 0) ||
                (skills.get(a.skillId)?.name ?? '').localeCompare(
                  skills.get(b.skillId)?.name ?? '',
                ),
            )
          const { visible, pagination } = paginate(rows, page)
          const removed = p.approvedSkills.filter(
            (a) => !p.skills.some((s) => s.skillId === a.skillId),
          )
          const canSubmit =
            canEdit &&
            p.status !== 'PENDING' &&
            (p.draftChanged || p.versionNo === 0 || p.status !== 'APPROVED')
          const busy = action.pending || detail.refreshing
          const update = (s) =>
            mutate(() =>
              trainingHubService.updatePositionSkill(p.id, s.skillId, {
                requirement: s.requirement,
                targetLevel: s.targetLevel,
                critical: s.critical,
              }),
            )

          return (
            <>
              <Ticket
                label="Position"
                icon="briefcase-business"
                items={[
                  { k: 'Position', v: p.name, big: true },
                  { k: 'Grade', v: p.grade },
                  { k: 'Department', v: p.department },
                  { k: 'Employees', v: String(p.headcount) },
                  { k: 'Profile owner', v: p.ownerName },
                ]}
                refLabel="Approved version"
                refValue={p.versionNo ? `v${p.versionNo} · ${fmtDateY(p.approvedAt)}` : 'None'}
              />

              <Toolbar
                label={`${p.name} tools`}
                tools={[
                  {
                    label: 'Details',
                    icon: 'pencil',
                    onClick: () => setModal('edit'),
                    hidden: !canEdit,
                  },
                  {
                    label: 'Copy from…',
                    icon: 'copy',
                    onClick: () => setModal('copy'),
                    hidden: !canEdit,
                    disabled: positions.length < 2,
                  },
                  {
                    label: 'Delete',
                    icon: 'trash-2',
                    onClick: () => setModal('delete'),
                    hidden: !perms.hr,
                    disabled: p.headcount > 0,
                    title:
                      p.headcount > 0
                        ? 'Employees are mapped to this position; move them first'
                        : 'Delete position',
                  },
                ]}
              >
                <PositionPill status={p.status} />
                {perms.approver && p.status === 'PENDING' && (
                  <>
                    <button
                      type="button"
                      className="btn-secondary zrv-hr-btn"
                      disabled={action.pending}
                      onClick={() => setModal('return')}
                    >
                      <OrvexaIcon name="undo-2" size={16} />
                      <span>Return</span>
                    </button>
                    <button
                      type="button"
                      className="btn-primary zrv-hr-btn"
                      disabled={action.pending || p.validation.length > 0}
                      onClick={() =>
                        mutate(
                          () => trainingHubService.decidePosition(p.id, { action: 'approve' }),
                          'Profile approved: the new version is in force',
                        )
                      }
                    >
                      <OrvexaIcon name="check" size={16} />
                      <span className="zrv-hr-btn__label">Approve</span>
                    </button>
                  </>
                )}
                {canSubmit && (
                  <button
                    type="button"
                    className="btn-primary zrv-hr-btn"
                    disabled={action.pending || p.validation.length > 0}
                    title={p.validation.length ? 'Fix the problems listed first' : undefined}
                    onClick={() =>
                      mutate(
                        () => trainingHubService.submitPosition(p.id),
                        (r) =>
                          r?.status === 'APPROVED'
                            ? `Approved as version ${r.versionNo}`
                            : 'Submitted for HR approval',
                      )
                    }
                  >
                    <OrvexaIcon name={perms.approver ? 'badge-check' : 'send'} size={16} />
                    <span className="zrv-hr-btn__label">
                      {perms.approver ? 'Approve version' : 'Submit for HR approval'}
                    </span>
                  </button>
                )}
              </Toolbar>

              <Notes p={p} canEdit={canEdit} />

              <TableCard
                title="Skills in this profile"
                count={p.skills.length}
                refreshing={detail.refreshing}
                description={
                  canEdit
                    ? 'Only the skills listed here apply to the position. Changes save as you make them and go into force when the version is approved.'
                    : 'Only the skills listed here apply to the position.'
                }
                tools={
                  <>
                    <span className="th-hs-mix-legend" aria-label="Profile mix">
                      {['R', 'O', 'U'].map((r) => (
                        <span key={r}>
                          <ReqChip requirement={r} /> <b>{p.counts[r]}</b>
                        </span>
                      ))}
                      <span>
                        <OrvexaIcon name="star" size={13} /> <b>{p.counts.critical}</b> critical
                      </span>
                    </span>
                    <Search
                      label="Filter profile skills"
                      placeholder="Filter skills"
                      value={query}
                      onChange={(value) => {
                        setQuery(value)
                        setPage(1)
                      }}
                    />
                    {canEdit && (
                      <button
                        type="button"
                        className="zrv-ir-btn zrv-ir-btn--primary"
                        onClick={() => setModal('add')}
                      >
                        <OrvexaIcon name="plus" size={15} /> Add skill
                      </button>
                    )}
                  </>
                }
              >
                {!p.skills.length ? (
                  <EmptyState
                    icon="clipboard-list"
                    title="No skills in this profile yet"
                    action={
                      canEdit && (
                        <button
                          type="button"
                          className="zrv-ir-btn"
                          onClick={() => setModal('copy')}
                          disabled={positions.length < 2}
                        >
                          <OrvexaIcon name="copy" size={15} /> Copy a profile
                        </button>
                      )
                    }
                  >
                    {canEdit
                      ? 'Add skills from the library, or copy a similar position’s profile.'
                      : 'The profile owner has not added skills yet.'}
                  </EmptyState>
                ) : !rows.length ? (
                  <EmptyState icon="search-x" title="No skills match this filter" />
                ) : (
                  <>
                    <div
                      className="zrv-ir-tablewrap"
                      tabIndex={0}
                      role="region"
                      aria-label="Profile skills"
                      aria-busy={busy || undefined}
                    >
                      <table className="zrv-report-table th-hs-table">
                        <caption className="zrv-hr-sr">Skills in the {p.name} profile</caption>
                        <thead>
                          <tr>
                            <th scope="col">Skill</th>
                            <th scope="col">Requirement</th>
                            <th scope="col">Target level</th>
                            <th scope="col">Critical</th>
                            <th scope="col">Approved</th>
                            {canEdit && (
                              <th scope="col" className="th-hs-actions">
                                <span className="zrv-hr-sr">Actions</span>
                              </th>
                            )}
                          </tr>
                        </thead>
                        <tbody>
                          {visible.map((s) => {
                            const sk = skills.get(s.skillId)
                            const c = cats.get(sk?.categoryId)
                            const a = approved.get(s.skillId)
                            const changed =
                              p.versionNo > 0 &&
                              (!a ||
                                a.requirement !== s.requirement ||
                                a.targetLevel !== s.targetLevel ||
                                a.critical !== s.critical)
                            const name = sk?.name ?? `Skill ${s.skillId}`
                            return (
                              <tr
                                key={s.skillId}
                                className={changed ? 'th-hs-row--changed' : undefined}
                              >
                                <td>
                                  <span className="th-hs-skill">
                                    <CatDot colorIndex={c?.colorIndex} />
                                    <span>
                                      <b>{name}</b>
                                      <small>
                                        {c?.name ?? 'Uncategorised'}
                                        {sk && !sk.active && (
                                          <span className="th-hs-critical"> · Retired</span>
                                        )}
                                        {changed && ' · Changed in draft'}
                                      </small>
                                    </span>
                                  </span>
                                </td>
                                <td>
                                  {canEdit ? (
                                    <RequirementPips
                                      name={`th-req-${p.id}-${s.skillId}`}
                                      label={`Requirement for ${name}`}
                                      value={s.requirement}
                                      disabled={busy}
                                      onChange={(requirement) =>
                                        update({
                                          ...s,
                                          requirement,
                                          critical: requirement === 'R' && s.critical,
                                        })
                                      }
                                    />
                                  ) : (
                                    <span className="th-hs-inline">
                                      <ReqChip requirement={s.requirement} />
                                      {REQUIREMENT_LABEL[s.requirement]}
                                    </span>
                                  )}
                                </td>
                                <td>
                                  {canEdit ? (
                                    <LevelPips
                                      name={`th-target-${p.id}-${s.skillId}`}
                                      label={`Target level for ${name}`}
                                      levels={[1, 2, 3, 4]}
                                      value={s.targetLevel}
                                      disabled={busy}
                                      onChange={(targetLevel) => update({ ...s, targetLevel })}
                                    />
                                  ) : (
                                    `L${s.targetLevel}`
                                  )}
                                </td>
                                <td>
                                  {canEdit ? (
                                    <button
                                      type="button"
                                      className="th-hs-star"
                                      aria-pressed={s.critical}
                                      aria-label={`Critical: ${name}`}
                                      title={
                                        s.requirement === 'R'
                                          ? 'Critical skill'
                                          : 'Only required skills can be critical'
                                      }
                                      disabled={s.requirement !== 'R' || busy}
                                      onClick={() => update({ ...s, critical: !s.critical })}
                                    >
                                      <OrvexaIcon name="star" size={15} />
                                    </button>
                                  ) : s.critical ? (
                                    <Pill tone="bad">Critical</Pill>
                                  ) : (
                                    <span className="th-hs-muted">—</span>
                                  )}
                                </td>
                                <td>
                                  {p.versionNo === 0 ? (
                                    <span className="th-hs-muted">—</span>
                                  ) : a ? (
                                    <ReqChip
                                      requirement={a.requirement}
                                      level={a.targetLevel}
                                      critical={a.critical}
                                    />
                                  ) : (
                                    <Pill tone="warn">New</Pill>
                                  )}
                                </td>
                                {canEdit && (
                                  <td className="th-hs-actions">
                                    <button
                                      type="button"
                                      className="zrv-ir-btn th-hs-btn-sm"
                                      disabled={busy}
                                      onClick={() => setModal({ replace: s.skillId })}
                                    >
                                      <OrvexaIcon name="replace" size={14} /> Replace
                                    </button>
                                    <button
                                      type="button"
                                      className="zrv-ir-btn zrv-ir-btn--danger th-hs-icon-btn"
                                      disabled={busy}
                                      aria-label={`Remove ${name}`}
                                      title={`Remove ${name}`}
                                      onClick={() =>
                                        mutate(
                                          () =>
                                            trainingHubService.removePositionSkill(p.id, s.skillId),
                                          `${name} removed from the profile`,
                                        )
                                      }
                                    >
                                      <OrvexaIcon name="trash-2" size={14} />
                                    </button>
                                  </td>
                                )}
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                    <Pager pagination={pagination} onPage={setPage} label="Position skill pages" />
                  </>
                )}
                {removed.length > 0 && (
                  <p className="th-hs-card__desc">
                    Removed in this draft (still in v{p.versionNo}):{' '}
                    {removed
                      .map((r) => skills.get(r.skillId)?.name ?? `Skill ${r.skillId}`)
                      .join(', ')}
                  </p>
                )}
              </TableCard>

              {modal === 'add' && (
                <AddSkillDialog p={p} lookups={lookups.data} onClose={close} onSaved={refresh} />
              )}
              {modal && typeof modal === 'object' && (
                <ReplaceSkillDialog
                  p={p}
                  from={modal.replace}
                  lookups={lookups.data}
                  onClose={close}
                  onSaved={refresh}
                />
              )}
              {modal === 'copy' && (
                <CopyProfileDialog p={p} positions={positions} onClose={close} onSaved={refresh} />
              )}
              {modal === 'edit' && (
                <PositionDialog
                  p={p}
                  lookups={lookups.data}
                  hr={perms.hr}
                  onClose={close}
                  onSaved={refresh}
                />
              )}
              {modal === 'return' && <ReturnDialog p={p} onClose={close} onSaved={refresh} />}
              {modal === 'delete' && (
                <DeletePositionDialog
                  p={p}
                  onClose={close}
                  onSaved={() => {
                    onChanged()
                    onDeleted()
                  }}
                />
              )}
            </>
          )
        }}
      </ResourceState>
    </div>
  )
}

/** The profile's state in words: returned, pending, draft not in force, never approved, problems. */
function Notes({ p, canEdit }) {
  const notes = []
  if (p.status === 'RETURNED' && p.returnComment)
    notes.push(
      <p key="returned" className="zrv-hr-note th-hs-note--bad" role="note">
        <b>Returned by HR:</b> {p.returnComment}
      </p>,
    )
  if (p.status === 'PENDING')
    notes.push(
      <p key="pending" className="zrv-hr-note" role="note">
        Waiting for HR approval{p.submittedAt ? ` since ${fmtDateY(p.submittedAt)}` : ''}. Any edit
        takes it back to draft.
      </p>,
    )
  if (p.versionNo > 0 && p.draftChanged && p.status !== 'PENDING')
    notes.push(
      <p key="draft" className="zrv-hr-note th-hs-note--warn" role="note">
        Draft changes are not in force yet: employees are still measured against v{p.versionNo}.
      </p>,
    )
  if (p.versionNo === 0)
    notes.push(
      <p key="never" className="zrv-hr-note th-hs-note--warn" role="note">
        Never approved: employees in this position cannot request training until the profile is
        approved.
      </p>,
    )
  if (canEdit && p.validation.length > 0)
    notes.push(
      <div key="problems" className="zrv-hr-note th-hs-note--bad th-hs-note" role="alert">
        <b>Fix before submitting</b>
        <ul>
          {p.validation.map((v) => (
            <li key={v}>{v}</li>
          ))}
        </ul>
      </div>,
    )
  return notes.length ? <div className="th-hs-notes">{notes}</div> : null
}
