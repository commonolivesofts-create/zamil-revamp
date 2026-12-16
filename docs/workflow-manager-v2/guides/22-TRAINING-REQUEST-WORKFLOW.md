# Guide 22 — Training Request mapping and approval workflow

Use this guide for the Training Hub **Training Request** form (`TRAINING_REQUEST`). It is separate from **Orientation Training** / `ORIENTATION_TRAININGS` in [Guide 13](13-ORIENTATION-TRAINING-WORKFLOW.md).

This setup moves the existing Training Hub approval route—**the trainee’s direct manager → a Training Hub HR Lead**—into Workflow Manager V2. It does not add approvers or a new route. The V2 form integration exists in this branch, but the mapping and workflow have not been created in the database.

## Before setup

- Work in the intended **TEST** Workflow Manager V2 instance.
- Confirm the server version running there includes the `TRAINING_REQUEST` hub adapter (`server/src/modules/workflow-manager-v2/integration/hubs/trainingRequest.adapter.js`, served at `POST /api/v1/workflow-v2/hubs/TRAINING_REQUEST`), and that Training Hub was built with `npm run build` (which also runs `npm run build:workflow` and writes `traininghub/apps/api/dist/workflow-v2.mjs`; the main server refuses to load hub TypeScript in production). Do not enable runtime while only this branch is available locally.
- In **Workflow Manager V2 → Forms**, search for `TRAINING_REQUEST`. Reuse that form if it exists; do not create a duplicate code. Earlier inspection found no entry, but check the current TEST state.
- Use **Forms → lookups → modules** to choose the module code that is actually registered for Training Hub. Do not invent a module code. If none exists, stop and ask the application administrator to register the module.
- Confirm the Training Hub HR Lead role has active members in TEST (Security Administration → User roles; `server/database-changes/20261216_traininghub_roles` copies the former hub assignments). The V2 role is `TRAINING_HUB_HR_LEAD`, displayed as **Training Hub HR Lead**. Do not substitute the general `HR_LEAD` role or named people.
- Confirm the TEST mapping dictionary exposes `TH_REQUESTS`, `TH_EMPLOYEES`, and `TH_SESSIONS`. If any object or required column is missing, stop and have the database owner check the schema grants; do not substitute the local approval tables.

The source model is in [`traininghub/db/schema.sql`](../../../traininghub/db/schema.sql). Request submission and approval behavior is in [`requests.ts`](../../../traininghub/apps/api/src/domain/requests.ts), [`workflow.ts`](../../../traininghub/apps/api/src/domain/workflow.ts), and [`workflow-v2.ts`](../../../traininghub/apps/api/src/domain/workflow-v2.ts).

## 1. Register the form if it is missing

Open **Workflow Manager V2 → Forms → Register form** and use:

| Field | Value |
|---|---|
| Form code | `TRAINING_REQUEST` |
| Form name | `Training Request` |
| Module | Choose the existing Training Hub module from the lookup |
| Business owner | Confirm the accountable Training Hub / HR owner |
| Form page | `/requests/:id` only if Workflow Manager’s form links open on the Training Hub web origin; otherwise use the deployed route supported by the configured link base |
| Events | **Submit** only |

Training Hub creates a new request row for a new submission. The current V2 integration does not declare a `RESUBMIT` event. The detail path is confirmed in [`App.tsx`](../../../traininghub/apps/web/src/App.tsx); the route must be tested from the actual V2 link because the setup field accepts a path, not a full URL.

## 2. Create the data mapping

Open the form → **Data mapping** → **New mapping**. Use **Advanced** mode because the mapping has two related records. Pick objects and columns from the live dictionary; do not type SQL.

### Main record and key

| Setting | Value |
|---|---|
| Main object | `TH_REQUESTS` |
| Record key | `ID` |
| Key attestation | Off — `ID` is the table primary key |
| Organization scope | None |

Do not use `REQUEST_NO` as the key: the V2 handler expects the numeric request `ID` in `recordKey.ID`.

### Related records

Add these required lookups:

| Lookup ID | Label | Parent | Object | Join | Required |
|---|---|---|---|---|---|
| `trainee` | Trainee | `main` | `TH_EMPLOYEES` | `main.PERSON_ID` = `trainee.PERSON_ID` | Yes |
| `session` | Training session | `main` | `TH_SESSIONS` | `main.SESSION_ID` = `session.ID` | Yes |

The `PERSON_ID` in `TH_REQUESTS` identifies the trainee. `CREATED_BY` identifies the user who submitted or nominated the trainee; it is not the person whose manager approves. V2 records the authenticated submitter separately.

### Workflow fields

Add these fields. Keep the business keys as written so they are easy to link in the workflow designer.

