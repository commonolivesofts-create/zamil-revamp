# Guide 13 — Build the Orientation Training workflow in V2

This guide follows the same five-step setup as [Interview Assessment](12-INTERVIEW-ASSESSMENT-WORKFLOW.md), using the legacy New Hire Training flow as evidence. It configures one two-level sequential approval. The revamp module registers the `ORIENTATION_TRAININGS` V2 handler and provides submit/resubmit for Production records. The TEST catalog entry is active and runtime-enabled; its published mapping, published workflow, legacy-engine confirmation and end-to-end TEST acceptance remain unverified.

## 1. The setup flow

**Register → Map data → Emails → Workflow → Go live**

The Workflow designer tabs are **Form → Approval → Rules → Emails → Test and publish**. Mapping and workflow can be published independently; neither starts approvals until the form is integrated and Go live is confirmed. Follow Guides [1](01-REGISTER-A-FORM.md), [2](02-MAP-FORM-DATA.md), [4](04-EMAILS-AND-APPROVERS.md), [6](06-SIMULATE-AND-PUBLISH.md), and [8](08-FORM-INTEGRATION.md) for the screen controls referenced below.

The legacy route always has two sequential steps, so use **No paths**. Do not create separate paths for Shared Services and Production: they are data variants, not different approval rules.

## 2. What the legacy system actually does

Source: `C:\xampp\htdocs\zpil_codebase` and this repository's `docs/testing/orientation-legacy-comparison.md` §8.

| Legacy item | Behavior | Source |
|---|---|---|
| Submit | Starts two steps, initially assigns the direct manager of the form creator, and writes `INPROCESS`. Rejected records can be submitted again. | `controllers/Newhiretrain.php::submitWorkflow` |
| Missing manager | Legacy falls back to a fixed senior manager (SAAD ABDUL HAMEED A AL ESSA). | `models/Data_model.php::direct_manager_from_user_id` |
| Level 2 | Lookup `XX_NHT_WF_REC`, sequence/code `2`; the active employee identity is held in the lookup's Meaning/Description. | `controllers/NHT_Flow.php::workflow`; `models/Data_model.php::getExpenseFlowRec` |
| Step 1 approve | Closes step 1 and assigns step 2; request stays `INPROCESS`. | `controllers/NHT_Flow.php::workflow` |
| Step 2 approve | Sets status `Approved` and notifies requester. Legacy has a defect where the final step task can remain open. | Same |
| Reject | Either level can reject and notify requester. Stored rejection casing varies (`REJECTED` / `Rejected`). | Same |
| Other actions | Legacy exposes Forward, Reassign and Request Information. An open RFI blocks approval decisions. Delegation is applied to new recipients. | `controllers/NHT_Flow.php::workflow`; shared `Zmailer` |

V2 should close all completed tasks correctly and use its authenticated task actions, delegation and RFI rules. Do not reproduce the legacy public action-link pattern, mail-before-commit coupling, open-final-task defect, or fallback manager without HR approval. The form handler and submit/resubmit integration are registered in code; the setup below does not prove the mapping and workflow are published or that the form is ready for live use.

## 3. Step 1 — Register the form

Open **Workflow Manager V2 → Forms → Register form**. If it is already registered, reuse that entry and its permanent code.

| Field | Suggested value |
|---|---|
| Name | Orientation Training |
| Code | `ORIENTATION_TRAININGS` (use the existing catalog entry; do not create a singular duplicate) |
| Module | Human Resources |
| Business owner | HR / Onboarding |
| Form page | `/hr/recruitment/orientation/:scheduleId?flag=N` |
| Event | Submit and Resubmit (the revamp submit action wires both) |

Current revamp creates records in the Production variant (`flag=N`). Legacy Shared Services records use a different table and can have colliding header IDs. This recipe covers the Production records the current form creates. Do not point one mapping at both variants unless the form team first provides a canonical, collision-safe record key and V2 source design for both.

## 4. Step 2 — Map the form data

Open the form → **Data mapping**. Map the Production header and its lines using live Oracle metadata; never enter SQL in the configurator.

### 4.1 Find the record

- Main object: `XXZP.XXZP_NEW_HIRETRAIN_PROD_HDR_T` (legacy table; choose the matching object exposed by the live data dictionary).
- Record key: `HEADER_ID` (one schedule header).
- Optional organization scope: map the verified division/organization field only if HR needs workflows scoped by organization. Do not use the Shared/Production `flag` as an approval condition.

