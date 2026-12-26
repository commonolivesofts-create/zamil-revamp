# ExpenseHub: approvals on Workflow Manager V2, access in Security Administration

Decided by the owner on 2026-12-25. Reverses plan decision **E6** ("the module keeps its own approval
engine"). ExpenseHub has no roles, scopes or approval settings of its own any more.

- **Who may do what**: Security Administration only.
- **Who approves what**: Workflow Manager V2 (WF2) only, form code `EXPENSE_CLAIM`.
- A page a person has no permission for is not in their menu.

## What is removed from ExpenseHub

| Removed | Replaced by |
|---|---|
| `EH_ROLE_ASSIGNMENTS`, "Roles and scope" page, capabilities, `isApprover`, `requireApprover` | Roles in Security Administration |
| `EH_USER_BU_SCOPE` | Business-unit limit on a role assignment in Security Administration |
| `EH_APPROVAL_RULES`, "Approval rules" page, `domain/chain.js`, options `CEO_THRESHOLD_SAR` and `APPROVAL_MAX_LEVELS` | The WF2 workflow of `EXPENSE_CLAIM` |
| `EH_APPROVAL_STEPS`, approvals inbox, approve / reject / request-info / reply-info / withdraw / audit release / audit reject endpoints, approver dashboard card | WF2 worklist, request page, RFI, withdraw |
| Emails: approval request, audit request, approved, rejected, withdrawn, info asked / replied | WF2 templates |

Audit rules (which claims need a full audit) stay: they are policy, not approval routing.

## Claim life cycle

`EH_REPORTS.STATUS` keeps its values. WF2 drives it through the form handler:

| WF2 event | Claim |
|---|---|
| submit (status `IN_PROCESS`) | `DRAFT` → `PENDING_APPROVAL` |
| the **last** level starts, one of its approvers holds `EXPENSE_HUB.AUDIT:MANAGE` for the claim's business unit, and the audit rules select the claim | → `PENDING_AUDIT`, `EH_AUDIT` row with reasons |
| `APPROVED` | → `READY_FOR_PAYMENT` (`approvedAt`, `releasedAt`; an audited claim gets audit outcome `RELEASED`) |
| `REJECTED` | → `REJECTED` (audit outcome `REJECTED` when in audit); the claimant presses Correct → `DRAFT` |
| `RETURNED`, `WITHDRAWN`, `CANCELLED` | → `DRAFT` |

**Questions.** While a WF2 question to the claimant is open (`EH_REPORTS.INFO_REQUESTED = 'Y'`), the
claimant may add receipts and change texts on the submitted claim. Amount, currency, quantity, type
and date stay locked. The approval does not start again. The flag is cleared by the answer, by
withdrawing the question, and when the claim returns to `DRAFT`.

**Deciding.** The WF2 request page shows the claim's lines, receipts and policy warnings beside the
decision. A claim in `PENDING_AUDIT` is decided on the audit page: an auditor gets a link to it there.

**Line managers.** The readiness page and the claimant's notices tell in advance when a manager on
the route has left or has no active account. WF2 still does the refusing at submission.

**Teams.** A claim that becomes `READY_FOR_PAYMENT` by approval is posted once to the Finance channel
when `EXPENSE_HUB_TEAMS_WEBHOOK_URL` is set and the jobs run.

Submit runs in ExpenseHub's own transaction: `POST /expense-hub/reports/:id/submit` validates policy,
totals and number, sets `PENDING_APPROVAL`, then calls `workflowRuntime.submit(connection, …)` with
`eventCode` `RESUBMIT` when the latest WF2 cycle is `REJECTED`, otherwise `SUBMIT`; after commit
`sendQueued`. When the form is not live: `409 APPROVAL_NOT_LIVE`, nothing changes. The status is set
before WF2 submit, so the handler treats `IN_PROCESS` on a `PENDING_APPROVAL` claim as done.

Nobody approves their own claim: every level of the workflow has `excludeRequester`, and the handler
refuses `APPROVED`/`REJECTED` by the claimant as a second barrier.

Nobody sends their own claim or Quick Pay to Payables either (decided 2026-12-25): the server refuses
that one and still sends the others. The automatic `send-invoices` job is not affected.

## Contract A — Security Administration (platform)

- `XX_ZRV_USER_ROLES.BUSINESS_UNITS VARCHAR2(200)` null = every business unit, else a comma list of
  `AAP,PKG,APP`.
- `authorizationService.effectivePermissions(userId, { connection } = {})` → items gain
  `businessUnits: null | string[]` (null = all). An ALLOW override has no limit. Union over roles.
- `authorizationService.permissionHolders(keys, { connection } = {})` →
  `[{ permission, employeeNumber, userId, businessUnits }]` (active accounts, DENY respected).
- Assigning a role accepts `businessUnits: string[] | null`; an administrator can pass on only
  permissions and business units they hold themselves.
- No automatic roles, no backup flag, no DELEGATE action (WF2 delegation covers absence).

## Contract B — Workflow Manager V2 (platform)

All additive; existing forms and published workflows behave as before.

- Level option `excludeRequester` (default `false`): the requester is taken out of the level's
  approvers; when nobody is left the requester's direct supervisor approves instead (no such person:
  an ERROR issue). While it is set, the requester can never decide a task of the level, including
  through delegation, forward or reassign: refusal code `OWN_REQUEST`.
