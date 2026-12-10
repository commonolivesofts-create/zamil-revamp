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
    // Department heads sign off the orientation activities assigned to them. Access comes
    // from the assignment (checked by the API per activity), not a business permission.
    {
      id: 'hr-orientation-activities',
      path: '/hr/recruitment/orientation/activities',
      title: 'Orientation activities',
      icon: 'clipboard-check',
      group: 'workspace',
      order: 25,
      enabledBy: { env: 'VITE_FEATURE_HR_RECRUITMENT' },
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
    // Talent Management pages served by TrainingHub (same sign-in); TrainingHub
    // decides who may use each page.
    {
      id: 'training-hub-job-skill-matrix',
      type: 'external',
      href: { env: 'VITE_EXTERNAL_TRAINING_HUB', path: '/jsm' },
      title: 'Job skill matrix',
      icon: 'grid-3x3',
      group: 'human-resources',
      subgroup: 'hr-talent-management',
      order: 300,
    },
    {
      id: 'training-hub-catalog',
      type: 'external',
      href: { env: 'VITE_EXTERNAL_TRAINING_HUB', path: '/catalog' },
      title: 'Training catalog',
      icon: 'book-open',
      group: 'human-resources',
      subgroup: 'hr-talent-management',
      order: 310,
    },
    {
      id: 'training-hub-team-skills',
      type: 'external',
      href: { env: 'VITE_EXTERNAL_TRAINING_HUB', path: '/team' },
      title: 'Team skills',
      icon: 'users',
      group: 'human-resources',
      subgroup: 'hr-talent-management',
      order: 320,
    },
    // Attendance System: the React + Node app in attendance/ (http://localhost:7388/
    // in development). Same sign-in as the hubs: it validates the Zamil session
    // server-side. The frozen CI3 app (zamil-attendance/) remains a fallback URL.
    {
      id: 'attendance-system',
      type: 'external',
      href: { env: 'VITE_EXTERNAL_ATTENDANCE_SYSTEM' },
      title: 'Attendance System',
      icon: 'calendar-clock',
      group: 'human-resources',
      order: 998,
    },
    {
      id: 'training-hub',
      type: 'external',
      href: { env: 'VITE_EXTERNAL_TRAINING_HUB' },
      title: 'Training Hub',
      icon: 'graduation-cap',
      group: 'human-resources',
      order: 510,
    },
    {
      id: 'expense-hub',
      type: 'external',
      href: { env: 'VITE_EXTERNAL_EXPENSE_HUB' },
      title: 'Expense Hub',
      icon: 'wallet-cards',
      group: 'human-resources',
      order: 520,
    },
  ],
})