### 4.2 Link the requester employee

The submitter is the record creator, not the new hire. Keep the creator link for records whose `CREATED_BY` matches the legacy employee-master user ID:

| Link name | Linked from | Table | Match | Required |
|---|---|---|---|---|
| Creator employee | Business record | `XX_DIGI_EMP_MASTER` | `CREATED_BY` = `USER_ID` | No |

Use **Advanced** mapping mode if required for the link. Mark the linked employee's `EMPLOYEE_NUMBER` as the **Requester (employee number)** role. Orientation records can contain different creator ID formats: legacy records use the employee-master `USER_ID`, while current form records may store the creator's employee number or application user ID. V2 resolves the saved `CREATED_BY` value against those identity sources and requires one current employee match. A missing legacy link alone does not block routing; an unknown or ambiguous creator still blocks submission. Do not match on a person's name.

### 4.3 Map repeating schedule rows

Add `XXZP.XXZP_NEW_HIRETRA_PROD_LINES_T` as repeating rows, linked by header `HEADER_ID` = line `HEADER_ID`. Use `DEP_LINE_ID` as the row key when the mapping screen requires one. Include schedule details in task/email only if needed.

### 4.4 Select workflow values

Select the values below from the live mapping cards. The business name becomes the field key used in the designer and `{{field.*}}` email placeholders.

| From | Column | Business name / key | Role |
|---|---|---|---|
| Business record | `EMPLOYEE_NAME` | Employee name / `employeeName` | — |
| Business record | `EMPLOYEE_NUMBER` | Employee number / `employeeNumber` | — |
| Business record | `DIVISION` | Section / `section` | Division only if it is the correct V2 organization scope |
| Business record | `ATTRIBUTE5` | Reference / `reference` | Record reference |
| Business record | `ORIENTATION_DURATION_FROM` | Orientation from / `orientationFrom` | — |
| Business record | `ORIENTATION_DURATION_TO` | Orientation to / `orientationTo` | — |
| Business record | `STARTING_DATE` | Employee start date / `startingDate` | — |
| Business record | `ORIENTATION_SCHEDULE_BY` | Scheduled by / `scheduledBy` | — |
| Creator employee | `EMPLOYEE_NUMBER` | Requester employee number / `requesterEmployeeNumber` | **Requester** |
| Creator employee | `FULL_NAME` | Requester employee name / `requesterEmployeeName` | — |
| Line rows | `DEPARTMENT`, `DEPARTMENT_HEAD`, `ORIENTATION_PERIOD`, `TIME_FROM`, `TIME_TO`, `REMARKS`, `FROM_DATE`, `TO_DATE`, `ORIENTATION_DAYS` | Schedule detail fields | — |

Only add the fields the workflow and emails will actually use. `EMPLOYEE_NAME` is the person being oriented; it is not the requester role.

### 4.5 Map statuses and test the mapping

Select header `STATUS`. **Stored values and labels shown in the form are different.** The current Orientation form normalizes status for display, and these labels match the legacy list labels:

| Workflow outcome | Value V2 should store | Label shown by current Orientation form | Legacy writes |
|---|---|---|---|
| Draft | `Draft` | Draft | Save writes `Draft` |
| In approval | `INPROCESS` | Inprocess | Submit writes `INPROCESS` |
| Approved | `Approved` | Approved | Final approval writes `Approved` |
| Rejected | `Rejected` | Rejected | Level 1 writes `REJECTED`; level 2 writes `Rejected` |

These stored values are supported by the current status reader: it treats `INPROCESS` case-insensitively and normalizes both rejection spellings to the displayed `Rejected` label. The registered V2 handler writes `INPROCESS`, `Approved`, or `Rejected`; `RETURNED` and `CANCELLED` return the header to `Draft`, matching the editable legacy lifecycle. The form calls V2 only for Production records so independently numbered Shared Services IDs cannot collide.

Test a recent Production record. Confirm `HEADER_ID`, reference, employee details, creator employee, and line rows. Then **Save draft**, clear blocking items, and **Publish mapping**. Shared Services records are out of scope for this mapping until separately resolved.

## 5. Step 3 — Email setup

