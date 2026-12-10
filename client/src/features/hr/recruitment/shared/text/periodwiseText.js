// PERIODWISE_TEXT: part of the HR recruitment screen text, split per screen so each page downloads only
// its own strings. See ../hrRecruitmentText.js for the conventions.

import { REPORT_TEXT } from './reportText.js'

export const PERIODWISE_TEXT = Object.freeze({
  ...REPORT_TEXT,
  title: 'Periodwise Employees',
  subtitle: 'Employees attached to a department at any point in a period, with KPIs and charts.',
  table: Object.freeze({
    ...REPORT_TEXT.table,
    searchPlaceholder: 'Search name, emp no, job, department',
  }),
  columns: Object.freeze({ ...REPORT_TEXT.columns, nationalId: 'National ID' }),
  nationalId: Object.freeze({ onFile: 'On file', missing: 'Missing' }),
  printing: 'Preparing every row for printing…',
  exporting: 'Preparing the export…',
})