- Approver rule `SUPERVISOR` option `optional` (default `false`): the level is skipped when the
  employee has no supervisor that high (`SUPERVISOR_MISSING`), instead of blocking.
- Rule `ROLE`: a role assignment limited to business units counts only for a request whose scope
  value (the mapping's organization scope) is one of them. Unlimited assignments always count; a
  request without a scope value matches only unlimited assignments.
- Form handler `applyStatus(connection, { recordKey, status, actorUserId, cycleNo, instanceId, comment })`:
  `comment` is new (the decision or withdraw reason, else null).
- Optional form handler hook `onLevelStarted(connection, { recordKey, instanceId, cycleNo, levelId, levelName, isLast, approverUserIds, actorUserId })`,
  called in the same transaction each time a level becomes active: after `IN_PROCESS` is applied at
  submission, and after a decision starts the next level. A failure rolls the step back.
- `workflowRuntime` (from `createWorkflowRuntime`) gains, all taking the caller's connection:
  - `latest(c, { formCode, recordKey })` → `null | { instanceId, cycleNo, status, rowVersion, submittedAt, completedAt, levelName, waitingOn: [names], waitingSince }`
  - `latestMany(c, { formCode, recordKeys })` → `Map(JSON of the canonical key → same shape)`; one round trip.
  - `openTasks(c, { formCode, userId })` → `[{ taskId, rowVersion, instanceId, recordKey, levelName, isLast, assignedAt, dueAt }]`
  - `isParticipant(c, { formCode, recordKey, userId })` → boolean
  - `timeline` unchanged.

## Contract C — ExpenseHub API (server ↔ client)

New permission `EXPENSE_HUB.AUDIT:MANAGE` (resource `AUDIT`, name "Expense audit").

`GET /me` → `{ user, prerequisites, permissions: [keys], businessUnits: { [permission key]: ['AAP', …] }, devTools }`.
`businessUnits` lists the units each held permission covers; no `roles`, no `capabilities`. The
line-manager prerequisite asks WF2's own resolver (see "Line managers" above).

Report summary: `currentStep` is replaced by
`waitingOn: null | { levelName, approvers: [names], since }`; `infoRequested` stays (a question to
the claimant is open).

Report detail: `steps` is replaced by

```
workflow: {
  live: boolean,
  cycles: [ { instanceId, cycleNo, status, submittedAt, completedAt,
              stages: [ { stageNo, levelName, status, activatedAt, completedAt,
                          approvers: [names], decisions: [ { name, outcome, at, comment } ] } ] } ],   // newest first
  current: null | { instanceId, status, rowVersion },          // IN_PROCESS or RETURNED
  myTask: null | { taskId, rowVersion, instanceId, levelName, isLast },
  question: null | { rfiId, rowVersion, text, askedBy, askedTo, askedAt, canAnswer },   // the open one
}
permissions: { canEdit, canCompleteLines, canEditPurpose, canSubmit, canDelete, canCorrect, canWithdraw, canAudit }
```

`canWithdraw` = own claim with a `current` request. `canAudit` = `PENDING_AUDIT`, not own,
`AUDIT:MANAGE` for the business unit, and `myTask` is set.

`GET /audit/queue` (needs `AUDIT:MANAGE`) → claims in `PENDING_AUDIT` of the units held:
existing fields plus `waitingOn` and `mine: boolean` (the caller holds the open task).
`POST /audit/:reportId/receipts/:receiptId/verify` and `/lines/:expenseId/adjust` need `canAudit`.

The client decides through WF2's own endpoints: release / reject =
`POST /workflow-v2/tasks/:taskId/decision` with `{ action: 'APPROVE' | 'REJECT', comment, rowVersion }`;
withdraw = `POST /workflow-v2/requests/:instanceId/cancel` with `{ comment, rowVersion }`.

`GET /approvals/waiting` (needs `HUB:VIEW`) → the caller's own open tasks, for the page "Claims to
approve" (`/hr/expense-hub/approvals`) and the approver card on the dashboard:
`{ items: [ { taskId, rowVersion, instanceId, levelName, assignedAt, dueAt, reportId, reportNumber, purpose, claimantName, businessUnit, lineCount, totalSar, netPayableSar, submittedAt, flags, isAudit, canAudit } ], summary: { count, amountSar, oldestAt, flagged, infoRequested, audits } }`.
It is a reading list only: decisions still go through WF2. Never the caller's own claims.

`GET /setup/*` loses `approval-rules`, `role-assignments`, `bu-scope`. `GET /dashboards/approver` is gone.

A claim is visible to its owner, to WF2 participants, and to holders of `CLAIMS:VIEW` or
`AUDIT:MANAGE` for its business unit.

## Roles

| Security Administration role | Permissions |
|---|---|
| `EXPENSE_HUB_USER` | `HUB:VIEW`, `WORKFLOW_MANAGER_V2.WORKLIST:VIEW` |
| `EXPENSE_HUB_ACCOUNTANT` | `HUB:VIEW`, `CLAIMS:VIEW`, `FINANCE_DASHBOARD:VIEW`, `PREREQUISITES:VIEW`, `INTEGRATIONS:VIEW`, `AUDIT:MANAGE`, `WORKFLOW_MANAGER_V2.WORKLIST:VIEW` |
| `EXPENSE_HUB_FINANCE_AP` | Finance view permissions + `PAYABLES:MANAGE`, `QUICK_PAYS:MANAGE` |
| `EXPENSE_HUB_ADMIN` | `HUB:VIEW`, `PREREQUISITES:VIEW`, `SETUP:VIEW/MANAGE`, `INTEGRATIONS:VIEW/RUN` |
| `EXPENSE_HUB_FIN_APPROVER` | `HUB:VIEW`, `WORKFLOW_MANAGER_V2.WORKLIST:VIEW`; the Finance Manager level of the workflow |

`WORKLIST:VIEW` is what the WF2 endpoints ask for: a claimant needs it to withdraw a claim, an
approver to decide one.

## The workflow (WF2 configuration, editable by an administrator)

Scope = `EH_REPORTS.BUSINESS_UNIT`. Both events (`SUBMIT`, `RESUBMIT`) use it. Routes, first match wins:

1. **CEO's own claim** (requester = the CEO): Finance Manager → Accountant.
2. **Standard**: managers (levels 1–5; 2–5 are optional, so the chain ends at the top) → Finance
   Manager → Accountant.

These are the rules ExpenseHub had in force (its five approval rules). A CEO step above an amount can
be added in the workflow designer with a condition on the claim total.
