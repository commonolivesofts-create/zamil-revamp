// Lists and rules shared by the Expense Hub setup pages. Pure, so the tests can compare them with
// the server's own lists.
import { describeFailure } from '../../../security-administration/adminFeedback.js'
import { formatHalalas, parseSar } from '../../ehRules.js'

export const BUSINESS_UNITS = Object.freeze(['AAP', 'PKG', 'APP'])
export const unitLabel = (businessUnit) => businessUnit ?? 'All business units'

export const ROLE_LABEL = Object.freeze({
  APPROVER_HR: 'HR Manager',
  APPROVER_FIN_MGR: 'Finance Manager',
  APPROVER_CEO: 'CEO',
  ACCOUNTANT: 'Accountant',
})

export const STALE = 'Someone else changed this first. The latest values are shown now.'

// Another administrator got there first: the row changed, ended or is gone.
const OUTDATED = Object.freeze(['VERSION_CONFLICT', 'NOT_FOUND', 'INVALID_STATE'])

/**
 * What a refused save means for the page. `stale`: the shown rows are out of date (reload them);
 * `fields`: messages for the named form fields; `message`: everything else, for the whole form.
 */
export function saveProblem(error, fieldNames = []) {
  if (OUTDATED.includes(error?.code))
    return {
      stale: true,
      fields: {},
      message: error.code === 'VERSION_CONFLICT' ? STALE : error.message,
    }
  const fields = {}
  const rest = []
  for (const { field, message } of error?.details ?? []) {
    if (fieldNames.includes(field)) fields[field] ??= message
    else rest.push(message)
  }
  const { message } = describeFailure(error)
  return {
    stale: false,
    fields,
    message: Object.keys(fields).length ? rest.join(' ') : [message, ...rest].join(' '),
  }
}

/** A typed amount as the API wants it: "1,500.5" to "1500.50", empty to null, bad to undefined. */
export function amountIn(input) {
  const text = String(input ?? '').trim()
  if (!text) return null
  try {
    const halalas = parseSar(text)
    return halalas < 0 ? undefined : formatHalalas(halalas)
  } catch {
    return undefined
  }
}

/** A stored amount in a form field: "500.00" to "500". */
export const amountOut = (amount) => String(amount ?? '').replace(/\.00$/, '')

/** useSetupSave() as the `action` of an EhConfirm. */
export const confirmAction = ({ pending, problem }) => ({
  pending,
  feedback: problem && { kind: 'error', message: problem.message, details: [] },
})

export const OWN_ACCESS = 'You cannot change your own access. Ask another administrator.'
