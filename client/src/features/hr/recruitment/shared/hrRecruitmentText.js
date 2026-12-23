// Every user-facing string of the HR recruitment screens, in one feature-local
// module (the application has no translation library). Arabic strings belong
// to the bilingual offer letter and are rendered with dir="rtl" lang="ar".
//
// Split per screen into ./text/*.js; import from those files directly so a page does not
// download every screen's strings. This module only re-exports them.

export { COMMON_TEXT } from './text/commonText.js'
export { FLOW_TEXT } from './text/flowText.js'
export { REPORT_TEXT } from './text/reportText.js'
export { EMPLOYEE_REPORT_TEXT } from './text/employeeReportText.js'
export { PROBATION_TEXT } from './text/probationText.js'
export { PICKER_TEXT } from './text/pickerText.js'
export { ORIENTATION_TEXT } from './text/orientationText.js'
export { REQUISITION_TEXT } from './text/requisitionText.js'
export { INTERVIEW_TEXT } from './text/interviewText.js'
export { OFFER_TEXT } from './text/offerText.js'
export { INSIGHT_TEXT } from './text/insightText.js'
export { DASHBOARD_TEXT } from './text/dashboardText.js'