**Order matters for field-based templates.** The email checker validates `{{field.*}}` against the workflow's saved **Form** tab. If you create these templates before adding the fields in Step 4, you will get “not a field of the submitted workflow” errors even though those columns are in the data mapping. Skip the Emails trail step for now (or make templates using common values only); first create the workflow and save its Form tab with all the fields listed below. Then return here and create the field-based templates. Do not publish templates while those field checks are unresolved.

Create templates under **Email templates → New template**, using the exact workflow field keys above. Suggested templates:

| Event | Name | Code | Recipient |
|---|---|---|---|
| Submitted | Orientation Training — submitted | `OT_SUBMITTED` | Requester |
| Task assigned | Orientation Training — task assigned | `OT_TASK_ASSIGNED` | Current approvers |
| Rejected | Orientation Training — rejected | `OT_REJECTED` | Requester |
| Approved | Orientation Training — approved | `OT_APPROVED` | Requester |

Create, preview and publish each template as described in Guide 4. Use the **Insert a value** palette so the placeholders match this workflow. Common placeholders include `{{form.name}}`, `{{request.reference}}`, `{{requester.name}}`, `{{task.assignee}}`, `{{level.name}}`, `{{action.actor}}`, `{{action.comment}}`, `{{link.task}}`, `{{link.form}}`, and `{{history}}`.

### Submitted — requester

Subject

```
Submitted: {{form.name}} {{request.reference}}
```

Body

```
Hello {{requester.name}},

Your orientation training schedule {{request.reference}} was submitted for approval.

Employee: {{field.employeeName}} ({{field.employeeNumber}})
Division: {{field.section}}
Orientation: {{field.orientationFrom}} to {{field.orientationTo}}
Employee start date: {{field.startingDate}}

View the request: {{link.form}}

Approval history
{{history}}
```

### Task assigned — current approvers

Subject

```
Action needed: {{form.name}} {{request.reference}} — {{level.name}}
```

Body

```
Hello {{task.assignee}},

An orientation training schedule is waiting for your approval.

Requester: {{requester.name}} ({{requester.number}})
Reference: {{request.reference}}
Employee: {{field.employeeName}} ({{field.employeeNumber}})
Division: {{field.section}}
Orientation: {{field.orientationFrom}} to {{field.orientationTo}}
Approval level: {{level.name}}
Due: {{task.dueAt}}

Open the task: {{link.task}}
Open the form: {{link.form}}

Approval history
{{history}}
```

### Rejected — requester

Subject

```
Rejected: {{form.name}} {{request.reference}}
```

Body

```
Hello {{requester.name}},

Orientation training schedule {{request.reference}} was rejected.

Rejected by: {{action.actor}}
Reason: {{action.comment}}

View the request: {{link.form}}

Approval history
{{history}}
```

### Approved — requester

Subject

```
Approved: {{form.name}} {{request.reference}}
```

Body

```
Hello {{requester.name}},

Orientation training schedule {{request.reference}} has been approved.

Approved by: {{action.actor}}
Comment: {{action.comment}}

View the request: {{link.form}}

Approval history
{{history}}
```

## 6. Step 4 — Create and publish the workflow

Select **Workflows → New workflow** and create:

- Name: **Orientation Training approval**
- Code: accept the generated code
- Type: **Standard**

### Form tab

1. Bind Orientation Training to **Submit**, scope `*` unless HR has verified an organization scope.
2. Add the mapped fields needed by approvers: `employeeName`, `employeeNumber`, `reference`, `section`, `orientationFrom`, `orientationTo`, and `startingDate`.
3. Confirm the workflow's **Requester** comes from the linked creator employee's `EMPLOYEE_NUMBER`.
4. **Save draft now.** The email-template checker needs this saved workflow field contract. If you are using the setup trail, return to **Emails** now, create and publish the templates from Step 3, then return to this workflow's Emails tab.

### Approval tab

Choose **No paths** and add exactly two sequential levels:

| Level | Name | Approver |
|---|---|---|
| 1 | Creator's direct manager | **Supervisor chain**, starting from the mapped Requester |
| 2 | Orientation approver | **Approver list (lookup)** with lookup type `XX_NHT_WF_REC` and lookup code `2` |

**Whom exactly?** The legacy code reads `MEANING` and `DESCRIPTION` from `XX_DIGI_LOOKUP_VALUES` where `LOOKUP_TYPE = 'XX_NHT_WF_REC'` and `LOOKUP_CODE = 2`. `MEANING` is the configured approver name/role and `DESCRIPTION` is its email address. Those lookup values are database data and are not included in the old project source, so this guide cannot name the actual person. Ask the Oracle/HR owner to provide that row from the environment you are configuring.

