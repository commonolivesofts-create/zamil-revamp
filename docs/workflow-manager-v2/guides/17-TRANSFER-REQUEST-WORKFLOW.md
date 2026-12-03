# Guide 17 — Build the Transfer Request workflow in V2

This guide follows the same five-step setup as [Interview Assessment](12-INTERVIEW-ASSESSMENT-WORKFLOW.md) and [Orientation Training](13-ORIENTATION-TRAINING-WORKFLOW.md), using the legacy Transfer Request form (`TSF`) as evidence. It configures a sequential approval whose first approver is the **new department's head**, not the requester's manager. It does not claim the revamp form is integrated: the current Transfer Requests module has no V2 approval handler or submit hook, so Go live remains a form-team task.

The legacy route contains a hard-coded department-to-person table and mixes the new department with the employee's current department. Do not paste those names into V2. Read section 2 and get HR to confirm the route before building it.

## 1. The setup flow

**Register → Map data → Emails → Workflow → Go live**

The Workflow designer tabs are **Form → Approval → Rules → Emails → Test and publish**. Mapping and workflow can be published independently; neither starts approvals until the form is integrated and Go live is confirmed. Follow Guides [1](01-REGISTER-A-FORM.md), [2](02-MAP-FORM-DATA.md), [4](04-EMAILS-AND-APPROVERS.md), [6](06-SIMULATE-AND-PUBLISH.md), and [8](08-FORM-INTEGRATION.md) for the screen controls referenced below.

## 2. What the legacy system actually does

Source: `C:\xampp\htdocs\zpil_codebase\pmform_codebase\controllers\TransferFlow.php`, `models\transfer_model.php`, `models\Data_model.php`, and this repository's `server/src/modules/hr/transfer-requests`.

| Legacy item | Behavior | Source |
|---|---|---|
| Save | Inserts the request with `STATUS='Draft'` and every approval box set to `Draft`. Current API edit/delete blocks only `Inprocess` and `Approved`. | `transferRequest.repository.js`; `transferRequest.service.js` |
| Submit guard | Refuses `Inprocess`, `Accepted`, or `Approved`; a `Draft`, `REJECTED`, or `APPROVED` record can be submitted. The terminal uppercase values do not match the guard. | `TransferFlow.php::submitWorkflow` |
| Step 1 | The **new** department head. `getApprover(1, $transfer_department)` looks up an exact match in two hard-coded arrays of 11 departments, names, and e-mails; unknown departments fall back to `IT@zamilplastic.com`. | Same; `getApprover` |
| Step 2 | The **current** department head. `getApprover(2, $current_department)` uses the first word of the current department and substring matching over the same hard-coded array. | Same |
| Step 3 | Selected by the **new** department: Sales → the requester (self-approval); Operations → `SAEED, MUHANNAD`; Shared services → `AlSulaim, Bader`. Each branch checks delegation. | Same |
| Steps 4+ | `XX_DIGI_LOOKUP_VALUES` where `LOOKUP_TYPE='XX_TRANSFER_REQUEST'`, reading code `step − 1`. The lookup rows are database data and are not in the legacy source. | `Data_model::fetchApprover` |
| Step count | `last_step = highest lookup code + 1`. The source maps steps 1–5 to `TRANSFER_DEPT_HEAD`, `ADMIN_SIGNATURE`, `PRESIDENT`, `HR_MANAGER`, `GENERAL_MANAGER`; the `VP` column is commented out of the route. | `TransferFlow.php` |
| Approve | Intermediate approval closes only that notification and sends the next mail. Final approval writes `APPROVED` to the header and closes the request. | `TransferFlow.php::workflow` |
| Reject | Any level writes `REJECTED` and notifies the requester. | Same |
| Status written | Submit writes `Inprocess`; terminal writes are uppercase `APPROVED` / `REJECTED`. | `transfer_model::updateRequestStats` |
| Delegation / RFI | Delegation is applied to the next recipient; Request Information blocks decisions while open. Mail carries public Approve/Reject/Forward/Reassign links. | `TransferFlow.php`; shared `Zmailer` |