| Source | Column | Field key | Label | Type | Role |
|---|---|---|---|---|---|
| `trainee` | `PERSON_NUMBER` | `requester` | Trainee employee number | String | **Requester** |
| `trainee` | `FULL_NAME` | `traineeName` | Trainee name | String | — |
| `main` | `REQUEST_NO` | `requestNumber` | Training request number | String | **Record reference** |
| `main` | `CREATED_AT` | `requestDate` | Submitted date | Date | Request date |
| `main` | `REASON` | `reason` | Business reason | String | — |
| `session` | `TITLE` | `sessionTitle` | Training session | String | **Title** |
| `session` | `SESSION_TYPE` | `sessionType` | Session type | String | — |
| `session` | `START_DATE` | `sessionStartDate` | Session start date | Date | — |
| `session` | `END_DATE` | `sessionEndDate` | Session end date | Date | — |
| `session` | `PROVIDER` | `provider` | Provider | String | — |
| `session` | `LOCATION` | `location` | Location | String | — |
| `session` | `DELIVERY_MODE` | `deliveryMode` | Delivery mode | String | — |

The `requester` role must contain the **trainee’s** employee number. The first approver is resolved from that employee’s manager chain. Do not assign the role to `CREATED_BY` or the submitter’s employee number.

### Status values

Use `main.STATUS_CODE` and the exact stored values below. These values are defined by the Training Hub request flow and its V2 status handler.

| V2 outcome | Stored value |
|---|---|
| Draft | Leave blank — Training Hub creates and submits the row in one transaction |
| In process | `PENDING` |
| Approved | `APPROVED` |
| Rejected | `REJECTED` |
| Returned | Leave blank — Return is not supported by this form integration |
| Cancelled | `WITHDRAWN` |

When capacity is full, the Training Hub handler can finish a successful V2 approval as `WAITLISTED` instead of `APPROVED`. That is the form’s seat/waitlist outcome, not a different V2 approval decision; this mapping has only one stored value for **Approved**, so do not map `WAITLISTED` as a second Approved value. A preview of a waitlisted record may show an unmapped-status warning.

Select **Save draft**, resolve every blocking finding, then preview a real request using its `ID`. Confirm the trainee, session, reason, request number, and status values are correct. Then select **Publish mapping**.

## 3. Create the workflow

From the published mapping choose **Next: design the workflow**, or open **Workflows → New workflow**.

| Setting | Value |
|---|---|
| Name | `Training Request approval` |
| Type | Standard |
| Form | `TRAINING_REQUEST` |
| Event | Submit |
| Scope | All organizations (`*`); do not add a division rule without an existing Training Hub requirement |

### Form fields

Add the mapped fields used in the approval and task details. The `requester` field must keep the Requester role. At minimum add `requester`, `traineeName`, `requestNumber`, `requestDate`, `reason`, `sessionTitle`, `sessionType`, `sessionStartDate`, and `sessionEndDate`. Link each workflow field to its same-key mapping field.

### Approval route

Choose **No paths** and configure two sequential levels:

| Level | Name | Approver | Settings |
|---|---|---|---|
| 1 | Direct manager | Supervisor chain → **Direct supervisor** of `requester` | One approver; **Approve**, **Reject**, **Forward**. Require a comment for Reject and Forward. |
| 2 | Training Hub HR Lead | Role → **Training Hub HR Lead** (`TRAINING_HUB_HR_LEAD`) | **ANY** — one active HR Lead can decide. **Turn off “Skip if same as previous.”** Allow Approve, Reject, Forward; require a comment for Reject and Forward. |

Keep the second step even if the same person is both the manager and an HR Lead. The current Training Hub flow treats these as two approval steps and does not skip the role step when its member also managed the trainee. V2’s default duplicate-skip option would change that behavior.

Do not add a fixed-manager fallback. Training Hub blocks submission when the trainee has no active direct manager. Do not enable **Return**: the form handler does not support the `RETURNED` outcome. The current Training Hub decision flow supports approve, reject, and forward; do not add Request Information unless the form owner approves that behavior.

### Emails

Active global templates are used by default. If Training Hub needs its own copy, save the workflow Form fields first, then create, preview, and publish these templates under **Email templates**. Check that each suggested code is unused before creating it; template codes cannot be changed after publication.

| Event | Suggested name | Suggested code | To |
|---|---|---|---|
| `SUBMITTED` | Training request — submitted | `TH_REQ_SUBMITTED` | Requester |
| `TASK_ASSIGNED` | Training request — task assigned | `TH_REQ_TASK_ASSIGNED` | Current approvers |
| `APPROVED` | Training request — approved | `TH_REQ_APPROVED` | Requester |
| `REJECTED` | Training request — rejected | `TH_REQ_REJECTED` | Requester |

