# Guide 19 — Build the Share an Idea workflow in V2

This guide follows the same five-step setup as [Interview Assessment](12-INTERVIEW-ASSESSMENT-WORKFLOW.md) and [Orientation Training](13-ORIENTATION-TRAINING-WORKFLOW.md), using the legacy Idea Form (`IDEA`, shown as *Share an Idea* in the revamp) as evidence. It configures a three-step manager chain: the employee's manager, that manager's manager, then a fixed senior approver. It does not claim the revamp form is integrated: the current Ideas module has no V2 approval handler or submit hook, so Go live remains a form-team task.

The legacy chain is built from **names** and de-duplicated at runtime, so a record can have one, two, or three approval steps. Read section 2 before publishing.

## 1. The setup flow

**Register → Map data → Emails → Workflow → Go live**

The Workflow designer tabs are **Form → Approval → Rules → Emails → Test and publish**. Mapping and workflow can be published independently; neither starts approvals until the form is integrated and Go live is confirmed. Follow Guides [1](01-REGISTER-A-FORM.md), [2](02-MAP-FORM-DATA.md), [4](04-EMAILS-AND-APPROVERS.md), [6](06-SIMULATE-AND-PUBLISH.md), and [8](08-FORM-INTEGRATION.md) for the screen controls referenced below.

## 2. What the legacy system actually does

Source: `C:\xampp\htdocs\zpil_codebase\pmform_codebase\controllers\IdeaFlow.php`, the legacy project's `README_idea_form.md`, and this repository's `server/src/modules/hr/ideas`.

| Legacy item | Behavior | Source |
|---|---|---|
| Save | Inserts the idea with `STATUS='DRAFT'` and generates `ID_NO` as `ID{YYYYMMDD}{0001}`. Current API allows edits only while `DRAFT` or `REJECTED`. | `idea form repository.js`; `idea form service.js` |
| Submit guard | Refuses `APPROVED`, `Approved`, `Accepted`, `Inprocess`, `INPROCESS`. A `DRAFT` or `REJECTED` idea can be submitted again. | `IdeaFlow.php::submit` |
| First recipient | Direct manager of the **subject employee** (`EMP_NO`), resolved from `XX_DIGI_EMP_MASTER.SUPERVISOR_NAME`. | `IdeaFlow.php::submit`; `Data_model::direct_manager_from_emp_id` |
| Approval chain | Rebuilt on submit and on every approval from the **creator's display name**: step 1 the creator's manager, step 2 that manager's manager, step 3 `Test, Supervisor`. Duplicate names are removed in order and the list is re-sequenced. | `IdeaFlow.php::submit`, `::workflow` |
| Step count | `last_step` is the number of unique names in that chain, so it varies from one to three. | Same |
| Later recipients | Recipient at `next_step` is the chain entry at index `next_step − 1`; if the chain is shorter, the request returns to the requester. | `IdeaFlow.php::workflow` |
| Final approver | `Test, Supervisor` is hard-coded, including e-mail address. If his name already appeared earlier in the chain, de-duplication removes the duplicate and the last remaining person closes the request. | Same |
| One-record patch | When `header_id=265`, step 3 → 4 is forced to `Test, Supervisor`. This is a data repair, not a rule. | Same |
| Approve | Intermediate approval keeps the request open; final approval writes `APPROVED`. | Same |
| Reject | Any level writes `REJECTED` and notifies the requester. | Same |
| Submit status | Writes uppercase `INPROCESS` after the e-mail is sent. | `idea_model::updateRequestStatus` |
| Delegation / RFI | Delegation is applied to each next recipient; an open Request Information blocks decisions. Mail contains public action links. | `IdeaFlow.php`; shared `Zmailer` |

Defects and traps:

- **Two identity sources.** The first mail uses the subject employee's manager, but the later chain uses the **creator's** name. When HR submits an idea on someone else's behalf, the route can change owner between step 1 and step 2.
- **Name matching, not employee numbers.** `SUPERVISOR_NAME` joins to a full name; duplicate names, renames, or a former employee silently break the chain.
- **Hard-coded final person.** `Test, Supervisor` and `test.supervisor@example.invalid` are source literals. Do not treat them as the current approver.
- **Variable step count.** De-duplication can collapse the chain; the legacy UI then reports fewer levels than the configured three.
- **One-record patch.** Header 265 gets an extra forced recipient. Do not generalize it.
- **Mail-before-commit and public action links.** V2 uses authenticated tasks and transactional status writes.
- **No attachment delivery.** The legacy mail attachment block is commented out, so evidence files stay in the portal.

## 3. Step 1 — Register the form

Open **Workflow Manager V2 → Forms → Register form**. If it is already registered, reuse that entry and its permanent code.