On level 2 in the Approval tab, select **Add person to this level**, choose **Approver list (lookup)**, and set these fields:

| Field | Value |
|---|---|
| Lookup type | `XX_NHT_WF_REC` |
| Lookup code | `2` |

This matches the legacy lookup row in `XX_DIGI_LOOKUP_VALUES` using `LOOKUP_TYPE = 'XX_NHT_WF_REC'` and `LOOKUP_CODE = 2`. Leave Lookup code blank only when every active row in the type is intended. Select **Check live approver** to read the current lookup and employee/account data directly from the database; this check works before saving the draft. V2 resolves Meaning as an employee number or Description as an exact employee email. Confirm the displayed person is the intended approver and has an active V2 account. If no person is found, the match is ambiguous, or the account is inactive, ask HR to correct the lookup or approve a different V2 approver. Do not guess or publish.

The legacy missing-manager fallback is SAAD ABDUL HAMEED A AL ESSA; V2 should report a missing manager unless HR explicitly approves and configures a fallback. This fallback is for a missing **level-1 manager**; it is not the level-2 lookup approver.

Keep duplicate-person skipping enabled if available. Add approvers with **Add person to this level** only when they must approve together; use **Add approval level** for the second sequential step.

### Rules tab

- Allow **Approve**, **Reject**, **Request information**, **Forward**, and **Reassign** as permitted by the form owner and V2 policy.
- Require a comment on Reject. Require question and answer text for Request information.
- No conditions or paths. Add deadlines/reminders only when HR supplies an SLA; escalation does not approve the request.

### Emails tab

Select the published `OT_SUBMITTED`, `OT_TASK_ASSIGNED`, `OT_REJECTED`, and `OT_APPROVED` templates for their matching events. A missing email does not stop portal tasks, but the right rail warns about missing Task assigned and Information requested templates.

### Test and publish

1. Save draft and resolve all blocking **Checks**.
2. Use **Who would approve?** with a real Production record. Confirm level 1 resolves the creator's manager, level 2 the verified sequence-2 person, and requester data points to the creator.
3. Check a missing-manager case; it must stop with a problem unless HR approved a configured fallback.
4. Publish the workflow version. Publishing alone does not start live approvals.

## 7. Step 5 — Go live (pending configuration and TEST acceptance)

The form integration is present. TEST currently reports the catalog entry as active and runtime-enabled, but this alone does not establish a working approval path. An administrator can switch it on only after:

1. Confirm the form is active and its mapping and workflow are published.
2. Confirm legacy NHT approval is bypassed for this form/event when V2 is live; one form/event must have one active engine.
3. Select **Go live** and confirm.
4. Submit a TEST record and verify the request, status, first task, terminal outcome, history, and email outbox. Confirm that a user with `WORKFLOW_MANAGER_V2.RECOVERY:MANAGE` can reassign an open task to themselves and decide it under the task's configured actions, or reassign it to another approver.

The code integration does not prove that the form is configured or live. Do not claim the workflow is live until these checks pass.

## 8. Legacy-to-V2 mapping

| Legacy | V2 |
|---|---|
| `XXPHP_WORKFLOW` rows with `MSG_TYPE=NHTF` | V2 request, stages, tasks and immutable action history |
| Creator `CREATED_BY` → creator employee | Mapped Requester employee number → Supervisor chain |
| `XX_NHT_WF_REC` code 2 | Verified named employee or approved role at level 2 |
| Header `STATUS` values | Form handler maps V2 `IN_PROCESS`, `APPROVED`, `REJECTED` outcomes to verified stored values |
| Shared vs Production `flag` | Record-source distinction; not an approval path |
| Session schedule rows | Form details; not separate approval steps |

## 9. Common mistakes

- Registering the Employment Offer as a workflow: it has no legacy approval flow; see Guide 11.
- Using the new hire as the workflow requester. Legacy routes from the form creator.
- Mapping both Orientation header variants to one `HEADER_ID` key; IDs can collide.
- Guessing the sequence-2 identity or silently using the legacy missing-manager fallback.
- Treating training sessions or the employee's start date as approval stages.
- Turning on Go live before the module's status handler, submit integration and TEST acceptance are confirmed.
- Running legacy NHT and V2 for the same Submit event.
