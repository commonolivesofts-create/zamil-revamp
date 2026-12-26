# Guide 8 — Integrate a form with V2 (for form development teams)

**Status:** submission is live on TEST (slice E1). Decisions, the approvals portal and emails follow in E2–E5. Your integration code does not change when they arrive.

V2 never writes your business tables. Your module owns its form, its status column and its screens; V2 owns the approval route. The two meet at three points.

```js
import {
  formHandlerRegistry,
  workflowRuntime,
} from '../../workflow-manager-v2/integration/index.js'
```

## 1. Register a handler (once, at start-up)

```js
formHandlerRegistry.register({
  formCode: 'PERSONNEL_REQUISITION', // the code registered in Guide 1

  // May this user open this record under YOUR record and organization rules?
  // V2 calls it before showing the record to an approver (E2).
  canView: async (connection, { userId, employeeNumber, recordKey }) => { /* … */ return true },

  // Apply a workflow outcome to YOUR status column, inside V2's transaction.
  // status: IN_PROCESS | APPROVED | REJECTED | RETURNED | CANCELLED | WITHDRAWN
  // comment: the reason given with a decision, withdrawal or cancellation, else null.
  applyStatus: async (
    connection,
    { recordKey, status, actorUserId, actorEmployeeNumber, cycleNo, instanceId, comment },
  ) => {
    const stored = { IN_PROCESS: 'Inprocess', APPROVED: 'Approved', REJECTED: 'Rejected' }[status]
    if (!stored) throw new Error(`Personnel Requisition does not support ${status}`)
    const result = await connection.execute(
      `UPDATE xxzpi_per_requisitions_all
          SET requisition_status = :stored
        WHERE requisition_id = :id`,
      { stored, id: Number(recordKey.REQUISITION_ID) },
    )
    if (result.rowsAffected !== 1) throw new Error('Requisition not found')
  },
})
```

Rules for `applyStatus`:
- **Use the connection you are given.** Never commit or roll back; V2's transaction (and yours) does that.
- **Throw if the change cannot be made.** The whole submission or decision is then refused and nothing is saved. The refusal appears under *Runtime problems* as `STATUS_NOT_APPLIED`.
- **Update only your own status column.**

### Optional: `onLevelStarted`

A handler may also act when an approval level starts, for example to run a check before Finance sees the record:

```js
  onLevelStarted: async (connection, {
    recordKey, instanceId, cycleNo, levelId, levelName, isLast, approverUserIds, actorUserId, actorEmployeeNumber,
  }) => { /* … */ },
```

- V2 calls it in the same transaction: at submission after `applyStatus(…, 'IN_PROCESS')`, and when a decision starts the next level. A skipped level does not start, so it is not called for one.
- `isLast` is true when no level follows it.
- `approverUserIds` are the approvers the level names, **before** any delegation, so a rule based on them cannot be avoided by delegating.
- Like `applyStatus`, an error undoes the whole submission or decision.

### Optional: `onInformation`

Tells the form that an approver asked a question about the record, or that the question was answered or withdrawn. ExpenseHub uses it to let the claimant add a missing receipt without restarting the approval:

```js
  onInformation: async (connection, {
    recordKey, instanceId, open, toRequester, answered, comment, actorUserId, actorEmployeeNumber,
  }) => { /* … */ },
```

- `open` is true for a new question. When it is false, `answered` tells an answer from a withdrawn question.
- `toRequester` is true when the question is for the person who submitted the record.
- It runs in the same transaction as the question, so an error undoes it.

### Optional: `decisionPage`

Returns the page in the application where this approver must decide, or `null` for the normal request page:

```js
  decisionPage: async (connection, { userId, employeeNumber, recordKey }) => '/hr/my-module/audit/12',
```

The request page then shows a link to that page instead of its approve and reject buttons. It guides the approver; it is not a permission check, and the decision endpoint does not enforce it.

Until a handler is registered, the form page's **Go live** stays unavailable.

### Optional: check a decision before it is saved

Add `beforeDecision` when an approver must complete something on the form first:

```js
  beforeDecision: async (connection, { recordKey, stageNo, action, actorUserId }) => {
    if (action !== 'APPROVE' || stageNo !== 2) return
    if (!(await isComplete(connection, recordKey)))
      throw new AppError(409, 'CONSUMPTION_REQUIRED', 'Complete the consumption report, then approve.')
  },
```

- V2 calls it for **Approve** and **Reject** only, inside the decision's transaction, after its own checks (task holder, stale task, required comment, open information request) and before anything is written.
- Throw an `AppError` to refuse. The approver sees its message, and nothing is saved.
- `stageNo` is the level's position in the route, starting at 1. If you insert or remove a level in the workflow, change the check too.
- Do not write to the database here. Forms without this function, and forms on the generic connection, work as before.

