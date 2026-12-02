# Guide 20 — Build the Employee Clearance workflow in V2

This guide follows the same five-step setup as [Interview Assessment](12-INTERVIEW-ASSESSMENT-WORKFLOW.md) and [Orientation Training](13-ORIENTATION-TRAINING-WORKFLOW.md), using the legacy Employee Clearance form (`EMCF`) as evidence. It configures the department manager and the section sign-off list in parallel, followed by a final HR approver. It does not claim the revamp form is integrated: the current Employee Clearance module has no V2 approval handler or submit hook, so Go live remains a form-team task.

The legacy flow e-mails every recipient at once and lets a named HR approver close the whole request. V2 levels complete only when **all** their approvers decide. Read section 2 and agree the difference with HR before publishing.

## 1. The setup flow

**Register → Map data → Emails → Workflow → Go live**

The Workflow designer tabs are **Form → Approval → Rules → Emails → Test and publish**. Mapping and workflow can be published independently; neither starts approvals until the form is integrated and Go live is confirmed. Follow Guides [1](01-REGISTER-A-FORM.md), [2](02-MAP-FORM-DATA.md), [4](04-EMAILS-AND-APPROVERS.md), [6](06-SIMULATE-AND-PUBLISH.md), and [8](08-FORM-INTEGRATION.md) for the screen controls referenced below.

## 2. What the legacy system actually does

Source: `C:\xampp\htdocs\zpil_codebase\controllers\Empclearance.php`, `controllers\EMP_CLSFlow.php`, `models\Empclearance_model.php`, and this repository's `server/src/modules/hr/employee-clearance`.

| Legacy item | Behavior | Source |
|---|---|---|
| Save | Inserts the header, five IT access rows, and five section rows with `STATUS='Draft'`; also inserts a `XXZP_EMCLFOR_WORK` row with `REQ_STATUS='Draft'`. | `employee_clearance_repository.js`; `Empclearance_model` |
| Submit guard | Refuses when the work row is `Inprocess` or `Accepted`; a `Draft` or `Rejected` clearance can be submitted. | `Empclearance::submitWorkflow`; `check_request_is_inprocess` |
| Recipients | **All at once**: the subject employee's direct manager plus every row in `XXZP_CLEARANCE_FORM_LOOKUP`. One workflow notification is created per recipient; everyone is e-mailed immediately. | `Empclearance_model::getAllReceiversAtOnce` |
| Direct manager | A synthetic row with meaning `DIRECT MANAGER`, e-mail resolved from the subject employee's `SUPERVISOR_NAME`. | Same |
| Lookup rows | `XX_DIGI_LOOKUP_VALUES` where `LOOKUP_TYPE='XXZP_CLEARANCE_FORM_LOOKUP'`; Meaning is an employee number, Description the display name. Rows are database data, not source. | Same |
| Step count | Every notification is created with `NUMBER_OF_STEPS=9` and `CURRENT_STEP=i+1`, even when the lookup has fewer rows. | `Empclearance::submitWorkflow` |
| Section sign-offs | Each recipient closes their own notification. The header is **not** completed by a normal section approval. | `EMP_CLSFlow::workflow` |
| Final approval | When `Futun Mohammed Alharbi` approves, the header is written `Approved`, the notification is closed, and the requester is mailed. The name is hard-coded in the controller. | Same |
| Reject | Any rejection writes `Rejected` to the header and notifies the requester. The active branch does not update the work row. | Same; `updateRequestStatus` |
| Computer recipient | If `COM_REC` is neither `IT` nor `No Computer` and the computer flag is `0`, the next step goes to that named person and the step count is increased. | `EMP_CLSFlow::workflow` |
| Status values | Submit writes `Inprocess`; terminal branches write `Approved` or `Accepted`, and `Rejected`. Production data therefore contains both `Approved` and `Accepted`. | `Empclearance::submitWorkflow`; `EMP_CLSFlow` |
| Delegation / RFI | Delegation is looked up and then discarded; an open Request Information blocks decisions. Mail contains public action links. | `Empclearance::submitWorkflow`; `EMP_CLSFlow` |

Defects and traps:

- **Parallel mail, one closer.** Every section approver receives the request simultaneously, but only the named HR approver's approval closes the header. Normal approvals only close their own notification.
- **Hard-coded final approver.** `Futun Mohammed Alharbi` and the eight names in `checkWfApprovals()` are source literals, not HR master data.
- **Step count does not match recipients.** `NUMBER_OF_STEPS=9` is fixed; the actual notification steps are `i+1`. The controller also increments `last_step` for the computer-recipient detour.
- **Free-text computer recipient.** `COM_REC` is a person's name or the pseudo-values `IT` / `No Computer`; it is not an employee number.
- **Two sources of status.** The header `STATUS` and `XXZP_EMCLFOR_WORK.REQ_STATUS` are updated by different branches and can disagree.
- **`Accepted` vs `Approved`.** Both exist in production; the revamp UI displays `Accepted` as `Approved`.
- **Shared approval column.** `ADMIN_SIGNATURE` is the typed IT/HR signature and the "Transferred Department Head Old" workflow cell.
- **Delegation discarded.** The delegate lookup result is overwritten.
- **Mail-before-commit and public action links.** V2 uses authenticated tasks and transactional status writes.

## 3. Step 1 — Register the form

Open **Workflow Manager V2 → Forms → Register form**. If it is already registered, reuse that entry and its permanent code.

| Field | Suggested value |
|---|---|
| Name | Employee Clearance |
| Code | `EMPLOYEE_CLEARANCE` (use the existing catalogued code if already registered) |
| Module | Human Resources |
| Business owner | HR / Employee Services |
| Form page | `/hr/talent-management/clearance/:clearanceId` |
| Event | Submit; add Resubmit if the form team wires re-submission of rejected clearances |

Done when the form appears in Forms and its setup trail can open Data mapping.

## 4. Step 2 — Map the form data

Open the form → **Data mapping**. Use the live Oracle dictionary and the current revamp record source; never enter SQL in the configurator.

### 4.1 Find the record

- Main object: `XXZP.XX_CLEARANCE_HEADER` (choose the matching object exposed by the live dictionary).
- Record key: `HEADER_ID`.
- `REFERENCE_NO` is the human reference (`{DIVISION}/{yy}/{NNN}`).
- The request spans `XX_CLEARANCE_IT` (five fixed IT access rows) and five one-row section tables: `XX_CLEARANCE_EMPLOYEES`, `XX_CLEARANCE_QUALITY`, `XX_CLEARANCE_WH`, `XX_CLEARANCE_ACCOUNTS`, `XX_CLEARANCE_ADMIN`. These are form detail, not separate approval levels.
- `XXZP_EMCLFOR_WORK.FORM_ID` joins the work row to `HEADER_ID`; it is a status mirror, not a second record key.

### 4.2 Link the requester employee

The requester is the authenticated creator (`CREATED_BY`). The **approval route follows the subject employee** (`EMP_NO`), whose manager receives the first task.

| Link name | Linked from | Table | Match | Required |
|---|---|---|---|---|
| Creator employee | Business record | `XX_DIGI_EMP_MASTER` | `CREATED_BY` = `USER_ID` | No |
| Subject employee | Business record | `XX_DIGI_EMP_MASTER` | `EMP_NO` = `EMPLOYEE_NUMBER` | Yes |
| Department manager employee | Business record | `XX_DIGI_EMP_MASTER` | `DEPMGR_NO` = `EMPLOYEE_NUMBER` | No |

Mark the creator's `EMPLOYEE_NUMBER` as the **Requester (employee number)** role. Mark the subject's `EMPLOYEE_NUMBER` as the normal field `empNo`, used by the supervisor resolver. The `DEP_MGR` / `DEPMGR_NO` columns are the manager selected on the form; do not use them as a second routing source unless HR confirms they are authoritative.

### 4.3 Map repeating rows

The five IT rows and the five section rows are detail; no approval decision is stored there. Map a count or a summary only if approvers need it in the task. Never use `LINE_ID` as the record key; it is allocated globally in the legacy schema.

### 4.4 Select workflow values

Select the values below from the live mapping cards. The business name becomes the field key used in the designer and `{{field.*}}` email placeholders.