Defects in the old route that V2 must not copy:

- **Hard-coded people and e-mails.** The 11-department array is source code, not HR master data. A person's name, e-mail, or department move silently breaks routing.
- **Self-approval in the Sales branch.** The requester becomes step 3's approver.
- **Current/new department mix.** Step 1 follows the destination; step 2 follows the employee's existing department. Building every combination as V2 paths is not reasonable; HR must approve one consistent route.
- **Terminal status casing.** The API's update guard checks title-case `Inprocess` / `Approved`, but legacy writes uppercase `APPROVED` / `REJECTED`.
- **More than five steps.** `$col_name` is undefined after step 5, so the approval-column update fails even if the lookup contains more rows.
- **Shared approval column.** `ADMIN_SIGNATURE` is both the "Transferred Department Head Old" workflow cell and a typed IT/HR signature field.
- **Mail-before-commit and public action links.** V2 uses authenticated tasks and transactional status writes.

## 3. Step 1 — Register the form

Open **Workflow Manager V2 → Forms → Register form**. If it is already registered, reuse that entry and its permanent code.

| Field | Suggested value |
|---|---|
| Name | Transfer Request |
| Code | `TRANSFER_REQUEST` (use the existing catalogued code if already registered) |
| Module | Human Resources |
| Business owner | HR / Talent Management |
| Form page | `/hr/talent-management/transfer/:transferId` |
| Event | Submit; add Resubmit only if the form team wires it |

Done when the form appears in Forms and its setup trail can open Data mapping.

## 4. Step 2 — Map the form data

Open the form → **Data mapping**. Use the live Oracle dictionary and the current revamp record source; never enter SQL in the configurator.

### 4.1 Find the record

- Main object: `XXZP.XXZP_TRANSFER_REQUEST` (choose the matching object exposed by the live dictionary).
- Record key: `HEADER_ID`; there is one row per request.
- The request has no repeating lines.
- `T_DEPT` is the **destination** department and is the only reliable key for a destination-based route. `C_DEPT` is the employee's current department.

### 4.2 Link the requester employee

The requester is the authenticated creator (`CREATED_BY`), not the employee being transferred. Legacy also stores `DEPT_MGR_NO` as the creator's employee number, but the route does not follow the creator's manager.

| Link name | Linked from | Table | Match | Required |
|---|---|---|---|---|
| Creator employee | Business record | `XX_DIGI_EMP_MASTER` | `CREATED_BY` = `USER_ID` | No |
| Department manager employee | Business record | `XX_DIGI_EMP_MASTER` | `DEPT_MGR_NO` = `EMPLOYEE_NUMBER` | No |

Mark the linked creator's `EMPLOYEE_NUMBER` as the **Requester (employee number)** role. Keep the `DEPT_MGR_NO` link as a fallback only if real records show `CREATED_BY` is not populated. Do not match on a person's name.

### 4.3 Map repeating rows

None. The 5-row IT matrix belongs to Employee Clearance, not this form.

### 4.4 Select workflow values

Select the values below from the live mapping cards. The business name becomes the field key used in the designer and `{{field.*}}` email placeholders.

