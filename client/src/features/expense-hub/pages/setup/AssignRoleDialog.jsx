import { AttFormDialog } from '@/features/attendance/components/AttSetupUi.jsx'
import { useAttForm } from '@/features/attendance/attSetup.js'
import { HrField } from '@/features/hr/recruitment/shared/components/RecruitmentInputs.jsx'
import EhEmployeePicker from '../../components/EhEmployeePicker.jsx'
import { useExpenseHub } from '../../ExpenseHubContext.js'
import { riyadhDate } from '../../ehFormat.js'
import { setupService } from '../../services/setupService.js'
import { ROLE_FIELDS, assignBody, assignProblems } from './roleModel.js'
import { SwitchField } from './SetupBits.jsx'
import { BUSINESS_UNITS, OWN_ACCESS, ROLE_LABEL, unitLabel } from './setupModel.js'
import { useSetupSave } from './useSetupSave.js'

/** Gives someone an approval role from a date on, for one business unit or all of them. */
export default function AssignRoleDialog({ roleCode, onChanged, onClose }) {
  const { me } = useExpenseHub()
  const form = useAttForm(() => ({
    person: null,
    roleCode,
    businessUnit: '',
    isBackup: false,
    startDate: riyadhDate(),
    endDate: '',
  }))
  const { values, set, bind, errors } = form
  const { pending, problem, save } = useSetupSave(onChanged, form.setErrors)

  const submit = async () => {
    const problems = assignProblems(values)
    if (values.person?.personId === me.user.personId) problems.personId = OWN_ACCESS
    form.setErrors(problems)
    if (Object.keys(problems).length) return
    const body = assignBody(values)
    const result = await save(() => setupService.assignRole(body), 'Role assigned.', ROLE_FIELDS)
    if (result !== 'refused') onClose()
  }

  return (
    <AttFormDialog
      title="Assign an approval role"
      description="The role applies from the start date. You cannot change your own roles."
      submitLabel="Assign role"
      pending={pending}
      formError={problem?.message}
      onSubmit={submit}
      onClose={onClose}
    >
      <div className="att-span-all">
        <EhEmployeePicker
          id="eh-role-person"
          label="Employee"
          required
          value={values.person}
          // personId only names the field in the errors; setting it clears its message.
          onPick={(person) => set({ person, personId: person?.personId })}
          error={errors.personId}
        />
      </div>
      <HrField id="eh-role-code" label="Role" required error={errors.roleCode}>
        <select id="eh-role-code" className="ux-select zrv-hr-input" {...bind('roleCode')}>
          {Object.entries(ROLE_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </HrField>
      <HrField id="eh-role-unit" label="Business unit" error={errors.businessUnit}>
        <select id="eh-role-unit" className="ux-select zrv-hr-input" {...bind('businessUnit')}>
          <option value="">{unitLabel(null)}</option>
          {BUSINESS_UNITS.map((unit) => (
            <option key={unit} value={unit}>
              {unit}
            </option>
          ))}
        </select>
      </HrField>
      <HrField id="eh-role-start" label="Start date" required error={errors.startDate}>
        <input
          id="eh-role-start"
          type="date"
          className="ux-input zrv-hr-input"
          {...bind('startDate')}
        />
      </HrField>
      <HrField
        id="eh-role-end"
        label="End date"
        hint="Leave empty for no end."
        error={errors.endDate}
      >
        <input
          id="eh-role-end"
          type="date"
          className="ux-input zrv-hr-input"
          min={values.startDate || undefined}
          {...bind('endDate')}
        />
      </HrField>
      <div className="eh-su-switches att-span-all">
        <SwitchField
          label="Backup holder"
          hint="Approves only while no active main holder covers the claim."
          checked={values.isBackup}
          onChange={(isBackup) => set({ isBackup })}
        />
      </div>
    </AttFormDialog>
  )
}
