import { useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { AttFormDialog } from '@/features/attendance/components/AttSetupUi.jsx'
import { useAttForm } from '@/features/attendance/attSetup.js'
import { HrField } from '@/features/hr/recruitment/shared/components/RecruitmentInputs.jsx'
import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { ThCard } from '@/features/training-hub/pages/delivery/deliveryKit.jsx'
import { EhConfirm } from '../../components/EhDialogs.jsx'
import EhEmployeePicker from '../../components/EhEmployeePicker.jsx'
import { useExpenseHub } from '../../ExpenseHubContext.js'
import { fmtDate } from '../../ehFormat.js'
import { setupService } from '../../services/setupService.js'
import Person from './Person.jsx'
import { EVERY_UNIT, scopeBody, scopeProblems } from './roleModel.js'
import { BUSINESS_UNITS, OWN_ACCESS, confirmAction, unitLabel } from './setupModel.js'
import { useSetupSave } from './useSetupSave.js'

/** Which business units each person's Expense Hub functions cover. */
export default function ScopeSection({ canManage }) {
  const { me } = useExpenseHub()
  const scopes = useResource('expense-hub:scopes', setupService.scopes, {
    preserveDataOnError: true,
  })
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState(null)
  const remover = useSetupSave(scopes.reload)
  const rows = scopes.data ?? []

  const remove = async () => {
    const result = await remover.save(
      () => setupService.removeScope(removing.scopeId),
      'Scope removed.',
    )
    if (result !== 'refused') setRemoving(null)
  }

  return (
    <ThCard
      title="Business-unit scope"
      count={scopes.data ? rows.length : undefined}
      icon="building-2"
      hint="Which business units each person's Expense Hub functions cover: Finance claims, payables and the readiness report."
      actions={
        canManage && (
          <button type="button" className="zrv-ir-btn" onClick={() => setAdding(true)}>
            <OrvexaIcon name="plus" size={16} />
            Add scope
          </button>
        )
      }
    >
      <ResourceState
        resource={scopes}
        label="the business-unit scopes"
        loadingVariant="list"
        empty={<p className="eh-quiet">Nobody has a business-unit scope yet.</p>}
      >
        {(items) => (
          <ul className="eh-su-people eh-su-people--wide">
            {items.map((scope) => (
              <li key={scope.scopeId}>
                <Person
                  name={scope.fullName}
                  detail={`${scope.personNumber} · since ${fmtDate(scope.createdAt)}`}
                />
                <span className="eh-su-unit">{unitLabel(scope.businessUnit)}</span>
                {canManage &&
                  (scope.personId === me.user.personId ? (
                    <small className="eh-su-own" title={OWN_ACCESS}>
                      Your own
                    </small>
                  ) : (
                    <button
                      type="button"
                      className="eh-linkbtn eh-linkbtn--bad"
                      aria-label={`Remove ${unitLabel(scope.businessUnit)} from ${scope.fullName}`}
                      onClick={() => {
                        remover.clear()
                        setRemoving(scope)
                      }}
                    >
                      Remove
                    </button>
                  ))}
              </li>
            ))}
          </ul>
        )}
      </ResourceState>
      {adding && <ScopeDialog onChanged={scopes.reload} onClose={() => setAdding(false)} />}
      {removing && (
        <EhConfirm
          title="Remove this scope?"
          description={`${unitLabel(removing.businessUnit)} is removed from ${removing.fullName}'s scope. It stops applying at once.`}
          confirmLabel="Remove scope"
          danger
          action={confirmAction(remover)}
          onConfirm={remove}
          onClose={() => setRemoving(null)}
        />
      )}
    </ThCard>
  )
}

const FIELDS = ['personId', 'businessUnit']

function ScopeDialog({ onChanged, onClose }) {
  const { me } = useExpenseHub()
  const form = useAttForm({ person: null, businessUnit: '' })
  const { values, set, bind, errors } = form
  const { pending, problem, save } = useSetupSave(onChanged, form.setErrors)

  const submit = async () => {
    const problems = scopeProblems(values)
    if (values.person?.personId === me.user.personId) problems.personId = OWN_ACCESS
    form.setErrors(problems)
    if (Object.keys(problems).length) return
    const body = scopeBody(values)
    const result = await save(() => setupService.addScope(body), 'Scope added.', FIELDS)
    if (result !== 'refused') onClose()
  }

  return (
    <AttFormDialog
      title="Add a business-unit scope"
      description="It applies at once. You cannot change your own scope."
      submitLabel="Add scope"
      pending={pending}
      formError={problem?.message}
      onSubmit={submit}
      onClose={onClose}
      columns={1}
    >
      <EhEmployeePicker
        id="eh-scope-person"
        label="Employee"
        required
        value={values.person}
        // personId only names the field in the errors; setting it clears its message.
        onPick={(person) => set({ person, personId: person?.personId })}
        error={errors.personId}
      />
      <HrField id="eh-scope-unit" label="Business unit" required error={errors.businessUnit}>
        <select id="eh-scope-unit" className="ux-select zrv-hr-input" {...bind('businessUnit')}>
          <option value="">Choose a business unit</option>
          {BUSINESS_UNITS.map((unit) => (
            <option key={unit} value={unit}>
              {unit}
            </option>
          ))}
          <option value={EVERY_UNIT}>{unitLabel(null)}</option>
        </select>
      </HrField>
    </AttFormDialog>
  )
}