| From | Column | Business name / key | Role |
|---|---|---|---|
| Business record | `HEADER_ID` | Clearance ID / `clearanceId` | Record reference fallback |
| Business record | `REFERENCE_NO` | Reference / `reference` | Record reference |
| Business record | `EMP_NO` | Employee number / `empNo` | **Supervisor-chain starting field** |
| Business record | `EMP_NAME` | Employee name / `employeeName` | — |
| Business record | `JOB_TITLE` | Job title / `jobTitle` | — |
| Business record | `DEPARTMENT` | Department / `department` | — |
| Business record | `ATTRIBUTE1` | Division / `division` | — |
| Business record | `ATTRIBUTE3` | Purpose / `purpose` | — |
| Business record | `CONTACT` | Contact / `contact` | — |
| Business record | `DEP_MGR` | Department manager / `departmentManager` | — |
| Business record | `COM_REC` | Computer recipient / `computerRecipient` | — only if HR confirms the extra step |
| Creator employee | `EMPLOYEE_NUMBER` | Requester employee number / `requesterEmployeeNumber` | **Requester** |
| Creator employee | `FULL_NAME` | Requester employee name / `requesterEmployeeName` | — |

Map only the fields the route and e-mails use. `computerRecipient` is free text and can hold `IT` or `No Computer`; do not feed it to an employee-number resolver unless the form team maps a real employee number for this purpose.

### 4.5 Map statuses and test the mapping

Select header `STATUS`. The current API inserts `Draft`, allows edits only while the stored status is Draft/Rejected (case-insensitive), and displays `Accepted` as `Approved`:

| Workflow outcome | Value V2 should store | Label shown by current form | Legacy writes |
|---|---|---|---|
| Draft | `Draft` | Draft / Incomplete | Save writes `Draft` |
| In approval | `Inprocess` | In process | Submit writes `Inprocess` |
| Approved | `Approved` | Approved | Final approval writes `Approved`; older branch writes `Accepted` |
| Rejected | `Rejected` | Rejected | Any rejection writes `Rejected` |

Use `Inprocess` / `Approved` / `Rejected`. The handler must update **both** `XX_CLEARANCE_HEADER.STATUS` and `XXZP_EMCLFOR_WORK.REQ_STATUS`, or the form team must retire the work table. Do not leave the two values disagreeing.

Test a recent clearance record. Confirm `HEADER_ID`, `REFERENCE_NO`, subject and requester identities, department manager, computer recipient, and status. Then **Save draft**, clear blocking items, and **Publish mapping**.

## 5. Step 3 — Email setup

**Order matters for field-based templates.** The email checker validates `{{field.*}}` against the workflow's saved **Form** tab. If you create these templates before adding the fields in Step 4, you will get “not a field of the submitted workflow” errors even though those columns are in the data mapping. Skip the Emails trail step for now (or make templates using common values only); first create the workflow and save its Form tab with all the fields listed below. Then return here and create the field-based templates. Do not publish templates while those field checks are unresolved.

Create templates under **Email templates → New template**:

| Event | Name | Code | Recipient |
|---|---|---|---|
| Submitted | Employee Clearance — submitted | `EC_SUBMITTED` | Requester |
| Task assigned | Employee Clearance — task assigned | `EC_TASK_ASSIGNED` | Current approvers |
| Rejected | Employee Clearance — rejected | `EC_REJECTED` | Requester |
| Approved | Employee Clearance — approved | `EC_APPROVED` | Requester |

Create, preview and publish each template as described in Guide 4. Use the **Insert a value** palette so the placeholders match this workflow. Common placeholders include `{{form.name}}`, `{{request.reference}}`, `{{requester.name}}`, `{{task.assignee}}`, `{{level.name}}`, `{{action.actor}}`, `{{action.comment}}`, `{{link.task}}`, `{{link.form}}`, and `{{history}}`.

### Submitted — requester

Subject
```
Submitted: {{form.name}} {{request.reference}}
```

