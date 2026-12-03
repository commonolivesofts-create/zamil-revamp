# Guide 18 — Build the Sick Leave workflow in V2

This guide follows the same five-step setup as [Interview Assessment](12-INTERVIEW-ASSESSMENT-WORKFLOW.md) and [Orientation Training](13-ORIENTATION-TRAINING-WORKFLOW.md), using the legacy Sick Leave form (`SCKLF`) as evidence. It configures a three-step sequential approval: the subject employee's manager, then two lookup recipients. It does not claim the revamp form is integrated: the current Sick Leave module has no V2 approval handler or submit hook, so Go live remains a form-team task.

The legacy controller has two lookup variants (Operations and non-Operations) and duplicates its third lookup row as the final FYI copy. Read section 2 before publishing.

## 1. The setup flow

**Register → Map data → Emails → Workflow → Go live**

The Workflow designer tabs are **Form → Approval → Rules → Emails → Test and publish**. Mapping and workflow can be published independently; neither starts approvals until the form is integrated and Go live is confirmed. Follow Guides [1](01-REGISTER-A-FORM.md), [2](02-MAP-FORM-DATA.md), [4](04-EMAILS-AND-APPROVERS.md), [6](06-SIMULATE-AND-PUBLISH.md), and [8](08-FORM-INTEGRATION.md) for the screen controls referenced below.

## 2. What the legacy system actually does

Source: `C:\xampp\htdocs\zpil_codebase\pmform_codebase\controllers\Sickleaveflw.php`, `models\Leave_model.php`, `models\Data_model.php`, and this repository's `server/src/modules/hr/sick-leave`.

| Legacy item | Behavior | Source |
|---|---|---|
| Save | Inserts the leave row with `STATUS='Draft'`; the update path never touches status. Current API allows edits only while the stored status is `Draft` or `REJECTED`. | `sickLeave.repository.js`; `sickLeave.service.js` |
| Submit guard | Refuses `APPROVED`, `Approved`, `Accepted`, `Inprocess`, `INPROCESS`. A `Draft` or `REJECTED` leave can be submitted again. | `Sickleaveflw.php::submit` |
| Level 1 | Direct manager of the **subject employee** (`EMP_ID`), via `XX_DIGI_EMP_MASTER.SUPERVISOR_NAME`. Not the creator's manager. | `Sickleaveflw.php::submit`; `Data_model::direct_manager_from_emp_id` |
| Route variant | `check_dept($user_id)` reads the **creator's** department mapping: department module `OPERATIONS` → lookup `XX_SICK_WF_OP`; otherwise `XX_SICK_WF`. | `Sickleaveflw.php::submit`; `Leave_model::check_dept` |
| Step count | Three steps in both variants (`last_step=3`). The source contains commented-out two-step and four-step values. | `Sickleaveflw.php::submit` |
| Levels 2 and 3 | `XX_DIGI_LOOKUP_VALUES` rows for the selected lookup type, codes `2` and `3`. Meaning is the approver name, Description the e-mail. The rows are database data, not source. | `Data_model::getExpenseFlowRec` |
| Final approval | Approves the leave, writes `APPROVED`, and sends the approval mail to the requester **and to lookup code 3 again** as an FYI copy. | `Sickleaveflw.php::workflow` |
| Reject | Any level writes `REJECTED` and notifies the requester. | Same |
| Submit status | Writes uppercase `INPROCESS`; the report/status reader compares case-insensitively. | `Leave_model::updateRequestStatus` |
| Attachments | Every file stored under `SICKLEAVE` is attached to the level-1 mail. | `Sickleaveflw.php::submit` |
| Delegation / RFI | Delegation is resolved for each new recipient; an open Request Information blocks decisions. Mail contains public action links. | `Sickleaveflw.php`; shared `Zmailer` |

Defects and traps:

- **Operations is decided from the creator, the manager from the subject.** If HR creates leave for someone in Operations, the variant follows HR's department, not the employee's.
- **Lookup code 3 is both the third approver and the FYI copy.** The final mail goes to that address twice. The intended two-step route is still visible as a commented line.
- **No manager fallback.** `direct_manager_from_emp_id` returns no row when the supervisor name does not match a current employee; the legacy controller then mails an empty address.
- **Mixed status casing.** Insert writes `Draft`; the workflow writes `INPROCESS` / `APPROVED` / `REJECTED`. The current edit guard is exact-match, so only uppercase terminal values are safely locked.
- **Client-side day count.** `LEAVE_DAYS` is computed in the browser and trusted by the server; inverted dates produce a negative count.
- **Mail-before-commit and public links.** V2 uses authenticated tasks, transactional status writes, and a form link instead of attachments.

