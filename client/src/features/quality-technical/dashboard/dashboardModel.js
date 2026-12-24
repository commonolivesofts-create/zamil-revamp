// Figures of the Quality & Technical dashboard. Every figure is the total of a filtered
// list, so it always agrees with the reports. Pure: `count(spec, filters)` is passed in.
import { RECORD_STATUSES } from '../../hr/employee-services/shared/formRecords.js'
import { TRIAL, TRIAL_REASONS } from '../trial-request/trialModel.js'
import { EQUIPMENT_OPTIONS, VALIDATION } from '../validation-request/validationModel.js'
import { waitingOptions } from '../shared/qtAccess.js'
import { QT_FORMS } from '../shared/qtForms.js'

export async function loadFigures(count) {
  const each = (items, load) =>
    Promise.all(items.map(async (item) => ({ ...item, count: await load(item) })))
  const [forms, reasons, results, equipment, waiting] = await Promise.all([
    Promise.all(
      QT_FORMS.map(async (spec) => ({
        key: spec.key,
        statuses: Object.fromEntries(
          await Promise.all(
            RECORD_STATUSES.map(async (status) => [status, await count(spec, { status })]),
          ),
        ),
      })),
    ),
    each(TRIAL_REASONS, (item) => count(TRIAL, { trialReason: item.value })),
    each(TRIAL.fields.passRedo.options, (item) => count(TRIAL, { passRedo: item.value })),
    each(EQUIPMENT_OPTIONS, (item) => count(VALIDATION, { equipment: item.value })),
    each(
      QT_FORMS.flatMap((spec) =>
        waitingOptions(spec).map((option) => ({ ...option, form: spec.key })),
      ),
      (item) =>
        count(
          QT_FORMS.find((spec) => spec.key === item.form),
          { waitingOn: item.value },
        ),
    ),
  ])
  return { forms, reasons, results, equipment, waiting }
}

export const inProcess = (figures) =>
  figures?.forms.reduce((sum, form) => sum + form.statuses.INPROCESS, 0)