| Field | Suggested value |
|---|---|
| Name | Share an Idea |
| Code | `SHARE_AN_IDEA` (use the existing catalogued code if already registered) |
| Module | Human Resources |
| Business owner | HR / Employee Services |
| Form page | `/hr/employee-services/ideas/:ideaId` |
| Event | Submit; add Resubmit if the form team wires re-submission of rejected ideas |

Done when the form appears in Forms and its setup trail can open Data mapping.

## 4. Step 2 — Map the form data

Open the form → **Data mapping**. Use the live Oracle dictionary and the current revamp record source; never enter SQL in the configurator.

### 4.1 Find the record

- Main object: `XXZP.XXZP_IDEA` (choose the matching object exposed by the live dictionary).
- Record key: `HEADER_ID`.
- `ID_NO` is the human reference (`ID` + creation date + sequence).
- Attachments are stored separately in `XXZP.XXZP_ALL_ATTACHMENTS` with `FORM_NAME='IDEA'`; they are evidence, not approval rows.

### 4.2 Link the requester employee

The requester is the authenticated creator (`CREATED_BY`). The **subject employee** is `EMP_NO`, which may differ when HR files an idea on someone's behalf. The legacy route starts from the subject but rebuilds the later chain from the creator.

| Link name | Linked from | Table | Match | Required |
|---|---|---|---|---|
| Creator employee | Business record | `XX_DIGI_EMP_MASTER` | `CREATED_BY` = `USER_ID` | No |
| Subject employee | Business record | `XX_DIGI_EMP_MASTER` | `EMP_NO` = `EMPLOYEE_NUMBER` | Yes |

Mark the creator's `EMPLOYEE_NUMBER` as the **Requester (employee number)** role. Mark the subject's `EMPLOYEE_NUMBER` as a normal field, `empNo`, used by the supervisor resolver. If HR confirms that ideas are always filed by the subject, both links should identify the same person; verify that on real records anyway.

### 4.3 Map repeating rows

None. If the form team exposes attachments in the mapping, map only a count or a form link. Never use a filename as an approver or reference key.

### 4.4 Select workflow values

Select the values below from the live mapping cards. The business name becomes the field key used in the designer and `{{field.*}}` email placeholders.

| From | Column | Business name / key | Role |
|---|---|---|---|
| Business record | `HEADER_ID` | Idea ID / `ideaId` | Record reference fallback |
| Business record | `ID_NO` | Idea number / `ideaNumber` | Record reference |
| Business record | `EMP_NO` | Employee number / `empNo` | **Supervisor-chain starting field** |
| Business record | `EMP_NAME` | Employee name / `employeeName` | — |
| Business record | `DIVISION` | Division / `division` | — |
| Business record | `DEPARTMENT` | Department / `department` | — |
| Business record | `TITLE` | Idea title / `ideaTitle` | — |
| Business record | `IDEA` | Idea description / `ideaDescription` | — |
| Business record | `CATERGORY` | Project category / `projectCategory` | — |
| Business record | `INV_CATEGORY` | Investment category / `investmentCategory` | — |
| Business record | `VALUE` | Has investment / `hasInvestment` | — |
| Business record | `AMOUNT` | Investment value / `investmentValue` | — |
| Business record | `SAVING` | Expected saving / `saving` | — |
| Business record | `DEP_VAL` | Depreciation / `depreciation` | — |
| Business record | `ATTRIBUTE1` | IRR / `irr` | — |
| Business record | `NPV_VAL` | NPV / `npv` | — |
| Business record | `ROI_VAL` | ROI / `roi` | — |
| Creator employee | `EMPLOYEE_NUMBER` | Requester employee number / `requesterEmployeeNumber` | **Requester** |
| Creator employee | `FULL_NAME` | Requester employee name / `requesterEmployeeName` | — |

Map only the fields the route and e-mails use. The column name `CATERGORY` is misspelled in the table; select it from the live card rather than typing a corrected name.

### 4.5 Map statuses and test the mapping

Select header `STATUS`. The current API inserts uppercase `DRAFT` and accepts only `DRAFT` / `REJECTED` for edits:

| Workflow outcome | Value V2 should store | Label shown by current form | Legacy writes |
|---|---|---|---|
| Draft | `DRAFT` | Draft | Save writes `DRAFT` |
| In approval | `INPROCESS` | In process | Submit writes `INPROCESS` |
| Approved | `APPROVED` | Approved | Final approval writes `APPROVED` |
| Rejected | `REJECTED` | Rejected | Any rejection writes `REJECTED` |

Do not use title-case values; the current repository and service compare uppercase exactly.

Test a recent idea where the creator and subject are different people. Confirm `HEADER_ID`, `ID_NO`, subject, creator, title, and status. Then **Save draft**, clear blocking items, and **Publish mapping**.