| From | Column | Business name / key | Role |
|---|---|---|---|
| Business record | `HEADER_ID` | Request ID / `requestId` | Record reference fallback |
| Business record | `REQUESTED_BY` | Requested by / `requestedBy` | — |
| Business record | `C_EMP_NO` | Employee number / `employeeNumber` | — |
| Business record | `C_EMPLOYEE_NAME` | Employee name / `employeeName` | — |
| Business record | `C_JOB_TITLE` | Current job title / `currentJobTitle` | — |
| Business record | `C_DEPT` | Current department / `currentDepartment` | Path condition only if HR approves the current-department step |
| Business record | `C_SECTION` | Current section / `currentSection` | — |
| Business record | `T_JOB_TITLE` | New job title / `targetJobTitle` | — |
| Business record | `T_DEPT` | New department / `targetDepartment` | **Path condition** for destination-based levels |
| Business record | `T_SECTION` | New section / `targetSection` | — |
| Business record | `T_EFFECTIVE_DATE` | Effective date / `effectiveDate` | — |
| Business record | `T_DIRECT_SUPERIOR_NO` | New superior number / `targetSuperiorNumber` | — |
| Business record | `T_DIRECT_SUPERIOR_NAME` | New superior name / `targetSuperiorName` | — |
| Business record | `T_CHANGE_SALARY` | Salary change / `salaryChange` | — |
| Business record | `T_BUDGET_SALARY` | Budgeted salary / `budgetedSalary` | — |
| Creator employee | `EMPLOYEE_NUMBER` | Requester employee number / `requesterEmployeeNumber` | **Requester** |
| Creator employee | `FULL_NAME` | Requester employee name / `requesterEmployeeName` | — |

Map only the fields the route and e-mails actually use. `targetDepartment` must be exactly the stored department text (for example `Production Department`), because a path condition compares it.

### 4.5 Map statuses and test the mapping

Select header `STATUS`. The current API inserts `Draft` and checks the edit guard by exact value:

| Workflow outcome | Value V2 should store | Label shown by current form | Legacy writes |
|---|---|---|---|
| Draft | `Draft` | Draft | Save writes `Draft` |
| In approval | `Inprocess` | In process | Submit writes `Inprocess` |
| Approved | `Approved` | Approved | Final approval writes `APPROVED` |
| Rejected | `Rejected` | Rejected | Any rejection writes `REJECTED` |

Use title case for the terminal values so the current edit/delete guard (`Inprocess`, `Approved`) recognises them. Do not copy the uppercase terminal writes: they let an approved request be edited again. The form handler must also keep the five legacy approval boxes coherent, or the UI must stop presenting them as live status; V2 task history is the source of truth.

Test a recent request with a real destination department. Confirm the key, employee and requester identities, `targetDepartment`, and status. Then **Save draft**, clear blocking items, and **Publish mapping**.

## 5. Step 3 — Email setup

**Order matters for field-based templates.** The email checker validates `{{field.*}}` against the workflow's saved **Form** tab. If you create these templates before adding the fields in Step 4, you will get “not a field of the submitted workflow” errors even though those columns are in the data mapping. Skip the Emails trail step for now (or make templates using common values only); first create the workflow and save its Form tab with all the fields listed below. Then return here and create the field-based templates. Do not publish templates while those field checks are unresolved.

Create templates under **Email templates → New template**:

| Event | Name | Code | Recipient |
|---|---|---|---|
| Submitted | Transfer Request — submitted | `TR_SUBMITTED` | Requester |
| Task assigned | Transfer Request — task assigned | `TR_TASK_ASSIGNED` | Current approvers |
| Rejected | Transfer Request — rejected | `TR_REJECTED` | Requester |
| Approved | Transfer Request — approved | `TR_APPROVED` | Requester |

Create, preview and publish each template as described in Guide 4. Insert placeholders from the palette so they match this workflow. Common placeholders include `{{form.name}}`, `{{request.reference}}`, `{{requester.name}}`, `{{task.assignee}}`, `{{level.name}}`, `{{action.actor}}`, `{{action.comment}}`, `{{link.task}}`, `{{link.form}}`, and `{{history}}`.

### Submitted — requester

Subject
```
Submitted: {{form.name}} {{request.reference}}
```

