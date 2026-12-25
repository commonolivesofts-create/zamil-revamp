import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { AttFormDialog } from '@/features/attendance/components/AttSetupUi.jsx'
import { useAttForm } from '@/features/attendance/attSetup.js'
import { HrField } from '@/features/hr/recruitment/shared/components/RecruitmentInputs.jsx'
import { EXPENSE_TYPE_ICONS } from '../../ehRules.js'
import { setupService } from '../../services/setupService.js'
import {
  CATEGORY_LABEL,
  LIMIT_ACTION_LABEL,
  TYPE_FIELDS,
  accountChoices,
  typeBody,
  typeDraft,
  typeProblems,
} from './expenseTypeModel.js'
import { SwitchField } from './SetupBits.jsx'
import { useSetupSave } from './useSetupSave.js'

const words = (name) => name.replaceAll('-', ' ')

/** Adds an expense type, or changes `type`. `accounts`: a useResource() of the natural accounts. */
export default function ExpenseTypeDialog({ type, accounts, onChanged, onClose }) {
  const form = useAttForm(() => typeDraft(type))
  const { values, set, bind, errors } = form
  const { pending, problem, save } = useSetupSave(onChanged, form.setErrors)
  const mileage = values.category === 'MILEAGE'
  const choices = accountChoices(accounts.data ?? [], values.naturalAccount)

  const submit = async () => {
    const problems = typeProblems(values, !type)
    form.setErrors(problems)
    if (Object.keys(problems).length) return
    const body = typeBody(values, type)
    const result = await save(
      () =>
        type
          ? setupService.updateExpenseType(type.typeId, body)
          : setupService.createExpenseType(body),
      type ? 'Expense type saved.' : 'Expense type created.',
      TYPE_FIELDS,
    )
    if (result !== 'refused') onClose()
  }

  return (
    <AttFormDialog
      title={type ? `Edit ${type.name}` : 'New expense type'}
      description="Policy changes apply to new expenses. Submitted reports keep the rules they were checked against."
      submitLabel={type ? 'Save' : 'Create type'}
      pending={pending}
      formError={problem?.message}
      onSubmit={submit}
      onClose={onClose}
    >
      {!type && (
        <HrField
          id="eh-type-code"
          label="Code"
          required
          hint="Capitals, digits and _. It cannot change later."
          error={errors.typeCode}
        >
          <input
            id="eh-type-code"
            className="ux-input zrv-hr-input"
            maxLength={30}
            autoComplete="off"
            data-autofocus
            value={values.typeCode}
            onChange={(event) => set({ typeCode: event.target.value.toUpperCase() })}
          />
        </HrField>
      )}
      <HrField id="eh-type-category" label="Category" required>
        <select id="eh-type-category" className="ux-select zrv-hr-input" {...bind('category')}>
          {Object.entries(CATEGORY_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </HrField>
      <HrField id="eh-type-name" label="Name" required error={errors.name} lengthUnit="characters">
        <input
          id="eh-type-name"
          className="ux-input zrv-hr-input"
          maxLength={80}
          {...bind('name')}
        />
      </HrField>
      <HrField
        id="eh-type-name-ar"
        label="Arabic name"
        error={errors.nameAr}
        lengthUnit="characters"
      >
        <input
          id="eh-type-name-ar"
          className="ux-input zrv-hr-input"
          dir="rtl"
          lang="ar"
          maxLength={80}
          {...bind('nameAr')}
        />
      </HrField>
      <HrField
        id="eh-type-account"
        label="Natural account"
        required
        hint={
          accounts.status === 'error'
            ? 'The chart of accounts could not be loaded. Close this window and try again.'
            : undefined
        }
        error={errors.naturalAccount}
      >
        <select
          id="eh-type-account"
          className="ux-select zrv-hr-input"
          disabled={accounts.status === 'loading'}
          {...bind('naturalAccount')}
        >
          <option value="">
            {accounts.status === 'loading' ? 'Loading accounts…' : 'Choose an account'}
          </option>
          {choices.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </HrField>
      {mileage && (
        <HrField id="eh-type-rate" label="Rate per km (SAR)" required error={errors.unitRateSar}>
          <input
            id="eh-type-rate"
            className="ux-input zrv-hr-input"
            inputMode="decimal"
            {...bind('unitRateSar')}
          />
        </HrField>
      )}
      <HrField
        id="eh-type-limit"
        label="Default limit (SAR)"
        hint="Per expense line, for every grade. Leave empty for no limit."
        error={errors.defaultLimitSar}
      >
        <input
          id="eh-type-limit"
          className="ux-input zrv-hr-input"
          inputMode="decimal"
          {...bind('defaultLimitSar')}
        />
      </HrField>
      <HrField id="eh-type-action" label="Above the limit">
        <select id="eh-type-action" className="ux-select zrv-hr-input" {...bind('limitAction')}>
          {Object.entries(LIMIT_ACTION_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </HrField>
      <HrField id="eh-type-receipt" label="Receipt required">
        <select id="eh-type-receipt" className="ux-select zrv-hr-input" {...bind('receipt')}>
          <option value="always">Always</option>
          <option value="above">Above an amount</option>
          <option value="never">Never</option>
        </select>
      </HrField>
      {values.receipt === 'above' && (
        <HrField
          id="eh-type-receipt-above"
          label="Required above (SAR)"
          required
          error={errors.receiptOverSar}
        >
          <input
            id="eh-type-receipt-above"
            className="ux-input zrv-hr-input"
            inputMode="decimal"
            {...bind('receiptOverSar')}
          />
        </HrField>
      )}
      <HrField
        id="eh-type-order"
        label="Sort order"
        hint="Lower numbers come first in the list."
        error={errors.sortOrder}
      >
        <input
          id="eh-type-order"
          className="ux-input zrv-hr-input"
          inputMode="numeric"
          {...bind('sortOrder')}
        />
      </HrField>
      <fieldset className="eh-su-icons att-span-all">
        <legend>Icon</legend>
        <div>
          {EXPENSE_TYPE_ICONS.map((icon) => (
            <label key={icon} title={words(icon)}>
              <input
                type="radio"
                name="eh-type-icon"
                className="zrv-hr-sr"
                value={icon}
                checked={values.icon === icon}
                onChange={() => set({ icon })}
              />
              <OrvexaIcon name={icon} size={18} />
              <span className="zrv-hr-sr">{words(icon)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="eh-su-switches att-span-all">
        <SwitchField
          label="Justification required"
          checked={values.justificationReq}
          onChange={(justificationReq) => set({ justificationReq })}
        />
        <SwitchField
          label="Attendees required"
          checked={values.attendeesReq}
          onChange={(attendeesReq) => set({ attendeesReq })}
        />
        <SwitchField
          label="Input VAT recoverable"
          checked={values.vatEligible}
          onChange={(vatEligible) => set({ vatEligible })}
        />
        <SwitchField
          label="Placeholder value"
          hint="Until Finance confirms the type and its account."
          checked={values.isPlaceholder}
          onChange={(isPlaceholder) => set({ isPlaceholder })}
        />
        <SwitchField
          label="Active"
          hint="Inactive types cannot be chosen for new expenses."
          checked={values.active}
          onChange={(active) => set({ active })}
        />
      </div>
    </AttFormDialog>
  )
}
