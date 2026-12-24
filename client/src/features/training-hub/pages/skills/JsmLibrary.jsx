// Job Skills Matrix → Skills library: the skills and their categories. This is the only place the
// library is edited (SETUP:MANAGE); SETUP:VIEW sees it read-only.
import { useId, useMemo, useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import {
  ConfirmDialog,
  Dialog,
  DialogActions,
  Feedback,
  ResourceState,
} from '@/features/security-administration/components/AdminUi.jsx'
import { useAdminAction } from '@/features/security-administration/useAdminData.js'
import {
  ChoiceCards,
  HrField,
} from '@/features/hr/recruitment/shared/components/RecruitmentInputs.jsx'
import { LEVEL_LABEL, plural } from '../../thFormat.js'
import { trainingHubService } from '../../trainingHubService.js'
import { byId } from '../../trainingHubLookups.js'
import { CatDot } from './skillsBits.jsx'
import { EmptyState, FilterSelect, Pager, Pill, Search, TableCard } from './skillsUi.jsx'
import { paginate } from './skillsUtils.js'

/** Codes are upper-case letters, digits and underscores (the server's rule). */
const cleanCode = (value) => value.toUpperCase().replace(/[^A-Z0-9_]/g, '')
const toCode = (name) =>
  name
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 30)