## 3. Step 1 — Register the form

Open **Workflow Manager V2 → Forms → Register form**. If it is already registered, reuse that entry and its permanent code.

| Field | Suggested value |
|---|---|
| Name | Sick Leave |
| Code | `SICK_LEAVE` (use the existing catalogued code if already registered) |
| Module | Human Resources |
| Business owner | HR / Employee Services |
| Form page | `/hr/employee-services/sick-leave/:leaveId` |
| Event | Submit; add Resubmit if the form team wires re-submission of rejected leave |

Done when the form appears in Forms and its setup trail can open Data mapping.

## 4. Step 2 — Map the form data

Open the form → **Data mapping**. Use the live Oracle dictionary and the current revamp record source; never enter SQL in the configurator.

### 4.1 Find the record

- Main object: `XXZP.XXZP_SICK_LEAVE` (choose the matching object exposed by the live dictionary).
- Record key: `HEADER_ID`; one row per leave request.
- The date column is spelled **`TOO_DATE`** (double O). Map it as-is; do not "correct" it without a migration.
- Attachments are stored separately in `XXZP.XXZP_ALL_ATTACHMENTS` with `FORM_NAME='SICKLEAVE'`. They are evidence, not approval rows.

### 4.2 Link the requester employee

The requester is the authenticated creator (`CREATED_BY`). The **approval route follows the subject employee**, which may be a different person when HR files leave on someone's behalf.

| Link name | Linked from | Table | Match | Required |
|---|---|---|---|---|
| Creator employee | Business record | `XX_DIGI_EMP_MASTER` | `CREATED_BY` = `USER_ID` | No |
| Subject employee | Business record | `XX_DIGI_EMP_MASTER` | `EMP_ID` = `EMPLOYEE_NUMBER` | Yes |

Mark the creator's `EMPLOYEE_NUMBER` as the **Requester (employee number)** role. Mark the subject employee's `EMPLOYEE_NUMBER` as a normal field, `empId`, used by the supervisor resolver. Do not use the subject as the Requester role unless HR explicitly wants the requester identity to be the leave subject.

### 4.3 Map repeating rows

None. If the form team exposes attachments in the mapping, map only the file count or a form link; attachments are not approval steps. Never use a filename as an approver or reference key.

### 4.4 Select workflow values

Select the values below from the live mapping cards. The business name becomes the field key used in the designer and `{{field.*}}` email placeholders.

| From | Column | Business name / key | Role |
|---|---|---|---|
| Business record | `HEADER_ID` | Leave ID / `leaveId` | Record reference fallback |
| Business record | `EMP_ID` | Employee number / `empId` | **Supervisor-chain starting field** |
| Business record | `EMP_NAME` | Employee name / `employeeName` | — |
| Business record | `LEAVE_TYPE` | Leave type / `leaveType` | — |
| Business record | `LEAVE_DAYS` | Leave days / `leaveDays` | — |
| Business record | `FROM_DATE` | From date / `fromDate` | — |
| Business record | `TOO_DATE` | To date / `toDate` | — |
| Business record | `COMMENTS` | Comments / `comments` | — |
| Creator employee | `EMPLOYEE_NUMBER` | Requester employee number / `requesterEmployeeNumber` | **Requester** |
| Creator employee | `FULL_NAME` | Requester employee name / `requesterEmployeeName` | — |
| Creator employee | `DEPARTMENT_NAME` or the verified organization column | Creator department / `creatorDepartment` | Path condition only if HR confirms the Operations split |

Map only what the route and e-mails use. `empId` must resolve to one current employee; that is what makes level 1 work.

### 4.5 Map statuses and test the mapping

Select header `STATUS`. The current API inserts mixed-case `Draft`, and its edit guard accepts only `Draft` and `REJECTED`:

| Workflow outcome | Value V2 should store | Label shown by current form | Legacy writes |
|---|---|---|---|
| Draft | `Draft` | Draft | Save writes `Draft` |
| In approval | `INPROCESS` | In process | Submit writes `INPROCESS` |
| Approved | `APPROVED` | Approved | Final approval writes `APPROVED` |
| Rejected | `REJECTED` | Rejected | Any rejection writes `REJECTED` |

Use the uppercase workflow values. The list/status filters uppercase stored values, and the exact-match edit guard locks anything that is not `Draft` or `REJECTED`.

Test a recent leave record where the creator and the leave subject are different people. Confirm `HEADER_ID`, `empId`, `employeeName`, dates, day count, requester, and status. Then **Save draft**, clear blocking items, and **Publish mapping**.

