import { EmployeePicker } from '@/features/hr/recruitment/shared/components/EmployeePicker.jsx'
import { referenceService } from '../services/referenceService.js'

const search = (q, { signal } = {}) =>
  referenceService.employees(q, signal).then((items) => ({
    items: items.map((person) => ({
      ...person,
      employeeId: person.personId,
      name: person.fullName,
      employeeNumber: person.personNumber,
      position: person.jobName,
      section: person.businessUnit,
    })),
  }))

/**
 * The HR employee picker over the Expense Hub's people. `value` and `onPick` use the person row
 * of GET /ref/employees plus `name` and `employeeNumber` ({ personId, fullName, businessUnit… }).
 * The API answers approvers, setup managers and Finance only.
 */
export default function EhEmployeePicker(props) {
  return <EmployeePicker {...props} searchService={search} cacheKey="expense-hub-people" />
}