Use the following copy. Insert placeholders through the template editor’s **Insert a value** picker and verify the subject/body against the selected event before publishing.

#### Submitted — requester (`SUBMITTED`)

**Subject**

```text
Training request submitted: {{request.reference}}
```

**Body**

```text
Hello {{requester.name}},

Your training request {{request.reference}} has been submitted for approval.

Training session: {{field.sessionTitle}}
Dates: {{field.sessionStartDate}} to {{field.sessionEndDate}}
Reason: {{field.reason}}

View the request: {{link.form}}

{{wf.timeline}}
```

#### Task assigned — current approver(s) (`TASK_ASSIGNED`)

**Subject**

```text
Approval needed: Training request {{request.reference}} — {{level.name}}
```

**Body**

```text
Hello {{task.assignee}},

Training request {{request.reference}} is waiting for your decision at {{level.name}}.

Trainee: {{requester.name}} ({{requester.number}})
Training session: {{field.sessionTitle}}
Dates: {{field.sessionStartDate}} to {{field.sessionEndDate}}
Reason: {{field.reason}}

Open your task: {{link.task}}
Open the request: {{link.form}}

{{wf.timeline}}
```

#### Approved — requester (`APPROVED`)

**Subject**

```text
Training request approved: {{request.reference}}
```

**Body**

```text
Hello {{requester.name}},

Training request {{request.reference}} for {{field.sessionTitle}} has completed approval.

Approved by: {{action.actor}}
Comment: {{action.comment}}

Training Hub will confirm a seat or place the approved request on the waitlist according to session capacity.

View the request: {{link.form}}

{{wf.timeline}}
```

#### Rejected — requester (`REJECTED`)

**Subject**

```text
Training request rejected: {{request.reference}}
```

**Body**

```text
Hello {{requester.name}},

Training request {{request.reference}} for {{field.sessionTitle}} was rejected.

Rejected by: {{action.actor}}
Reason: {{action.comment}}

View the request: {{link.form}}

{{wf.timeline}}
```

The V2 requester is the **trainee**; the authenticated submitter may instead be a manager or HR nominating that trainee. The Training Hub integration sends in-app notifications to the trainee and, for final outcomes, the creator when they differ. The template recipient contexts do not include a separate submitter recipient. If the owner requires submitter email copies, resolve that as an integration/email-recipient requirement before Go live; do not assume `ACTOR` means the submitter on approval or rejection events.

Leave both Arabic subject and body empty if English-only templates are acceptable. If Arabic is required, enter both Arabic fields for each template.

## 4. Check, simulate, and publish

1. Save the workflow draft and clear all blocking **Checks**.
2. Confirm the **Training Hub HR Lead** role is available and has active members. The V2 resolver derives these members from active Training Hub `HR_LEAD` assignments that also have active Zamil accounts. If the role is missing or empty, stop; do not replace it with named approvers.
3. Simulate a real Training Request. Confirm level 1 is the trainee’s current direct manager and level 2 resolves to the active Training Hub HR Lead group.
4. Simulate a case where the same employee is both manager and HR Lead. Confirm both levels remain in the route.
5. Simulate a trainee with no current manager. The submission must stop with a manager-resolution error; it must not route to a guessed fallback.
6. Review task emails and form links, then publish the workflow when **Checks** are ready.

## 5. Keep Go live off until cutover is ready

Publishing the mapping and workflow does not enable V2 execution. Do not enable runtime until all of these are true:

- The Training Request handler and Training Hub submit adapter have been deployed to the same TEST environment as this configuration.
- Opening `/requests/:id` from the V2 portal/email reaches the correct Training Hub request page.
- Existing requests already using `TH_APPROVAL_STEPS` have completed or have an approved handling plan; V2 must not strand or double-route them.
- The form owner confirms the V2 route and recipients, and the runtime admin confirms there is no competing workflow engine for new Training Request submissions.

The `TRAINING_REQUEST` integration is designed to submit through V2 in the same Oracle transaction as the Training Hub request and to apply the final seat, waitlist, rejection, or withdrawal result through its form handler. Once Go live is explicitly approved, switch it on once and verify one controlled TEST submission end to end before using it broadly.

## Source behavior checked

- Training Hub’s default route is Direct Manager → HR Lead; role-level decisions can be made by an active member of that role.
- The manager is the trainee’s manager, not necessarily the authenticated submitter’s manager.
- Missing/inactive trainee manager blocks V2 submission; there is no fallback approver in the V2 adapter.
- Final approval may seat the trainee or place them on the waitlist depending on session capacity.
- The V2 adapter handles `IN_PROCESS`, `APPROVED`, `REJECTED`, `CANCELLED`, and `WITHDRAWN`; it does not handle `RETURNED`.
