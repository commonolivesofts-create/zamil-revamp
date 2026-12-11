import { POOLS, withConnection as defaultWithConnection } from '../../../database/oracle.js';
import { logger as defaultLogger } from '../../../shared/logger/index.js';
import { searchPattern } from '../wf2.errors.js';
import * as defaultRepository from './runtime.repository.js';

/*
 * Monitoring and export (E6), MONITOR:VIEW (export: MONITOR:EXPORT): every request of every
 * form with where it stands, who it waits for, the next due time, overdue and waiting-for-
 * information flags, plus headline numbers. The export is a CSV of the same filtered list (at most
 * MAX_EXPORT rows); cells that a spreadsheet would treat as a formula are neutralised.
 */
export const MAX_EXPORT = 5000;
// Byte-order mark so spreadsheet programs read Arabic names correctly.
const BOM = String.fromCharCode(0xfeff);
const STATUS = {
  IN_PROCESS: 'In approval',
  RETURNED: 'Returned for correction',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
  WITHDRAWN: 'Withdrawn by requester',
  SUPERSEDED: 'Resubmitted as a new round',
};

/** One CSV cell: quoted, quotes doubled, formula-looking text prefixed with an apostrophe. */
export function csvCell(value) {
  if (value === null || value === undefined) return '';
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function toCsv(items) {
  const header = [
    'Request',
    'Form',
    'Reference',
    'Cycle',
    'Status',
    'Current level',
    'Waiting for',
    'Requester',
    'Requester number',
    'Submitted (UTC)',
    'Completed (UTC)',
    'Next due (UTC)',
    'Overdue',
    'Waiting for information',
  ];
  const lines = items.map((r) =>
    [
      r.instanceId,
      r.formName,
      r.reference,
      r.cycleNo,
      STATUS[r.status] ?? r.status,
      ['IN_PROCESS', 'RETURNED'].includes(r.status) ? r.currentLevel : '',
      r.waitingFor,
      r.requesterName,
      r.requesterNumber,
      r.submittedAt,
      r.completedAt,
      r.nextDueAt,
      r.overdue ? 'Yes' : 'No',
      r.waitingForInformation ? 'Yes' : 'No',
    ]
      .map(csvCell)
      .join(','),
  );
  // Byte-order mark so spreadsheet programs read Arabic names correctly.
  return `${BOM}${[header.map(csvCell).join(','), ...lines].join('\r\n')}\r\n`;
}

export function createMonitorService({
  repository = defaultRepository,
  withConnection = defaultWithConnection,
  logger = defaultLogger,
  clock = () => new Date(),
} = {}) {
  const read = (work) => withConnection(POOLS.LOW, work);
  // The CSV export (up to MAX_EXPORT rows with their per-row details) is a reporting query: HIGH.
  const readReport = (work) => withConnection(POOLS.HIGH, work);
  const filtersOf = ({ status, formId, overdue, search, from, to }) => ({
    status,
    formId,
    overdue: overdue === true,
    search: searchPattern(search),
    exact: search?.trim() || null,
    from,
    to,
  });
  return {
    list: (query) =>
      read((c) =>
        repository.listMonitored(c, {
          limit: query.pageSize,
          offset: (query.page - 1) * query.pageSize,
          filters: filtersOf(query),
        }),
      ),
    summary: () => read((c) => repository.monitorSummary(c)),
    async exportCsv(actor, query) {
      const { total, items } = await readReport((c) =>
        repository.listMonitored(c, { limit: MAX_EXPORT, offset: 0, filters: filtersOf(query) }),
      );
      logger.info(
        { event: 'WF2_MONITOR_EXPORT', actorUserId: actor.userId, rows: items.length },
        'Workflow V2 export',
      );
      const stamp = clock().toISOString().slice(0, 16).replace(/[-:T]/g, '');
      return {
        filename: `workflow-requests-${stamp}.csv`,
        rows: items.length,
        truncated: total > items.length,
        csv: toCsv(items),
      };
    },
  };
}