### Optional: copy the final approval to a mailbox

Add `approvedCopyTo: ['team@example.com']` when a group mailbox must also get the final approval e-mail. V2 sends it the same *Request approved* e-mail as the template's own recipients, as a separate message. Other events are not copied. Read the address from the configuration, never write it in the code.

## 2. Submit through V2 when the form is live

In your existing submit endpoint, inside your transaction, after saving the record:

```js
let submitted = null
await withTransaction(POOLS.LOW, async (connection) => {
  // … save the requisition as today …
  if (await workflowRuntime.isLive(connection, 'PERSONNEL_REQUISITION')) {
    const result = await workflowRuntime.submit(connection, {
      formCode: 'PERSONNEL_REQUISITION',
      eventCode: 'SUBMIT', // or 'RESUBMIT' after a rejection
      recordKey: { REQUISITION_ID: requisitionId }, // exactly the mapping's key columns
      actorUserId: req.auth.userId,
    })
    // result: { instanceId, cycleNo, status: 'IN_PROCESS', alreadySubmitted, queuedEmails }
    submitted = result
  } else {
    // … the existing (legacy) approval flow, unchanged …
  }
})
```

```js
// AFTER your transaction has committed: send the e-mails the submission queued.
// It never throws; a failed e-mail stays on the administrators' "Emails and reminders" page.
if (submitted) await workflowRuntime.sendQueued(submitted)
```

What `submit` does, all inside your transaction:
1. Reads the record through the form's **published mapping** (read-only).
2. Picks the one **published workflow** for this form, event, organization and date, and its route.
3. Resolves every approval level to real people who can sign in.
4. Writes the request (pinned workflow, mapping and template versions, plus a snapshot), its stages, the first approvers' tasks, FYI recipients and the history.
5. Calls your `applyStatus(…, 'IN_PROCESS')`.
6. Queues the *Submitted* and *Task assigned* emails. They are sent only by `sendQueued`, so nothing is emailed if your transaction rolls back.

| Result | Meaning | What your screen should do |
|---|---|---|
| `alreadySubmitted: false` | A new approval cycle started. | Show "Submitted for approval". |
| `alreadySubmitted: true` | The record was already in approval (a double click or a retry); nothing changed. | Same as above. |
| 409 `WORKFLOW_CANNOT_START` | V2 cannot route it: no published workflow, no matching route, an approver who cannot sign in, a record it cannot read, or your `applyStatus` failed. Recorded for administrators. | Show the message; the record stays as it was. |
| 409 `ALREADY_IN_APPROVAL` / `ALREADY_APPROVED` / `USE_RESUBMIT` / `NOTHING_TO_RESUBMIT` | The cycle rules (below) refuse it. | Show the message. |
| 409 `WORKFLOW_NOT_LIVE` | The form is not switched on in V2. | Use the existing flow (`isLive` prevents this). |

**Cycle rules:**
- A record has **one running cycle** at a time; the database enforces it.
- After **Returned for correction**, call `submit` again (same `eventCode`) once the user has corrected the record. **The same cycle continues** at the level that returned it; the result has `resumed: true`.
- After **Rejected**, the record may be corrected and sent with `eventCode: 'RESUBMIT'`, which starts cycle 2 linked to cycle 1, if the form declares *Resubmit*.
- After **Cancelled**, a new `SUBMIT` starts a new cycle. Your `applyStatus` receives `CANCELLED` when a request is cancelled; throw if your form cannot be cancelled.
- **Approved** records cannot be submitted again.

## 3. Show the approval history on your form

```js
const cycles = await workflowRuntime.timeline(connection, {
  formCode: 'PERSONNEL_REQUISITION',
  recordKey: { REQUISITION_ID: requisitionId },
})
// [{ cycleNo, status, eventCode, submittedAt, submittedByName, reference,
//    stages:  [{ stageNo, levelName, status }],
//    tasks:   [{ holderName, originalNumber, status, dueAt }],
//    actions: [{ actionCode, actorName, toName, comment, actedAt }],
//    snapshot: { levels: [...] } }]   // the original hierarchy, as resolved at submission
```

## 4. Read the approval state for your own screens

All four are read-only, run on the connection you pass, and take the record key with the mapping's key columns.