Body
```
Hello {{requester.name}},

Employee clearance {{request.reference}} was submitted for approval.

Employee: {{field.employeeName}} ({{field.empNo}})
Job title: {{field.jobTitle}}
Department: {{field.department}}
Purpose: {{field.purpose}}
Contact: {{field.contact}}

View the clearance: {{link.form}}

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

An employee clearance is waiting for your sign-off.

Requester: {{requester.name}} ({{requester.number}})
Reference: {{request.reference}}
Employee: {{field.employeeName}} ({{field.empNo}})
Job title: {{field.jobTitle}}
Department: {{field.department}}
Purpose: {{field.purpose}}
Contact: {{field.contact}}
Department manager: {{field.departmentManager}}
Approval level: {{level.name}}
Due: {{task.dueAt}}

Open the task: {{link.task}}
Open the clearance: {{link.form}}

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

Employee clearance {{request.reference}} was rejected.

Rejected by: {{action.actor}}
Reason: {{action.comment}}

Employee: {{field.employeeName}} ({{field.empNo}})
Department: {{field.department}}

View the clearance: {{link.form}}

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

Employee clearance {{request.reference}} has been approved.

Approved by: {{action.actor}}
Comment: {{action.comment}}

Employee: {{field.employeeName}} ({{field.empNo}})
Job title: {{field.jobTitle}}
Department: {{field.department}}

View the clearance: {{link.form}}

Approval history
{{history}}
```

## 6. Step 4 — Create and publish the workflow

Select **Workflows → New workflow**:

- Name: **Employee Clearance approval**
- Code: accept the generated code
- Type: **Standard**

### Form tab

1. Bind Employee Clearance to **Submit**, scope `*` unless HR has verified an organization scope.
2. Add the mapped fields needed by approvers: `reference`, `empNo`, `employeeName`, `jobTitle`, `department`, `division`, `purpose`, `contact`, `departmentManager`.
3. Confirm the workflow **Requester** is the creator employee mapped from `CREATED_BY`; the approval route still starts from `empNo`.
4. **Save draft now.** The email-template checker needs this saved workflow field contract. If you are using the setup trail, return to **Emails** now, create and publish the templates from Step 3, then return to this workflow's Emails tab.

### Approval tab

The legacy flow is one broadcast round plus a named closer. V2 cannot let any single approver close a level for everyone; a level completes only when all its approvers decide. Use this structure and tell HR it is stricter:

| Level | Name | Approver |
|---|---|---|
| 1 | Section sign-offs (in parallel) | `Add person to this level`: **Supervisor chain**, depth 1, field `empNo`; then **Approver list (lookup)** for `XXZP_CLEARANCE_FORM_LOOKUP` |
| 2 | Final HR approver | **Named employee** for the verified current holder of the legacy final-approver role, or an HR-approved **Role** |

**Which lookup rows?** Legacy reads `XX_DIGI_LOOKUP_VALUES` where `LOOKUP_TYPE='XXZP_CLEARANCE_FORM_LOOKUP'`, using Meaning as the employee number and Description as the name. The rows are not in the source. Ask HR/DBA for the active rows in the environment you are configuring, check each resolves to one current employee with an active account, and use **Check live approver** before saving. Never add a placeholder or paste a name from the old code.

**Which final approver?** The legacy controller hard-codes `Futun Mohammed Alharbi` as the person whose approval closes the header. Confirm the current holder of that HR role with HR, then select that person or a maintained role. If the final approver is also in the level-1 lookup, keep **“Skip this level when its approver already approved the previous level”** enabled; otherwise the same person gets two tasks.

**If HR instead wants a strict sequential order** (for example manager → quality → warehouse → accounts → admin → HR), add one level per sign-off in that order and use the matching named employee or lookup position. Do not use a single parallel level if HR requires a specific order.

**The computer recipient.** Legacy may add `COM_REC` as an extra approver when it is neither `IT` nor `No Computer` and the computer flag is `0`. Do not model it from a free-text name. If HR confirms this sign-off is still required, have the form team expose an employee-number field for that person and add it to the appropriate level; otherwise leave it out and record the decision.

### Rules tab

- Allow **Approve**, **Reject**, **Request information**, **Forward**, and **Reassign** as permitted by the form owner and V2 policy.
- Require a comment on Reject. Require question and answer text for Request information.
- A rejection at any level must end the request; do not add a condition that lets later approvers override it.
- Do not route on the IT access matrix, section checkboxes, cost, or visa fields. They are clearance content, not approval authority.
- Add deadlines/reminders only when HR supplies an SLA; escalation does not approve the request.

### Emails tab

