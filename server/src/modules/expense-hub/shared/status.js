// Implements: PRD §4 status lifecycles, FR-REP-02, TRD §4.3.
// Single source for every status list; the DDL CHECK constraints must match (status-ddl test).

export const REPORT_STATUSES = [
  'DRAFT',
  'PENDING_APPROVAL',
  'PENDING_AUDIT',
  'READY_FOR_PAYMENT',
  'INVOICED',
  'PAID',
  'REJECTED',
  'SETTLED',
];

/** PRD §4.1. PENDING_AUDIT = Accountant step open on a selected report (OQ-03 proposal). */
export const REPORT_TRANSITIONS = {
  DRAFT: ['PENDING_APPROVAL'],
  PENDING_APPROVAL: ['DRAFT', 'PENDING_AUDIT', 'READY_FOR_PAYMENT', 'REJECTED'],
  PENDING_AUDIT: ['READY_FOR_PAYMENT', 'REJECTED'],
  READY_FOR_PAYMENT: ['INVOICED', 'SETTLED'],
  // Cancelled in Fusion → back to READY_FOR_PAYMENT (OQ-18 proposal).
  INVOICED: ['PAID', 'READY_FOR_PAYMENT'],
  // Payment voided in Fusion → back to INVOICED (INTEGRATION §6).
  PAID: ['INVOICED'],
  REJECTED: ['DRAFT'],
  SETTLED: [],
};

export const STEP_STATUSES = ['WAITING', 'PENDING', 'APPROVED', 'REJECTED', 'SKIPPED', 'CANCELLED'];

export const STEP_TRANSITIONS = {
  WAITING: ['PENDING', 'SKIPPED', 'CANCELLED'],
  PENDING: ['APPROVED', 'REJECTED', 'SKIPPED', 'CANCELLED'],
  APPROVED: [],
  REJECTED: [],
  SKIPPED: [],
  CANCELLED: [],
};

/** PRD §4.2. "NEW" = synced Quick Pay with no invoice row yet. */
export const QUICK_PAY_INVOICE_STATUSES = [
  'INVOICE_REQUESTED',
  'INVOICED',
  'PAID',
  'EXCLUDED',
  'ERROR',
];

export const QUICK_PAY_INVOICE_TRANSITIONS = {
  INVOICE_REQUESTED: ['INVOICED', 'ERROR'],
  ERROR: ['INVOICE_REQUESTED', 'INVOICED', 'EXCLUDED'],
  INVOICED: ['PAID', 'INVOICE_REQUESTED'],
  PAID: ['INVOICED'],
  EXCLUDED: [],
};

/** PRD §4.3 (phase 2). */
export const ADVANCE_STATUSES = [
  'PENDING_APPROVAL',
  'APPROVED',
  'DISBURSED',
  'PARTIALLY_APPLIED',
  'FULLY_APPLIED',
  'REJECTED',
  'REFUNDED',
];

export const ADVANCE_TRANSITIONS = {
  PENDING_APPROVAL: ['APPROVED', 'REJECTED'],
  APPROVED: ['DISBURSED'],
  DISBURSED: ['PARTIALLY_APPLIED', 'FULLY_APPLIED', 'REFUNDED'],
  PARTIALLY_APPLIED: ['FULLY_APPLIED', 'REFUNDED'],
  FULLY_APPLIED: [],
  REJECTED: [],
  REFUNDED: [],
};

export const STATUS_MACHINES = {
  REPORT: REPORT_TRANSITIONS,
  APPROVAL_STEP: STEP_TRANSITIONS,
  QUICK_PAY_INVOICE: QUICK_PAY_INVOICE_TRANSITIONS,
  ADVANCE: ADVANCE_TRANSITIONS,
};

export function canTransition(kind, from, to) {
  const machine = STATUS_MACHINES[kind];
  return machine[from]?.includes(to) ?? false;
}

export function isTerminal(kind, status) {
  const machine = STATUS_MACHINES[kind];
  return (machine[status]?.length ?? 0) === 0;
}

// Status lists without a transition machine.
export const NOTIFICATION_STATUSES = ['QUEUED', 'SENT', 'FAILED'];

export const JOB_RUN_STATUSES = ['RUNNING', 'OK', 'ERROR', 'SKIPPED'];

export const INTEGRATION_LOG_STATUSES = ['OK', 'ERROR', 'RETRYING'];

export const CARD_TXN_STATUSES = ['UNMATCHED', 'MATCHED', 'ITEMIZED'];

export const AUDIT_OUTCOMES = ['RELEASED', 'REJECTED'];

export const POLICY_LEVELS = ['PASS', 'WARN', 'BLOCK'];

export const VIOLATION_LEVELS = ['WARN', 'BLOCK'];