Body
```
Hello {{requester.name}},

Your transfer request {{request.reference}} was submitted for approval.

Employee: {{field.employeeName}} ({{field.employeeNumber}})
Current job: {{field.currentJobTitle}}
Current department: {{field.currentDepartment}}
New job: {{field.targetJobTitle}}
New department: {{field.targetDepartment}}
Effective date: {{field.effectiveDate}}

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

A transfer request is waiting for your approval.

Requester: {{requester.name}} ({{requester.number}})
Reference: {{request.reference}}
Employee: {{field.employeeName}} ({{field.employeeNumber}})
Current job: {{field.currentJobTitle}} ({{field.currentDepartment}})
New job: {{field.targetJobTitle}} ({{field.targetDepartment}})
Effective date: {{field.effectiveDate}}
Salary change: {{field.salaryChange}}
Approval level: {{level.name}}
Due: {{task.dueAt}}

Open the task: {{link.task}}
Open the request: {{link.form}}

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

Transfer request {{request.reference}} was rejected.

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

Transfer request {{request.reference}} has been approved.

Approved by: {{action.actor}}
Comment: {{action.comment}}

Employee: {{field.employeeName}} ({{field.employeeNumber}})
New job: {{field.targetJobTitle}}
New department: {{field.targetDepartment}}
Effective date: {{field.effectiveDate}}

View the request: {{link.form}}

Approval history
{{history}}
```

## 6. Step 4 — Create and publish the workflow

Select **Workflows → New workflow**:

- Name: **Transfer Request approval**
- Code: accept the generated code
- Type: **Standard**

### Form tab

1. Bind Transfer Request to **Submit**, scope `*` unless HR has verified an organization scope.
2. Add the mapped fields needed by approvers: `requestedBy`, `employeeName`, `employeeNumber`, `currentJobTitle`, `currentDepartment`, `targetJobTitle`, `targetDepartment`, `targetSection`, `effectiveDate`, `targetSuperiorName`, `salaryChange`.
3. Confirm the workflow **Requester** is the creator employee mapped from `CREATED_BY`.
4. **Save draft now.** The email-template checker needs this saved workflow field contract. If you are using the setup trail, return to **Emails** now, create and publish the templates from Step 3, then return to this workflow's Emails tab.

### Approval tab

The legacy order is: new department head → old department head → director/president by new-department group → up to two lookup recipients. **V2 has no per-level “current department head” lookup**, and branching every new/current department combination would create more than a hundred paths. Do not build that. Get HR to approve one of these routes, then configure it:

| Legacy step | Legacy approver | V2 configuration |
|---|---|---|
| 1 | Head of the **new** department | **Paths** keyed on `targetDepartment`; inside each path use the HR-confirmed named employee. Use **Approver list (lookup)** only if HR maintains a real department-head list. |
| 2 | Head of the **current** department | Reproduce only if HR supplies a maintained current-department-head mapping V2 can read. Otherwise agree a substitute (for example the new department head once, or a fixed HR reviewer) and record the decision. Never guess a person or paste the old PHP arrays. |
| 3 | Sales → requester; Operations → senior operations manager; Shared services → senior shared-services manager | **Paths** on `targetDepartment`. Replace the Sales self-approval with an HR-approved manager or director; do not configure the requester to approve their own transfer. Confirm the current holders of the operations and shared-services roles and use **Named employee** or a maintained **Role**. |
| 4+ | `XX_TRANSFER_REQUEST` lookup codes `step − 1` | Read the actual lookup rows from the environment. If HR confirms they are still the intended approvers, add **Approver list (lookup)** levels with those types and codes. The legacy step count is `highest code + 1`; verify it instead of assuming five. |

Keep **“Skip this level when its approver already approved the previous level”** enabled: the legacy route can repeat a person across department and role steps. Use **Add person to this level** only when approvers must act together; use **Add approval level** for the next sequential step.

**If HR does not confirm steps 2–4**, publish nothing. A five-level route built from guessed names is worse than no route.

### Rules tab

- Allow **Approve**, **Reject**, **Request information**, **Forward**, and **Reassign** as permitted by the form owner and V2 policy.
- Require a comment on Reject. Require question and answer text for Request information.
- Route only on `targetDepartment`, `currentDepartment`, or requester identity where HR has explicitly approved that condition. Never route on a person's display name, salary change, or budget answer.
- Add deadlines/reminders only when HR supplies an SLA; escalation does not approve the request.

