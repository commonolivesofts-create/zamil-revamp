import { describe, expect, it } from './support/spec.js';
import {
  REPORT_STATUSES,
  REPORT_TRANSITIONS,
  STATUS_MACHINES,
  canTransition,
  isTerminal,
} from '../../src/modules/expense-hub/shared/status.js';

describe('status machines', () => {
  it('only point at statuses that exist', () => {
    for (const [kind, machine] of Object.entries(STATUS_MACHINES)) {
      const statuses = Object.keys(machine);
      for (const [from, targets] of Object.entries(machine)) {
        for (const to of targets) {
          expect(statuses, `${kind}: ${from} → ${to}`).toContain(to);
        }
      }
    }
  });

  it('define every report status', () => {
    expect(Object.keys(REPORT_TRANSITIONS).sort()).toEqual([...REPORT_STATUSES].sort());
  });

  it.each([
    ['DRAFT', 'PENDING_APPROVAL'],
    ['PENDING_APPROVAL', 'DRAFT'], // returned, withdrawn or cancelled
    ['PENDING_AUDIT', 'DRAFT'],
    ['PENDING_APPROVAL', 'REJECTED'],
    ['PENDING_AUDIT', 'READY_FOR_PAYMENT'],
    ['READY_FOR_PAYMENT', 'INVOICED'],
    ['READY_FOR_PAYMENT', 'SETTLED'],
    ['INVOICED', 'PAID'],
    ['INVOICED', 'READY_FOR_PAYMENT'], // cancelled in Fusion (OQ-18)
    ['PAID', 'INVOICED'], // payment voided
    ['REJECTED', 'DRAFT'], // correct (FR-REP-04)
  ])('allows report %s → %s', (from, to) => {
    expect(canTransition('REPORT', from, to)).toBe(true);
  });

  it.each([
    ['DRAFT', 'PAID'],
    ['DRAFT', 'READY_FOR_PAYMENT'],
    ['REJECTED', 'PENDING_APPROVAL'], // must go back to DRAFT first
    ['READY_FOR_PAYMENT', 'DRAFT'], // approved: no way back
    ['READY_FOR_PAYMENT', 'PAID'], // only Fusion pays, via INVOICED
    ['SETTLED', 'DRAFT'],
  ])('refuses report %s → %s', (from, to) => {
    expect(canTransition('REPORT', from, to)).toBe(false);
  });

  it('never re-opens an excluded Quick Pay', () => {
    expect(isTerminal('QUICK_PAY_INVOICE', 'EXCLUDED')).toBe(true);
  });
});
