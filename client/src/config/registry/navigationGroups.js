// Navigation groups (sidebar sections), in display order. Frontend metadata
// only: groups are not RBAC data and are never registered in Oracle.
// `standalone`: each entry is a top-level link instead of a collapsible group.
// `subgroups`: optional, in display order. An entry with `subgroup` is listed
// in that sub-group's flyout instead of directly in the section; ids are unique
// across all groups.
const subgroup = (id, label, icon, description, order) =>
  Object.freeze({ id, label, icon, description, order })

export const NAVIGATION_GROUPS = Object.freeze([
  Object.freeze({
    id: 'workspace',
    label: 'Workspace',
    icon: 'layout-dashboard',
    standalone: true,
  }),
  Object.freeze({
    id: 'human-resources',
    label: 'Human resources',
    icon: 'users-round',
    subgroups: Object.freeze([
      subgroup('hr-recruitment', 'Recruitment', 'user-plus', 'From requisition to probation', 100),
      subgroup(
        'hr-talent-management',
        'Talent Management',
        'layers',
        'Performance, recognition and skills',
        200,
      ),
      subgroup(
        'hr-training-hub',
        'Training Hub',
        'graduation-cap',
        'Training requests, skills and sessions',
        250,
      ),
      subgroup(
        'hr-attendance',
        'Attendance',
        'calendar-clock',
        'Attendance overview, timesheets, absence and exceptions',
        275,
      ),
      subgroup(
        'hr-expense-hub',
        'Expense Hub',
        'wallet-cards',
        'Expense claims, audit and payment',
        285,
      ),
      subgroup(
        'hr-employee-services',
        'Employee Services',
        'briefcase-business',
        'Personal status, transfers, contractor registration, leave, ideas and clearance',
        300,
      ),
      subgroup('hr-letters', 'Letters', 'mail', 'Salary certificates and letters', 400),
      subgroup('hr-reports', 'Reports', 'chart-column', 'HR reports', 500),
    ]),
  }),
  Object.freeze({
    id: 'operations',
    label: 'Operations',
    icon: 'factory',
    // One sub-group: the section button opens its flyout directly (like Security administration).
    subgroups: Object.freeze([
      subgroup(
        'operations-forms',
        'Operations',
        'factory',
        'Material disposal and recycling, overtime requisitions and register',
        100,
      ),
    ]),
  }),
  Object.freeze({
    id: 'technical',
    label: 'Technical',
    icon: 'flask-conical',
    // One sub-group: the section button opens its flyout directly (like Operations).
    subgroups: Object.freeze([
      subgroup(
        'technical-forms',
        'Technical',
        'flask-conical',
        'Technical dashboard, tool trial, trial and validation requests',
        100,
      ),
    ]),
  }),
  Object.freeze({ id: 'finance', label: 'Finance', icon: 'wallet-cards' }),
  Object.freeze({ id: 'workflow-manager', label: 'Workflow Manager', icon: 'workflow' }),
  Object.freeze({
    id: 'workflow-manager-v2',
    label: 'Workflow Manager V2',
    icon: 'git-branch',
    subgroups: Object.freeze([
      subgroup('wf2-work', 'My work', 'inbox', 'Approvals, questions and delegations', 100),
      subgroup('wf2-setup', 'Setup', 'settings-2', 'Forms, workflows and emails', 200),
      subgroup(
        'wf2-admin',
        'Administration',
        'shield-check',
        'Monitoring, emails and problems',
        300,
      ),
    ]),
  }),
  Object.freeze({
    id: 'security',
    label: 'Security administration',
    icon: 'shield-check',
    subgroups: Object.freeze([
      subgroup(
        'security-admin',
        'Security administration',
        'shield-check',
        'Accounts, roles and permissions',
      ),
    ]),
  }),
  Object.freeze({
    id: 'account',
    label: 'My account',
    icon: 'user-round',
    subgroups: Object.freeze([
      subgroup('account-settings', 'My account', 'user-round', 'Password and authentication'),
    ]),
  }),
])
