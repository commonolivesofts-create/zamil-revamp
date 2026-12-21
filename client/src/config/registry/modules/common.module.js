// Pages every signed-in user can open. Authentication is required; no business
// permission is. Session-only (rbac: false): never registered in Oracle.
// Sign Out is a session action in the header, not a navigation entry.
import { defineModule } from '../defineModule.js'

export default defineModule({
  code: 'COMMON',
  name: 'Common',
  rbac: false,
  navigation: [
    {
      id: 'dashboard',
      path: '/dashboard',
      title: 'Dashboard',
      icon: 'layout-dashboard',
      group: 'workspace',
      order: 10,
    },
    {
      id: 'notifications',
      path: '/notifications',
      title: 'Notifications',
      icon: 'bell',
      group: 'workspace',
      order: 15,
      hidden: true,
    },
    {
      id: 'pending-worklist',
      path: '/worklist/pending',
      title: 'Pending Worklist',
      icon: 'list-checks',
      group: 'workspace',
      order: 20,
    },
    {
      id: 'account-password',
      path: '/account/password',
      title: 'Password',
      icon: 'key-round',
      group: 'account',
      subgroup: 'account-settings',
      order: 10,
    },
    {
      id: 'account-authenticator',
      path: '/account/authenticator',
      title: 'Authenticator app',
      icon: 'smartphone',
      group: 'account',
      subgroup: 'account-settings',
      order: 20,
    },
    // Employee survey (legacy pmform survey): anonymous, so every signed-in
    // employee may answer it; only its reports need HR.SURVEY_REPORTS.
    {
      id: 'hr-survey-form',
      path: '/hr/employee-services/survey',
      title: 'Employee survey',
      icon: 'clipboard-list',
      group: 'human-resources',
      subgroup: 'hr-employee-services',
      order: 175,
      enabledBy: { env: 'VITE_FEATURE_HR_SURVEY_REPORT' },
    },
    // The HRMS hubs (Training Hub, Expense Hub, Attendance System) are permission-gated:
    // see trainingHub.module.js, expenseHub.module.js and attendance.module.js.
  ],
})
