import { CONTACT_LABEL, PREREQUISITE_LABEL } from '../../ehFormat.js'
import { PREREQUISITE_CODES } from '../../ehRules.js'

/** What is wrong and who fixes it, about the employee (the API's own texts speak to them). */
export const MISSING = Object.freeze({
  ACTIVE_ASSIGNMENT: {
    reason: 'The assignment is not active in Oracle HCM.',
    fix: 'HR activates the assignment in Oracle HCM.',
  },
  LINE_MANAGER: {
    reason: 'A line manager is missing, has left or has no Zamil account.',
    fix: 'HR corrects the supervisor in Oracle HCM; an administrator activates the manager’s Zamil account in Security Administration.',
  },
  DEFAULT_ACCOUNT: {
    reason: 'No default expense account in Oracle HCM.',
    fix: 'HR sets the default expense account on the assignment in Oracle HCM.',
  },
  PAYEE: {
    reason: 'No supplier record or bank account in Oracle Payables.',
    fix: 'Finance (Accounts Payable) creates the employee supplier and its bank account.',
  },
})

export const contactOf = (check) => CONTACT_LABEL[check.contact]?.replace(/^Contact /, '') ?? ''
export const checkOf = (row, code) => row.checks.find((check) => check.code === code)
export const missingOf = (row) => row.checks.filter((check) => !check.ok)
/** What is wrong: the server's own words when it names the people. */
export const reasonOf = (check) => check.detail ?? MISSING[check.code]?.reason ?? check.message
export const missingText = (row) => missingOf(row).map(reasonOf).join(' ')

export const matchReadiness = (row, { businessUnit, status, missing }) =>
  (!businessUnit || row.businessUnit === businessUnit) &&
  (!status || row.ok === (status === 'ready')) &&
  (!missing || checkOf(row, missing)?.ok === false)

export const readinessText = (row) =>
  [
    row.fullName,
    row.personNumber,
    row.jobName,
    row.businessUnit,
    ...missingOf(row).flatMap((check) => [PREREQUISITE_LABEL[check.code], reasonOf(check)]),
  ].join(' ')

/** How many of `rows` miss each requirement. */
export const missingCounts = (rows) =>
  PREREQUISITE_CODES.map((code) => ({
    code,
    count: rows.filter((row) => checkOf(row, code)?.ok === false).length,
  }))
