// Manager View (CI3 /manager): GET /manager, the signed-in line manager's team overview.
// Access: ATTENDANCE.HUB:VIEW (router) + "manages someone" (manager.actor.js), team scope only.
// POST /manager/decision is deliberately NOT registered (decision D6, blocked): approve / deny
// stays in the standalone Attendance System until leave decisions move to Workflow Manager V2
// (docs/attendance/merge/D6-LEAVE-DECISIONS.md). Requests to it here fall through to 404.
import { sendSuccess } from '../../../shared/responses/apiResponse.js';
import { dMY, phpRound, toIsoDate } from '../attendance.format.js';
import { emptyQuerySchema, validate } from '../attendance.validation.js';
import { payrollPeriodEndingThisMonth } from '../domain/payrollPeriod.js';
import { createManagerActor } from './manager.actor.js';

export const EBS_UNAVAILABLE_MESSAGE =
  'Biometric punches are not available right now; leave figures are still shown.';

/** CI3 format_decimal: 2 decimals, trailing zeros removed ('' for 0). */
const formatDecimal = (value) =>
  phpRound(value, 2).toFixed(2).replace(/0+$/, '').replace(/\.$/, '');

/** CI3 resolve_today_status: any punch today = Present, otherwise Absent (late is never set). */
const todayStatus = (punch) =>
  punch && ((punch.punchIn ?? '').trim() !== '' || (punch.punchOut ?? '').trim() !== '')
    ? { key: 'present', label: 'Present' }
    : { key: 'absent', label: 'Absent' };

/**
 * Builds the view for an already resolved team. When the biometric mirror cannot be read the ADW
 * part still shows (ebsAvailable: false), as the standalone app did when EBS was down.
 */
export async function buildManagerView(repo, team, { now = new Date(), log } = {}) {
  const period = payrollPeriodEndingThisMonth(now);
  const today = toIsoDate(now);
  const empNos = team.map((m) => m.empNo);

  const ebsPart = Promise.all([
    repo.todayPunches(today, empNos),
    repo.periodPunches(period.from, period.to, empNos),
  ]).catch((error) => {
    log?.warn?.({ err: error }, 'attendance manager view: biometric mirror unavailable');
    return null;
  });
  const [ebs, leaveDays, approvals] = await Promise.all([
    ebsPart,
    repo.approvedLeaveDays(period.from, period.to, empNos),
    repo.pendingRequests(empNos),
  ]);
  const [punches, periodRows] = ebs ?? [new Map(), []];

  const lateDays = new Map();
  const overtime = new Map();
  for (const row of periodRows) {
    if (Math.trunc(row.late) > 0) lateDays.set(row.empNo, (lateDays.get(row.empNo) ?? 0) + 1);
    if (row.totalWorked > row.dutyDuration) {
      overtime.set(
        row.empNo,
        (overtime.get(row.empNo) ?? 0) + (row.totalWorked - row.dutyDuration) / 3600,
      );
    }
  }
  // CI3 showed the employee master's name on each request.
  const nameOf = new Map(team.map((m) => [m.empNo, m.fullName]));
  const requests = approvals.map((a) => ({ ...a, fullName: nameOf.get(a.empNo) ?? a.fullName }));
  const pending = new Map();
  for (const a of requests) pending.set(a.empNo, (pending.get(a.empNo) ?? 0) + 1);

  const punchesKnown = ebs !== null;
  const summary = {
    teamSize: team.length,
    // Without punches nobody is known to be present or absent, so nothing is claimed.
    presentToday: punchesKnown ? 0 : null,
    lateToday: punchesKnown ? 0 : null,
    absentToday: punchesKnown ? 0 : null,
    onLeaveToday: 0,
    pendingApprovals: approvals.length,
  };
  const employees = team.map((member) => {
    const status = punchesKnown ? todayStatus(punches.get(member.empNo)) : null;
    if (!status) {
      // unknown today
    } else if (status.key === 'present') summary.presentToday++;
    else summary.absentToday++;
    return {
      empNo: member.empNo,
      fullName: member.fullName,
      jobTitle: member.jobTitle,
      todayStatus: status,
      periodAbsenceDays: leaveDays.get(member.empNo) ?? 0,
      periodLateDays: lateDays.get(member.empNo) ?? 0,
      periodOvertimeHours: formatDecimal(overtime.get(member.empNo) ?? 0),
      pendingCount: pending.get(member.empNo) ?? 0,
    };
  });

  return {
    period: { fromLabel: dMY(period.from), toLabel: dMY(period.to), todayLabel: dMY(today) },
    summary,
    employees,
    approvals: requests,
    ebsAvailable: punchesKnown,
    ebsMessage: ebs === null ? EBS_UNAVAILABLE_MESSAGE : null,
    decisionsEnabled: false,
  };
}

/**
 * @param {object} deps
 * @param {import('express').Router} deps.router
 * @param {ReturnType<typeof import('../data/manager.repository.js').managerRepository>} deps.manager
 * @param {() => Date} [deps.now]
 */
export function registerManagerRoutes({ router, manager, now = () => new Date() }) {
  router.get(
    '/manager',
    validate({ query: emptyQuerySchema }),
    createManagerActor(manager),
    async (req, res) => {
      sendSuccess(
        res,
        await buildManagerView(manager, req.attendanceManager.team, { now: now(), log: req.log }),
      );
    },
  );
}