## 5. Step 3 — Email setup

**Order matters for field-based templates.** The email checker validates `{{field.*}}` against the workflow's saved **Form** tab. If you create these templates before adding the fields in Step 4, you will get “not a field of the submitted workflow” errors even though those columns are in the data mapping. Skip the Emails trail step for now (or make templates using common values only); first create the workflow and save its Form tab with all the fields listed below. Then return here and create the field-based templates. Do not publish templates while those field checks are unresolved.

Create templates under **Email templates → New template**:

| Event | Name | Code | Recipient |
|---|---|---|---|
| Submitted | Share an Idea — submitted | `IDEA_SUBMITTED` | Requester |
| Task assigned | Share an Idea — task assigned | `IDEA_TASK_ASSIGNED` | Current approvers |
| Rejected | Share an Idea — rejected | `IDEA_REJECTED` | Requester |
| Approved | Share an Idea — approved | `IDEA_APPROVED` | Requester |

Create, preview and publish each template as described in Guide 4. Use the **Insert a value** palette so the placeholders match this workflow. Common placeholders include `{{form.name}}`, `{{request.reference}}`, `{{requester.name}}`, `{{task.assignee}}`, `{{level.name}}`, `{{action.actor}}`, `{{action.comment}}`, `{{link.task}}`, `{{link.form}}`, and `{{history}}`.

### Submitted — requester

Subject
```
Submitted: {{form.name}} {{request.reference}}
```

Body
```
Hello {{requester.name}},

Your idea {{request.reference}} was submitted for approval.

Employee: {{field.employeeName}} ({{field.empNo}})
Division: {{field.division}}
Department: {{field.department}}
Title: {{field.ideaTitle}}
Project category: {{field.projectCategory}}
Expected saving: {{field.saving}}

View the idea: {{link.form}}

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

An idea is waiting for your approval.

Requester: {{requester.name}} ({{requester.number}})
Reference: {{request.reference}}
Employee: {{field.employeeName}} ({{field.empNo}})
Division: {{field.division}}
Department: {{field.department}}
Title: {{field.ideaTitle}}
Project category: {{field.projectCategory}}
Investment category: {{field.investmentCategory}}
Expected saving: {{field.saving}}
Approval level: {{level.name}}
Due: {{task.dueAt}}

Open the task: {{link.task}}
Open the idea: {{link.form}}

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

Idea {{request.reference}} was rejected.

Rejected by: {{action.actor}}
Reason: {{action.comment}}

Title: {{field.ideaTitle}}
Employee: {{field.employeeName}} ({{field.empNo}})

View the idea: {{link.form}}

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

Idea {{request.reference}} has been approved.

Approved by: {{action.actor}}
Comment: {{action.comment}}

Title: {{field.ideaTitle}}
Employee: {{field.employeeName}} ({{field.empNo}})
Expected saving: {{field.saving}}

View the idea: {{link.form}}

Approval history
{{history}}
```

Do not attach the idea's supporting files to these templates. V2 emails carry the form link; access to attachments stays behind the form's permissions.

## 6. Step 4 — Create and publish the workflow

Select **Workflows → New workflow**:

- Name: **Share an Idea approval**
- Code: accept the generated code
- Type: **Standard**

### Form tab

1. Bind Share an Idea to **Submit**, scope `*` unless HR has verified an organization scope.
2. Add the mapped fields needed by approvers: `ideaNumber`, `empNo`, `employeeName`, `division`, `department`, `ideaTitle`, `ideaDescription`, `projectCategory`, `investmentCategory`, `saving`.
3. Confirm the workflow **Requester** is the creator employee mapped from `CREATED_BY`; the approval chain still starts from `empNo`.
4. **Save draft now.** The email-template checker needs this saved workflow field contract. If you are using the setup trail, return to **Emails** now, create and publish the templates from Step 3, then return to this workflow's Emails tab.

### Approval tab

Choose **No paths** and add three sequential levels:

| Level | Name | Approver |
|---|---|---|
| 1 | Employee's manager | **Supervisor chain**, depth 1, field `empNo` |
| 2 | Manager's manager | **Supervisor chain**, depth 2, field `empNo` |
| 3 | Final senior approver | **Named employee** for the verified current holder of the legacy final-approver role, or an HR-approved **Role** |

**Whom exactly?** The legacy controller hard-codes `Test, Supervisor` / `test.supervisor@example.invalid` as the last entry. Do not paste that identity from the old code or assume it is current: ask HR to name the current holder, confirm an active V2 account, and select that employee or a maintained role. Use **Check live approver** before saving the draft. If the identity is unconfirmed or inactive, keep the workflow in draft.

