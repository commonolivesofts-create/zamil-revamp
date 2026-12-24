// Figures of the Quality & Technical dashboard. Every figure is the total of a filtered
// list, so it always agrees with the reports. Pure: `count(spec, filters)` is passed in.
import { RECORD_STATUSES } from '../../hr/employee-services/shared/formRecords.js'
import { TOOL_TRIAL, TRIAL_REASONS } from '../new-tool-trial/toolTrialModel.js'
import { TRIAL } from '../trial-request/trialModel.js'
import { EQUIPMENT_OPTIONS, VALIDATION } from '../validation-request/validationModel.js'
import { waitingOptions } from '../shared/qtAccess.js'
import { QT_FORMS } from '../shared/qtForms.js'

// Only the forms the user may view (`forms`) are counted; the rest stay out of the figures.
export async function loadFigures(count, forms = QT_FORMS) {
  const each = (items, load) =>
    Promise.all(items.map(async (item) => ({ ...item, count: await load(item) })))
  const facet = (spec, name, options) =>
    forms.includes(spec)
      ? each(options, (item) => count(spec, { [name]: item.value }))
      : Promise.resolve(null)
  const [counted, reasons, results, trials, equipment, waiting] = await Promise.all([
    Promise.all(
      forms.map(async (spec) => ({
        key: spec.key,
        statuses: Object.fromEntries(
          await Promise.all(
            RECORD_STATUSES.map(async (status) => [status, await count(spec, { status })]),
          ),
        ),
      })),
    ),
    facet(TOOL_TRIAL, 'trialReason', TRIAL_REASONS),
    facet(TOOL_TRIAL, 'passRedo', TOOL_TRIAL.fields.passRedo.options),
    facet(TRIAL, 'trialResult', TRIAL.fields.trialResult.options),
    facet(VALIDATION, 'equipment', EQUIPMENT_OPTIONS),
    each(
      forms.flatMap((spec) =>
        waitingOptions(spec).map((option) => ({ ...option, form: spec.key })),
      ),
      (item) =>
        count(
          forms.find((spec) => spec.key === item.form),
          { waitingOn: item.value },
        ),
    ),
  ])
  return { forms: counted, reasons, results, trials, equipment, waiting }
}

export const inProcess = (figures) =>
  figures?.forms.reduce((sum, form) => sum + form.statuses.INPROCESS, 0)