### Emails tab

Select the published `TR_SUBMITTED`, `TR_TASK_ASSIGNED`, `TR_REJECTED`, and `TR_APPROVED` templates for their matching events. A missing email does not stop portal tasks, but the right rail warns about missing Task assigned and Information requested templates.

### Test and publish

1. Save draft and resolve all blocking **Checks**.
2. Use **Who would approve?** with a real request for each destination department group. Confirm each level resolves exactly one current employee with an active V2 account.
3. Simulate the approved route, a rejection at every level, and a missing/inactive approver case. The missing case must stop with a visible problem.
4. Confirm the status stays `Inprocess` after intermediate approvals and becomes `Approved` or `Rejected` only at the end.
5. Confirm a Sales-destination request does **not** route to its own requester unless HR explicitly approved that.
6. Publish the workflow version. Publishing alone does not start live approvals.

## 7. Step 5 — Go live (blocked pending form integration)

The current Transfer Requests module has no V2 `formHandlerRegistry` registration or `workflowRuntime.submit` call. A developer must implement the submit integration — and either its own handler or the generic connection with a writable status column — as described in [Guide 8](08-FORM-INTEGRATION.md), preserving the module's edit rules (`Inprocess` / `Approved` locked) and record access. Only then can an administrator:

1. Confirm the form is active and its mapping and workflow are published.
2. Confirm legacy TSF approval is bypassed for this form/event when V2 is live; one form/event must have one active engine.
3. Select **Go live** and confirm.
4. Submit a test request and verify the request, status, first task, terminal outcome, history, and email outbox.

The legacy form shows five approval boxes read from `TRANSFER_DEPT_HEAD`, `ADMIN_SIGNATURE`, `PRESIDENT`, `HR_MANAGER`, and `GENERAL_MANAGER`. V2 does not write them by default. Decide with the form team whether those boxes become read-only legacy display or are populated by the handler; never show two competing sources of approval status. Until the integration is deployed, do not claim the workflow is live or expect the current Submit button to start V2.

## 8. Legacy-to-V2 mapping

| Legacy | V2 |
|---|---|
| `XXPHP_WORKFLOW` rows with `MSG_TYPE=TSF`, `USER_KEY=HEADER_ID` | V2 request, stages, tasks and immutable action history |
| Hard-coded department → head arrays | HR-confirmed named employees, roles, or a maintained lookup |
| Step 1 new department head / step 2 current department head | Destination-based path plus an HR-approved replacement for the current-department rule |
| Sales → requester, Operations → named senior, Shared services → named senior | Destination paths with HR-approved approvers; no self-approval |
| `XX_TRANSFER_REQUEST` lookup codes | Verified **Approver list (lookup)** levels |
| Five approval columns (`TRANSFER_DEPT_HEAD` … `GENERAL_MANAGER`) | V2 task history; legacy columns are display-only or migrated by the handler |
| `STATUS` (`Draft`, `Inprocess`, `APPROVED`, `REJECTED`) | Form handler writes `Draft`, `Inprocess`, `Approved`, `Rejected` |
| Public mail action links and mail-before-commit | Authenticated tasks and transactional status writes |
| Delegation applied by the old mailer | V2 delegation, forwarding and reassignment |

## 9. Common mistakes

- Pasting the legacy department/name/e-mail arrays into V2 instead of getting HR to confirm current approvers.
- Using the employee's current department (`C_DEPT`) as the destination. The new department is `T_DEPT`.
- Building a path for every new/current department combination.
- Routing a Sales transfer back to the requester for self-approval.
- Starting the route from the requester's manager; legacy starts from the destination department.
- Assuming the route has five levels without reading `XX_TRANSFER_REQUEST` in the target environment.
- Writing uppercase `APPROVED` / `REJECTED`, which bypasses the current edit guard.
- Turning on Go live before the module's status handler and submit integration exist.
- Running legacy TSF and V2 for the same Submit event.