Keep **“Skip this level when its approver already approved the previous level”** enabled. The legacy chain de-duplicates names, so if the final approver is already the manager's manager, that person approves once. V2's skip option reproduces that intent without relying on display names. Do not reduce the workflow to two levels permanently; the chain length varies by record.

The legacy `header_id=265` patch forcing an extra final recipient is a one-record repair. Do not create a path or condition for it.

### Rules tab

- Allow **Approve**, **Reject**, **Request information**, **Forward**, and **Reassign** as permitted by the form owner and V2 policy.
- Require a comment on Reject. Require question and answer text for Request information.
- Do not route on investment amount, expected saving, category, or division. They are idea content, not approval authority.
- Add deadlines/reminders only when HR supplies an SLA; escalation does not approve the request.

### Emails tab

Select the published `IDEA_SUBMITTED`, `IDEA_TASK_ASSIGNED`, `IDEA_REJECTED`, and `IDEA_APPROVED` templates for their matching events. A missing email does not stop portal tasks, but the right rail warns about missing Task assigned and Information requested templates.

### Test and publish

1. Save draft and resolve all blocking **Checks**.
2. Use **Who would approve?** with a real idea. Confirm level 1 is the subject's manager, level 2 that manager's manager, and level 3 the HR-confirmed final approver.
3. Test a record where the subject and creator differ. Decide with HR whether the route should follow the subject or the creator, and make the form team expose the same identity in both places.
4. Test a duplicate approver (final approver already at an earlier depth); confirm the skip produces a single task and the request still reaches a terminal outcome.
5. Test a missing manager or a chain shorter than the configured depth; it must stop with a visible problem, not silently skip to the final approver.
6. Simulate approval at every effective level and rejection at every level. Confirm `INPROCESS` until the terminal decision, then `APPROVED` or `REJECTED`.
7. Publish the workflow version. Publishing alone does not start live approvals.

## 7. Step 5 — Go live (blocked pending form integration)

The current Ideas module has no V2 `formHandlerRegistry` registration or `workflowRuntime.submit` call. A developer must implement the submit integration — and either its own handler or the generic connection with a writable status column — as described in [Guide 8](08-FORM-INTEGRATION.md), preserving the module's edit rules (`DRAFT` / `REJECTED` only), record access, and attachment handling. Only then can an administrator:

1. Confirm the form is active and its mapping and workflow are published.
2. Confirm legacy IDEA approval is bypassed for this form/event when V2 is live; one form/event must have one active engine.
3. Select **Go live** and confirm.
4. Submit a test idea and verify the request, status, first task, terminal outcome, history, and email outbox.

Until that code change is deployed, do not claim the workflow is live or expect the current Submit button to start V2. The current module does not stamp `APPROVED_BY`; if the form needs that column populated, the handler must do it explicitly rather than assuming V2 writes it.

## 8. Legacy-to-V2 mapping

| Legacy | V2 |
|---|---|
| `XXPHP_WORKFLOW` rows with `MSG_TYPE=IDEA`, `USER_KEY=HEADER_ID` | V2 request, stages, tasks and immutable action history |
| Subject `EMP_NO` → direct manager | Mapped `empNo` field → Supervisor chain, depth 1 |
| Creator's manager's manager | Supervisor chain, depth 2 from `empNo` (after HR confirms subject/creator identity) |
| Hard-coded `Test, Supervisor` final approver | Verified named employee or HR-maintained role at level 3 |
| Name de-duplication and re-sequencing | “Skip this level when its approver already approved the previous level” |
| `header_id=265` forced recipient | One-record repair; not a rule |
| `STATUS` (`DRAFT`, `INPROCESS`, `APPROVED`, `REJECTED`) | Form handler writes the same uppercase values |
| `ID_NO` (`ID{YYYYMMDD}{0001}`) | Record reference |
| Public mail action links and mail-before-commit | Authenticated tasks and transactional status writes |
| Delegation applied by the old mailer | V2 delegation, forwarding and reassignment |

## 9. Common mistakes

- Recreating the final approver from the legacy name/e-mail instead of verifying the current holder.
- Using the creator for all levels when the first mail actually follows `EMP_NO`, or vice versa. Confirm one identity with HR.
- Replacing the manager chain with a fixed approver list; the chain is the point of this form.
- Hard-coding three levels and forgetting the duplicate-skip setting, which produces two identical tasks for some records.
- Recreating the `header_id=265` special case as a general condition.
- Writing title-case statuses; this repository compares `DRAFT` / `REJECTED` exactly.
- Assuming V2 fills `APPROVED_BY`.
- Turning on Go live before the module's status handler and submit integration exist.
- Running legacy IDEA and V2 for the same Submit event.
