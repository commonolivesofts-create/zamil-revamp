// Fixed value lists shared by the services and the request schemas.
import { QUICK_PAY_INVOICE_STATUSES } from './status.js';

/** FR-SET-02 / FR-POL-06 / FR-APR-08. */
export const PREREQUISITE_CODES = ['ACTIVE_ASSIGNMENT', 'LINE_MANAGER', 'DEFAULT_ACCOUNT', 'PAYEE'];

export const JOB_NAMES = [
  'sync-hcm',
  'sync-coa',
  'sync-trips-quickpays',
  'sync-rates',
  'send-invoices',
  'poll-invoice-status',
];

/** UI-UX §5.5 tabs. ERROR = a send failed, Fusion cancelled it, or a payment needs a look. */
export const PAYABLES_QUEUES = ['READY', 'INVOICED', 'PAID', 'ERROR'];

export const SIMULATOR_ACTIONS = ['validate', 'pay', 'cancel', 'void'];

/** Why an approval step was skipped or re-routed (FR-APR-02, D-34). */
export const STEP_NOTES = ['BELOW_THRESHOLD', 'SELF_APPROVAL'];

/** Lucide icon names offered for expense types (UI-UX §5.2). */
export const EXPENSE_TYPE_ICONS = [
  'utensils',
  'coffee',
  'bed-double',
  'plane',
  'train-front',
  'car-taxi-front',
  'car',
  'fuel',
  'parking-meter',
  'gauge',
  'calendar-days',
  'smartphone',
  'wifi',
  'graduation-cap',
  'briefcase',
  'gift',
  'package',
  'receipt',
];

/** Setup tables with a change history (FR-SET-05). */
export const SETUP_TABLES = [
  'EH_EXPENSE_TYPES',
  'EH_SYSTEM_OPTIONS',
  'EH_APPROVAL_RULES',
  'EH_AUDIT_RULES',
  'EH_ROLE_ASSIGNMENTS',
  'EH_USER_BU_SCOPE',
];

/** NEW = synced from Fusion Payroll with no invoice row yet (PRD §4.2). */
export const QUICK_PAY_QUEUE_STATUSES = ['NEW', ...QUICK_PAY_INVOICE_STATUSES];