```js
// The newest cycle of one record, or null when it was never submitted.
const cycle = await workflowRuntime.latest(connection, { formCode, recordKey })
// { instanceId, cycleNo, status, rowVersion, submittedAt, completedAt,
//   levelName, waitingOn: ['Name', …], waitingSince }

// The same for a whole list in one query. The keys of the Map are the record keys as JSON with
// text values and sorted columns, for example '{"ID":"1"}'. Records never submitted are absent.
const cycles = await workflowRuntime.latestMany(connection, { formCode, recordKeys })

// The tasks of this form that a user holds now, oldest first.
const tasks = await workflowRuntime.openTasks(connection, { formCode, userId })
// [{ taskId, rowVersion, instanceId, recordKey, levelName, isLast, assignedAt, dueAt }]

// Is the user part of any cycle of the record (requester, approver, informed or asked)?
// Useful in canView and when your own API decides who may open the record.
const involved = await workflowRuntime.isParticipant(connection, { formCode, recordKey, userId })
```

Decisions are made only through V2's own API (`POST /api/v1/workflow-v2/tasks/{taskId}/decision` with the task's `rowVersion`), never by your module.

## 5. Who approves: options that often matter for a form

- **Skip this level when there is no such manager** (`optional` on a supervisor approver). A requester at the top of the hierarchy has no manager at that depth. With the option the level is skipped; without it the submission is refused. If every level would be skipped, the submission is refused.
- **Nobody approves their own request at this level** (`excludeRequester` on a level). The requester is left out of the approvers; their direct supervisor stands in when nobody else remains. A delegation or transfer cannot bring the task back to the requester: the decision and the transfer answer 403 `OWN_REQUEST`.
- **Roles limited to business units.** A role assignment can be limited to business units (AAP, PKG, APP) in Security Administration. When the form's data mapping has the business unit as its organization scope, a role approver resolves only to the members whose assignment covers the record's unit. Members without a limit always count, and a record without a scope value matches only them.

## Hub forms (TrainingHub, ExpenseHub, Attendance)

A record that a hub creates but V2 approves is a **hub adapter** in
`server/src/modules/workflow-manager-v2/integration/hubs/`, not a hand-written handler and route:

```js
{
  formCode: 'TRAINING_REQUEST', moduleCode: 'TRAINING_HUB',
  bodySchema,                         // Joi schema of the hub's submit payload
  keyOf: (id) => ({ ID: id }), recordIdOf: (recordKey) => id,
  submit(connection, { employeeNumber, body, startApproval, permissions }) -> id,
  canView(connection, { employeeNumber, recordId, permissions }) -> boolean,
  applyStatus(connection, { employeeNumber, recordId, status, permissions }),
}
```

- Add the adapter to `createHubAdapters()` in `hubs/index.js`. Its V2 handler is registered at
  start-up, and `POST /api/v1/workflow-v2/hubs/{formCode}` serves its submissions: the hub writes
  its record and `startApproval(id)` submits it to V2 on the **same** connection, so both commit or
  roll back together. The route fails closed (409 `APPROVAL_NOT_LIVE`) until the form is live.
- `employeeNumber` is the caller's Fusion person number (the hub maps users by it) and
  `permissions` are the caller's keys in the hub's RBAC module (Security Administration).
- The hub logic comes from the hub's **compiled entry** (`npm run build:workflow` in the hub →
  `apps/api/dist/<entry>.mjs`, loaded by `createHubEntryLoader`). Production refuses to load hub
  TypeScript; outside production a hub without the bundle is loaded through its own tsx.
- In the hub page, `submitToWorkflow({ zamilUrl, formCode, payload })` from
  `@zamil/hub-kit/workflow` does the CSRF bootstrap and the credentialed POST. The hub origin must
  be in the main server's `AUTH_ALLOWED_ORIGINS`.
- The hub keeps its own approval engine for the form only until the form is live in V2 (for
  example `trainingRequestV2IsLive()` in TrainingHub); delete it once the switch is permanent.

## Single-engine rule

A form/event runs on **one** engine. Before **Go live**:
- remove (or bypass with `isLive`) the legacy hard-coded approvers for this form;
- make sure the form is not configured in Workflow Manager V1.

The administrator confirms this when switching the form on. The confirmation is recorded.

## Checklist for the form team

- [ ] Handler registered at start-up; `applyStatus` maps every status the form supports and throws otherwise.
- [ ] Submit endpoint calls `isLive` and then `submit` inside the same transaction as the save, and `sendQueued(result)` after the commit.
- [ ] Resubmit (if supported) sends `eventCode: 'RESUBMIT'`.
- [ ] The form's detail page shows `timeline`.
- [ ] If the handler has `onLevelStarted`, an error in it leaves the record as it was.
- [ ] If the handler has `onInformation`, asking, answering and withdrawing a question each leave the record in the right state.
- [ ] Legacy approval code disabled for this form when it is live.
- [ ] Tested on TEST with the administrator: *Go live*, submit, and the request appears with the right first approver.