## 5. Step 3 — Email setup

**Order matters for field-based templates.** The email checker validates `{{field.*}}` against the workflow's saved **Form** tab. If you create these templates before adding the fields in Step 4, you will get “not a field of the submitted workflow” errors even though those columns are in the data mapping. Skip the Emails trail step for now (or make templates using common values only); first create the workflow and save its Form tab with all the fields listed below. Then return here and create the field-based templates. Do not publish templates while those field checks are unresolved.

Create templates under **Email templates → New template**:

| Event | Name | Code | Recipient |
|---|---|---|---|
| Submitted | Sick Leave — submitted | `SL_SUBMITTED` | Requester |
| Task assigned | Sick Leave — task assigned | `SL_TASK_ASSIGNED` | Current approvers |
| Rejected | Sick Leave — rejected | `SL_REJECTED` | Requester |
| Approved | Sick Leave — approved | `SL_APPROVED` | Requester |

Create, preview and publish each template as described in Guide 4. Use the **Insert a value** palette so the placeholders match this workflow. Common placeholders include `{{form.name}}`, `{{request.reference}}`, `{{requester.name}}`, `{{task.assignee}}`, `{{level.name}}`, `{{action.actor}}`, `{{action.comment}}`, `{{link.task}}`, `{{link.form}}`, and `{{history}}`.

### Submitted — requester

Subject
```
Submitted: {{form.name}} {{request.reference}}
```

Body
```
Hello {{requester.name}},

Sick leave request {{request.reference}} was submitted for approval.

Employee: {{field.employeeName}} ({{field.empId}})
Leave type: {{field.leaveType}}
From: {{field.fromDate}}
To: {{field.toDate}}
Days: {{field.leaveDays}}
Comments: {{field.comments}}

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

A sick leave request is waiting for your approval.

Requester: {{requester.name}} ({{requester.number}})
Reference: {{request.reference}}
Employee: {{field.employeeName}} ({{field.empId}})
Leave type: {{field.leaveType}}
From: {{field.fromDate}}
To: {{field.toDate}}
Days: {{field.leaveDays}}
Comments: {{field.comments}}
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

Sick leave request {{request.reference}} was rejected.

Rejected by: {{action.actor}}
Reason: {{action.comment}}

Employee: {{field.employeeName}} ({{field.empId}})
From: {{field.fromDate}}
To: {{field.toDate}}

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

Sick leave request {{request.reference}} has been approved.

Approved by: {{action.actor}}
Comment: {{action.comment}}

Employee: {{field.employeeName}} ({{field.empId}})
Leave type: {{field.leaveType}}
From: {{field.fromDate}}
To: {{field.toDate}}
Days: {{field.leaveDays}}

View the request: {{link.form}}

Approval history
{{history}}
```

Do not attach medical documents to these templates. V2 emails carry the form link; access to attachments stays behind the form's permissions.

## 6. Step 4 — Create and publish the workflow

Select **Workflows → New workflow**:

- Name: **Sick Leave approval**
- Code: accept the generated code
- Type: **Standard**

### Form tab

1. Bind Sick Leave to **Submit**, scope `*` unless HR has verified an organization scope.
2. Add the mapped fields needed by approvers: `empId`, `employeeName`, `leaveType`, `leaveDays`, `fromDate`, `toDate`, `comments`.
3. Confirm the workflow **Requester** is the creator employee mapped from `CREATED_BY`; the approval route still starts from `empId`.
4. **Save draft now.** The email-template checker needs this saved workflow field contract. If you are using the setup trail, return to **Emails** now, create and publish the templates from Step 3, then return to this workflow's Emails tab.

### Approval tab

Choose **No paths** and add three sequential levels when HR confirms the legacy three-step route:

| Level | Name | Approver |
|---|---|---|
| 1 | Subject employee's manager | **Supervisor chain**, depth 1, field `empId` |
| 2 | Second approver | **Approver list (lookup)** with the HR-confirmed lookup type and code `2` |
| 3 | Third approver / final copy | **Approver list (lookup)** with the same type and code `3` |

**Which lookup type?** The legacy code selects `XX_SICK_WF_OP` when the creator's department mapping is `OPERATIONS`, otherwise `XX_SICK_WF`. Those rows live in `XX_DIGI_LOOKUP_VALUES` and are not in the source. Ask HR/DBA for the active rows in the environment you are configuring, and confirm that Meaning is a person and Description is that person's e-mail. Never guess a code or add a placeholder person.