export default function JsmLibrary({ lookups, canManage, onChanged }) {
  const [edit, setEdit] = useState(null)
  const [cat, setCat] = useState(null)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const L = lookups.data
  const cats = useMemo(() => byId(L?.categories), [L])
  const perCategory = useMemo(() => {
    const count = new Map()
    for (const s of L?.skills ?? []) count.set(s.categoryId, (count.get(s.categoryId) ?? 0) + 1)
    return count
  }, [L])
  const list = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return (L?.skills ?? []).filter(
      (s) =>
        (!category || String(s.categoryId) === category) &&
        (!status || (status === 'active' ? s.active : !s.active)) &&
        (!needle || `${s.name} ${s.code} ${s.description ?? ''}`.toLowerCase().includes(needle)),
    )
  }, [L, query, category, status])
  const filter = (setter) => (value) => {
    setter(value)
    setPage(1)
  }
  const { visible, pagination } = paginate(list, page)

  return (
    <div className="th-hs-split th-hs-split--end">
      <TableCard
        title="Skills"
        count={L ? `${list.length} of ${L.skills.length}` : undefined}
        refreshing={lookups.refreshing && Boolean(L)}
        description={
          canManage
            ? 'Retire a skill instead of deleting it once a profile uses it.'
            : 'Read only: changing the library needs Training Hub setup management.'
        }
        tools={
          <>
            <Search
              label="Search skills"
              placeholder="Name, code or description"
              value={query}
              onChange={filter(setQuery)}
            />
            <FilterSelect label="Category" value={category} onChange={filter(setCategory)}>
              <option value="">All categories</option>
              {(L?.categories ?? []).map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.name}
                </option>
              ))}
            </FilterSelect>
            <FilterSelect label="Status" value={status} onChange={filter(setStatus)}>
              <option value="">Active and retired</option>
              <option value="active">Active</option>
              <option value="retired">Retired</option>
            </FilterSelect>
            {canManage && (
              <button
                type="button"
                className="zrv-ir-btn zrv-ir-btn--primary"
                onClick={() => setEdit({})}
                disabled={!L?.categories.length}
                title={L?.categories.length ? undefined : 'Add a category first'}
              >
                <OrvexaIcon name="plus" size={15} /> New skill
              </button>
            )}
          </>
        }
      >
        <ResourceState
          resource={lookups}
          label="skills library"
          loadingVariant="table"
          skeletonColumns={5}
          skeletonPageChrome={false}
          skeletonTableChrome={false}
          isEmpty={() => false}
        >
          {(data) =>
            visible.length ? (
              <>
                <div className="zrv-ir-tablewrap" tabIndex={0} role="region" aria-label="Skills">
                  <table className="zrv-report-table th-hs-table">
                    <caption className="zrv-hr-sr">Skills library</caption>
                    <thead>
                      <tr>
                        <th scope="col">Skill</th>
                        <th scope="col">Category</th>
                        <th scope="col">Code</th>
                        <th scope="col" className="th-hs-num">
                          Profiles
                        </th>
                        <th scope="col">Status</th>
                        {canManage && (
                          <th scope="col" className="th-hs-actions">
                            <span className="zrv-hr-sr">Actions</span>
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {visible.map((s) => (
                        <tr key={s.id}>
                          <td>
                            <b>{s.name}</b>
                            {s.description && <small>{s.description}</small>}
                          </td>
                          <td>
                            <span className="th-hs-inline">
                              <CatDot colorIndex={cats.get(s.categoryId)?.colorIndex} />
                              {cats.get(s.categoryId)?.name ?? '—'}
                            </span>
                          </td>
                          <td>
                            <code>{s.code}</code>
                          </td>
                          <td className="th-hs-num">{s.usedBy ?? 0}</td>
                          <td>
                            <Pill tone={s.active ? 'ok' : 'neutral'}>
                              {s.active ? 'Active' : 'Retired'}
                            </Pill>
                          </td>
                          {canManage && (
                            <td className="th-hs-actions">
                              <button
                                type="button"
                                className="zrv-ir-btn th-hs-btn-sm"
                                aria-label={`Edit ${s.name}`}
                                onClick={() => setEdit({ id: s.id })}
                              >
                                <OrvexaIcon name="pencil" size={14} /> Edit
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pager pagination={pagination} onPage={setPage} label="Skills library pages" />
              </>
            ) : (
              <EmptyState
                icon="library"
                title={
                  data.skills.length ? 'No skills match these filters' : 'The library is empty'
                }
              >
                {data.skills.length
                  ? 'Try another search, category or status.'
                  : canManage
                    ? 'Add a category, then the skills position profiles can use.'
                    : 'HR has not added skills yet.'}
              </EmptyState>
            )
          }
        </ResourceState>
      </TableCard>

      <TableCard
        title="Categories"
        count={L?.categories.length}
        tools={
          canManage && (
            <button type="button" className="zrv-ir-btn th-hs-btn-sm" onClick={() => setCat({})}>
              <OrvexaIcon name="plus" size={14} /> Add
            </button>
          )
        }
      >
        {L?.categories.length ? (
          <ul className="th-hs-list" aria-label="Categories">
            {L.categories.map((c) => {
              const count = perCategory.get(c.id) ?? 0
              const content = (
                <>
                  <span className="th-hs-inline">
                    <CatDot colorIndex={c.colorIndex} />
                    <span>
                      <b>{c.name}</b>
                      <small>{c.code}</small>
                    </span>
                  </span>
                  <span className="th-hs-item__end">
                    <small>{plural(count, 'skill')}</small>
                  </span>
                </>
              )
              return (
                <li key={c.id}>
                  {canManage ? (
                    <button
                      type="button"
                      className="th-hs-item th-hs-item--plain"
                      aria-label={`Edit category ${c.name}`}
                      onClick={() => setCat({ id: c.id })}
                    >
                      {content}
                    </button>
                  ) : (
                    <div className="th-hs-item th-hs-item--plain">{content}</div>
                  )}
                </li>
              )
            })}
          </ul>
        ) : (
          L && <EmptyState icon="folder" title="No categories yet" />
        )}
      </TableCard>

      {edit && L && (
        <SkillDialog id={edit.id} L={L} onClose={() => setEdit(null)} onSaved={onChanged} />
      )}
      {cat && L && (
        <CategoryDialog
          id={cat.id}
          L={L}
          skillCount={cat.id ? (perCategory.get(cat.id) ?? 0) : 0}
          onClose={() => setCat(null)}
          onSaved={onChanged}
        />
      )}
    </div>
  )
}

/** Save / delete dialog shell shared by the skill and category editors. */
function LibraryDialog({
  title,
  description,
  remove,
  saveDisabled,
  save,
  onClose,
  onSaved,
  wide,
  children,
}) {
  const action = useAdminAction()
  const [confirming, setConfirming] = useState(false)
  const finish = (outcome) => {
    if (outcome.status === 'success' || outcome.status === 'unknown') onSaved()
    if (outcome.status === 'success') onClose()
  }
  const submit = async (event) => {
    event.preventDefault()
    if (saveDisabled) return
    finish(await action.run(save.operation, { success: save.success }))
  }
  if (confirming)
    return (
      <ConfirmDialog
        title={remove.title}
        description={remove.description}
        confirmLabel="Delete"
        danger
        pending={action.pending}
        feedback={action.feedback}
        onConfirm={async () =>
          finish(await action.run(remove.operation, { success: remove.success }))
        }
        onClose={() => setConfirming(false)}
      />
    )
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
        <div className="th-hs-inline">
          {remove && (
            <button
              type="button"
              className="zrv-ir-btn zrv-ir-btn--danger"
              disabled={action.pending}
              onClick={() => setConfirming(true)}
            >
              <OrvexaIcon name="trash-2" size={15} /> Delete
            </button>
          )}
        </div>
        <DialogActions
          submit
          onCancel={onClose}
          pending={action.pending}
          confirmLabel="Save"
          confirmDisabled={saveDisabled}
        />
      </form>
    </Dialog>
  )
}

function SkillDialog({ id, L, onClose, onSaved }) {
  const s = useMemo(() => L.skills.find((x) => x.id === id), [L, id])
  const fid = useId()
  const [v, setV] = useState({
    code: s?.code ?? '',
    name: s?.name ?? '',
    categoryId: s?.categoryId ?? L.categories[0]?.id ?? 0,
    description: s?.description ?? '',
    level1: s?.level1 ?? '',
    level2: s?.level2 ?? '',
    level3: s?.level3 ?? '',
    level4: s?.level4 ?? '',
    active: s?.active ?? true,
  })
  const set = (key, value) => setV((cur) => ({ ...cur, [key]: value }))
  const body = () => ({ ...v, name: v.name.trim(), code: v.code.trim() })
  return (
    <LibraryDialog
      wide
      title={id ? `Edit ${s?.name ?? 'skill'}` : 'New skill'}
      description={
        id && s?.usedBy
          ? `Used by ${plural(s.usedBy, 'profile')}: retire it instead of deleting it.`
          : undefined
      }
      saveDisabled={v.name.trim().length < 2 || v.code.length < 2 || !v.categoryId}
      save={{
        operation: () =>
          id ? trainingHubService.updateSkill(id, body()) : trainingHubService.createSkill(body()),
        success: 'Skill saved',
      }}
      remove={
        id && s?.usedBy === 0
          ? {
              title: `Delete ${s.name}?`,
              description: 'The skill is removed from the library. No profile uses it.',
              operation: () => trainingHubService.deleteSkill(id),
              success: 'Skill deleted',
            }
          : null
      }
      onClose={onClose}
      onSaved={onSaved}
    >
      <div className="zrv-hr-grid zrv-hr-is-2">
        <HrField id={`${fid}-name`} label="Name" required>
          <input
            id={`${fid}-name`}
            className="ux-input zrv-hr-input"
            value={v.name}
            maxLength={150}
            aria-required="true"
            data-autofocus
            onChange={(e) =>
              setV((cur) => ({
                ...cur,
                name: e.target.value,
                code: id ? cur.code : toCode(e.target.value),
              }))
            }
          />
        </HrField>
        <HrField id={`${fid}-code`} label="Code" required hint="Letters, digits and underscores.">
          <input
            id={`${fid}-code`}
            className="ux-input zrv-hr-input"
            value={v.code}
            maxLength={30}
            aria-required="true"
            onChange={(e) => set('code', cleanCode(e.target.value))}
          />
        </HrField>
        <HrField id={`${fid}-cat`} label="Category" required>
          <select
            id={`${fid}-cat`}
            className="ux-select zrv-hr-input"
            value={v.categoryId}
            onChange={(e) => set('categoryId', Number(e.target.value))}
          >
            {L.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </HrField>
        <div className="zrv-hr-field">
          <ChoiceCards
            compact
            label="Status"
            value={v.active ? 'active' : ''}
            onChange={(next) => set('active', next === 'active')}
            options={[
              {
                value: 'active',
                icon: 'circle-check',
                title: v.active ? 'Active' : 'Retired',
                desc: v.active
                  ? 'Offered when building profiles.'
                  : 'Not offered for new profile skills.',
              },
            ]}
          />
        </div>
        <HrField id={`${fid}-desc`} label="Description" wide>
          <input
            id={`${fid}-desc`}
            className="ux-input zrv-hr-input"
            value={v.description}
            maxLength={500}
            onChange={(e) => set('description', e.target.value)}
          />
        </HrField>
        {[1, 2, 3, 4].map((l) => (
          <HrField
            key={l}
            id={`${fid}-l${l}`}
            label={`L${l} ${LEVEL_LABEL[l]}: what it looks like`}
          >
            <input
              id={`${fid}-l${l}`}
              className="ux-input zrv-hr-input"
              value={v[`level${l}`]}
              maxLength={300}
              onChange={(e) => set(`level${l}`, e.target.value)}
            />
          </HrField>
        ))}
      </div>
    </LibraryDialog>
  )
}

function CategoryDialog({ id, L, skillCount, onClose, onSaved }) {
  const c = L.categories.find((x) => x.id === id)
  const fid = useId()
  const [v, setV] = useState({
    code: c?.code ?? '',
    name: c?.name ?? '',
    colorIndex: c?.colorIndex ?? 1,
    sortOrder: c?.sortOrder ?? (L.categories.length + 1) * 10,
  })
  const set = (key, value) => setV((cur) => ({ ...cur, [key]: value }))
  const sort = Number(v.sortOrder)
  const sortError = !(Number.isInteger(sort) && sort >= 0 && sort <= 999)
  const body = () => ({ ...v, name: v.name.trim(), code: v.code.trim(), sortOrder: sort })
  return (
    <LibraryDialog
      title={id ? `Edit ${c?.name ?? 'category'}` : 'New category'}
      description={
        id && skillCount
          ? `Has ${plural(skillCount, 'skill')}: move them before deleting it.`
          : undefined
      }
      saveDisabled={v.name.trim().length < 2 || v.code.length < 2 || sortError}
      save={{
        operation: () =>
          id
            ? trainingHubService.updateCategory(id, body())
            : trainingHubService.createCategory(body()),
        success: 'Category saved',
      }}
      remove={
        id && !skillCount
          ? {
              title: `Delete ${c?.name}?`,
              description: 'The category is removed. It has no skills.',
              operation: () => trainingHubService.deleteCategory(id),
              success: 'Category deleted',
            }
          : null
      }
      onClose={onClose}
      onSaved={onSaved}
    >
      <div className="zrv-hr-grid zrv-hr-is-2">
        <HrField id={`${fid}-name`} label="Name" required>
          <input
            id={`${fid}-name`}
            className="ux-input zrv-hr-input"
            value={v.name}
            maxLength={100}
            aria-required="true"
            data-autofocus
            onChange={(e) =>
              setV((cur) => ({
                ...cur,
                name: e.target.value,
                code: id ? cur.code : toCode(e.target.value).slice(0, 20),
              }))
            }
          />
        </HrField>
        <HrField id={`${fid}-code`} label="Code" required>
          <input
            id={`${fid}-code`}
            className="ux-input zrv-hr-input"
            value={v.code}
            maxLength={20}
            aria-required="true"
            onChange={(e) => set('code', cleanCode(e.target.value))}
          />
        </HrField>
        <div className="zrv-hr-field">
          <span className="zrv-hr-label" id={`${fid}-colour`}>
            Colour
          </span>
          <div className="th-hs-swatches" role="group" aria-labelledby={`${fid}-colour`}>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
              <button
                key={n}
                type="button"
                className={`th-sk-swatch th-sk-cat--${n}`}
                aria-pressed={v.colorIndex === n}
                aria-label={`Colour ${n}`}
                onClick={() => set('colorIndex', n)}
              />
            ))}
          </div>
        </div>
        <HrField
          id={`${fid}-sort`}
          label="Sort order"
          hint="0–999; lower comes first."
          error={sortError ? 'Enter a whole number from 0 to 999.' : undefined}
        >
          <input
            id={`${fid}-sort`}
            className="ux-input zrv-hr-input"
            inputMode="numeric"
            value={v.sortOrder}
            onChange={(e) => set('sortOrder', e.target.value)}
          />
        </HrField>
      </div>
    </LibraryDialog>
  )
}