Select the published `EC_SUBMITTED`, `EC_TASK_ASSIGNED`, `EC_REJECTED`, and `EC_APPROVED` templates for their matching events. A missing email does not stop portal tasks, but the right rail warns about missing Task assigned and Information requested templates.

### Test and publish

1. Save draft and resolve all blocking **Checks**.
2. Use **Who would approve?** with a real clearance. Confirm level 1 resolves the subject's manager plus every active lookup row, with no duplicate people.
3. Simulate all level-1 approvals; confirm level 2 is created only after the last one. Confirm this all-must-approve behavior is what HR agreed.
4. Simulate a rejection at level 1 and at level 2; both must end the request as `Rejected`.
5. Test a missing department manager, an empty lookup, and an inactive/ambiguous lookup row. Each must stop with a visible problem.
6. Confirm the status stays `Inprocess` through section sign-offs and becomes `Approved` only at the final decision.
7. Publish the workflow version. Publishing alone does not start live approvals.

## 7. Step 5 — Go live (blocked pending form integration)

The current Employee Clearance module has no V2 `formHandlerRegistry` registration or `workflowRuntime.submit` call. A developer must implement the submit integration — and either its own handler or the generic connection with a writable status column — as described in [Guide 8](08-FORM-INTEGRATION.md), preserving the module's edit rules (Draft/Rejected only), seven-table write transaction, and record access. Only then can an administrator:

1. Confirm the form is active and its mapping and workflow are published.
2. Confirm legacy EMCF approval is bypassed for this form/event when V2 is live; one form/event must have one active engine.
3. Select **Go live** and confirm.
4. Submit a test clearance and verify the request, status, first tasks, terminal outcome, history, and email outbox.

The handler must keep `XX_CLEARANCE_HEADER.STATUS` and `XXZP_EMCLFOR_WORK.REQ_STATUS` consistent, and must not reproduce the legacy all-at-once mail loop. The form's five section signature selects and approval boxes are legacy display; decide with the form team whether they become read-only or are derived from V2 task history. Until integration is deployed, do not claim the workflow is live or expect the current Submit button to start V2.

## 8. Legacy-to-V2 mapping

| Legacy | V2 |
|---|---|
| `XXPHP_WORKFLOW` rows with `MSG_TYPE=EMCF`, `USER_KEY=HEADER_ID` | V2 request, stages, tasks and immutable action history |
| One notification per recipient, all mailed at once | One parallel level with all required sign-offs; tasks visible in My approvals |
| `XXZP_CLEARANCE_FORM_LOOKUP` rows | Verified **Approver list (lookup)** members; inspect them before publishing |
| Synthetic `DIRECT MANAGER` row | Supervisor chain, depth 1, field `empNo` |
| Hard-coded `Futun Mohammed Alharbi` closer | Verified named employee or HR-maintained role at level 2 |
| `NUMBER_OF_STEPS=9` and per-recipient `CURRENT_STEP=i+1` | Real levels and tasks; no fixed step count |
| `COM_REC` free-text extra step | Only after HR confirms, using a real employee-number field |
| Header `STATUS` and `XXZP_EMCLFOR_WORK.REQ_STATUS` | Handler writes both consistently (`Inprocess`, `Approved`, `Rejected`) |
| Legacy `Accepted` | Displayed as `Approved`; do not create a fifth workflow outcome |
| Public mail action links, discarded delegation | Authenticated tasks, V2 delegation, forwarding and reassignment |

## 9. Common mistakes

- Expecting one section approval to close the header. In V2 every member of a parallel level must decide.
- Starting from the creator's manager. Legacy uses the subject employee's manager (`EMP_NO`).
- Pasting the hard-coded final approver instead of verifying the current HR role holder.
- Publishing with an empty or stale `XXZP_CLEARANCE_FORM_LOOKUP` list.
- Adding `COM_REC` as an approver from a free-text name that can also be `IT` or `No Computer`.
- Updating only `XX_CLEARANCE_HEADER.STATUS` and leaving `XXZP_EMCLFOR_WORK.REQ_STATUS` at `Draft`.
- Treating `Accepted` as a separate outcome from `Approved`.
- Turning on Go live before the module's status handler and submit integration exist.
- Running legacy EMCF and V2 for the same Submit event.
