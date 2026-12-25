# D6 — Manager leave decisions through Workflow Manager V2

Status: **design only, blocked.** Nothing here is built. Blocker: the business must confirm who
owns the external feed that fills `XX_DIGI_EMP_ABSENCE_TYPE` and whether it rewrites existing rows
(PHASE-0-BASELINE.md open item 10).

## Today

- CI3 / standalone `POST /manager/decision`: a direct `UPDATE XX_DIGI_EMP_ABSENCE_TYPE SET
  APPROVAL_STATUS = 'APPROVED' | 'DENIED'` on rows still `AWAITING`, matched on the text key
  `EMP_NO + LEAVE_START_DATE + LEAVE_END_DATE`. No approval record, no audit, no second approver.
- Merged module (this slice): `GET /attendance/manager` is read-only; `POST /manager/decision` is
  **not registered** in the main server, so managers keep deciding in the standalone Attendance
  System (the page says so) until this design is unblocked and built.

## Proposed flow

Same shape as TRAINING_REQUEST
(`server/src/modules/workflow-manager-v2/integration/hubs/trainingRequest.adapter.js` +
`server/src/modules/training-hub/domain/workflowV2.js`):

1. New hub adapter `attendanceLeave.adapter.js`, form code `ATTENDANCE_LEAVE_DECISION`, module
   `ATTENDANCE`, registered in `integration/hubs/index.js`.
2. `submit(connection, { employeeNumber, body, startApproval })`: body `{ empNo, leaveStartDate,
   leaveEndDate }`. Re-checks the row is `AWAITING` and the employee is in the submitter's team
   (same team query as `manager.repository.js`), records the decision item, then calls
   `startApproval`. Who submits is open: either the line manager's "approve/deny" starts a V2
   item (V2 adds HR / second-level steps), or the item is created per AWAITING row by a scheduled
   job and the manager acts on it in the V2 worklist (the line manager is the first approver).
   Recommendation: the second — the worklist becomes the single inbox, and Manager View links to it.
3. `canView`: the employee, their supervisor chain, and ATTENDANCE.LEAVE_REQUESTS:VIEW holders.
4. `applyStatus(connection, { recordId, status })`: on the V2 final outcome, writes the result
   (see storage below) on V2's own connection, so the V2 record and the leave outcome commit or
   roll back together. Only from `AWAITING`; 0 rows → the V2 action fails ("already actioned").
5. Manager View shows the V2 status per pending request and a link to the worklist item.

## Feed-overwrite risk

`XX_DIGI_EMP_ABSENCE_TYPE` appears to be loaded by an external leave feed (HCM). If that feed
truncates and reloads, or merges on its own key, a status written by Zamil is lost or flips back
to `AWAITING` at the next load, and the manager is asked again. If the feed is the system of
record for approvals, writing the status here also makes Zamil and HCM disagree.

## Storage options

| | A. Write back to the row | B. Separate decisions table |
|---|---|---|
| What | `UPDATE … SET APPROVAL_STATUS` (as CI3) | `XX_DIGI_ATT_LEAVE_DECISION` (key: EMP_NO, start, end, leave type; V2 request id, status, decided by/at) |
| Readers | unchanged | absences / leave / manager / processing read `COALESCE(decision.status, feed.status)` |
| Feed reload | decision lost or reverted | decision kept; reconciles when the feed catches up |
| Audit | none (only the final value) | full, plus the V2 history |
| Effort | small | moderate: one join in four readers + a DDL migration |

**Recommendation: B**, unless the feed owner confirms the feed never touches existing rows (then
A is acceptable, with the V2 record as the audit trail). Under B, a nightly check lists decisions
whose feed status still differs after N days, so HR can push them into HCM; long-term, the V2
outcome should be sent to HCM so the feed carries it back.

## Before building

- Feed owner and reload behaviour (business / integration).
- Who approves after the line manager, if anyone (HR).
- V2 process definition for `ATTENDANCE_LEAVE_DECISION` (dev + HR).
- At cutover: count `AWAITING` rows already decided directly in the standalone app; switch the
  standalone decision endpoint off when the V2 path goes live.