**If HR needs both variants**, add **paths** keyed on a mapped, verified operations indicator or creator-department field. Do not infer "Operations" from a department name inside an e-mail or from a person's title. If the form team does not expose a reliable field, use one HR-approved route and handle exceptions outside V2.

**Do not recreate the duplicate copy with a fourth level.** The legacy code uses code 3 as both the third approver and the FYI recipient. V2 sends its standard approved email to the requester; if HR needs a copy to that person, confirm whether V2 FYI is available and approved, otherwise leave it out. Four levels would require a second approval that HR did not ask for.

Keep **“Skip this level when its approver already approved the previous level”** enabled: a small department can resolve the same manager twice. If the lookup rows are empty or point to former employees, publish nothing.

### Rules tab

- Allow **Approve**, **Reject**, **Request information**, **Forward**, and **Reassign** as permitted by the form owner and V2 policy.
- Require a comment on Reject. Require question and answer text for Request information.
- Do not route on leave type, day count, or the leave dates. They are form content, not approval authority.
- Add deadlines/reminders only when HR supplies an SLA; escalation does not approve the request.

### Emails tab

Select the published `SL_SUBMITTED`, `SL_TASK_ASSIGNED`, `SL_REJECTED`, and `SL_APPROVED` templates for their matching events. A missing email does not stop portal tasks, but the right rail warns about missing Task assigned and Information requested templates.

### Test and publish

1. Save draft and resolve all blocking **Checks**.
2. Use **Who would approve?** with a leave record whose subject is not the creator. Confirm level 1 is the subject's manager and levels 2–3 are the verified lookup people.
3. Simulate a request where the manager is also lookup code 2; confirm the duplicate-level skip behaves as HR expects.
4. Simulate approval at every level and rejection at every level. Confirm the status stays `INPROCESS` until the final decision, then becomes `APPROVED` or `REJECTED`.
5. Test a missing manager and an empty lookup row; both must stop with a visible problem.
6. Publish the workflow version. Publishing alone does not start live approvals.

## 7. Step 5 — Go live (blocked pending form integration)

The current Sick Leave module has no V2 `formHandlerRegistry` registration or `workflowRuntime.submit` call. A developer must implement the submit integration — and either its own handler or the generic connection with a writable status column — as described in [Guide 8](08-FORM-INTEGRATION.md), preserving the module's edit rules (`Draft` / `REJECTED` only), record access, and attachment handling. Only then can an administrator:

1. Confirm the form is active and its mapping and workflow are published.
2. Confirm legacy SCKLF approval is bypassed for this form/event when V2 is live; one form/event must have one active engine.
3. Select **Go live** and confirm.
4. Submit a test leave request and verify the request, status, first task, terminal outcome, history, and email outbox.

Until that code change is deployed, do not claim the workflow is live or expect the current Submit button to start V2. Note that the current form's status line displays the stored value; verify that `INPROCESS` renders as "In process" after integration.

## 8. Legacy-to-V2 mapping

| Legacy | V2 |
|---|---|
| `XXPHP_WORKFLOW` rows with `MSG_TYPE=SCKLF`, `USER_KEY=HEADER_ID` | V2 request, stages, tasks and immutable action history |
| `EMP_ID` → subject's `SUPERVISOR_NAME` | Mapped `empId` field → Supervisor chain, depth 1 |
| Creator's department → `XX_SICK_WF` / `XX_SICK_WF_OP` | HR-confirmed path or a single approved route; never inferred from a name |
| Lookup codes `2`, `3` | Verified **Approver list (lookup)** levels |
| Lookup code `3` reused as the final FYI copy | Standard approved email; optional approved FYI, not a fourth level |
| `STATUS` (`Draft`, `INPROCESS`, `APPROVED`, `REJECTED`) | Form handler writes the same verified values |
| Attachments mailed with the request | Form link; attachments stay behind form permissions |
| Public mail action links and mail-before-commit | Authenticated tasks and transactional status writes |
| Delegation applied by the old mailer | V2 delegation, forwarding and reassignment |

## 9. Common mistakes

- Starting level 1 from the creator's manager. Legacy uses the leave subject's manager (`EMP_ID`).
- Treating the creator's department as the employee's department when choosing the Operations variant.
- Guessing `XX_SICK_WF` / `XX_SICK_WF_OP` lookup rows or leaving a placeholder approver.
- Adding a fourth level to recreate the FYI copy.
- Assuming the route has two steps; the active code sets three, with two and four commented out.
- Writing lowercase `Inprocess` or `Approved`, which the current exact-match edit guard does not lock.
- Turning on Go live before the module's status handler and submit integration exist.
- Running legacy SCKLF and V2 for the same Submit event.
