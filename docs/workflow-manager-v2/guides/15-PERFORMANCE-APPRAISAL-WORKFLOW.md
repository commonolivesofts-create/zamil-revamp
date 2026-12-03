# Guide 15 — Build the Performance Appraisal workflow in V2

This guide follows the same five-step setup as [Interview Assessment](12-INTERVIEW-ASSESSMENT-WORKFLOW.md) and [Probation Evaluation](14-PROBATION-EVALUATION-WORKFLOW.md), using the legacy annual Employee Performance Appraisal (`PRF`, *Performance Rating Form*) as evidence. It configures one three-level sequential approval. It does not claim the revamp form is integrated: the current Performance Appraisal module has no V2 approval handler or submit hook, so Go live remains a form-team task.

This is the annual appraisal. It is a different form from the probation-period evaluation in Guide 14; do not reuse that workflow.

## 1. The setup flow

**Register → Map data → Emails → Workflow → Go live**

The Workflow designer tabs are **Form → Approval → Rules → Emails → Test and publish**. Mapping and workflow can be published independently; neither starts approvals until the form is integrated and Go live is confirmed. Follow Guides [1](01-REGISTER-A-FORM.md), [2](02-MAP-FORM-DATA.md), [4](04-EMAILS-AND-APPROVERS.md), [6](06-SIMULATE-AND-PUBLISH.md), and [8](08-FORM-INTEGRATION.md) for the screen controls referenced below.

The legacy route is always three sequential steps, so start with **No paths**. The recipients differ by the appraiser's position (see §2), so confirm with HR which of the two legacy variants applies before deciding whether a path is needed at all.

## 2. What the legacy system actually does

Source: `C:\xampp\htdocs\zpil_codebase\pmform_codebase` and the legacy project's `README_performance_appraisal_form.md`.

| Legacy item | Behavior | Source |
|---|---|---|
| Create and submit | Inserts the appraisal header with `STATUS='Inprocess'`, resolves three recipients at save time, copies their e-mail addresses to header `ATTRIBUTE2/3/4`, inserts one row into `XXZP_RATING_WF_LOOKUP` (`FORM_HEADER_ID`, `RECIPIENT1/2/3_NAME/EMAIL`), e-mails recipient 1 and opens a `PRF` workflow with three steps. | `controllers/Rating.php::add_rating`; `models/Data_model.php::add_rating` |
| Branch selection | The appraiser's `POSITION_NAME` is classified by substring (`manager` / `supervisor`, default `SUPERVISOR`), but the recipient SQL branch tests `$appraiserPosition == 'MANAGER'` literally. Which branch actually runs depends on the stored position text. | `Data_model::add_rating` |
| Recipient 1 — MANAGER | The appraiser (`EVALUATED_BY`). | Same |
| Recipient 2 — MANAGER | The employee with `POSITION_NAME='General Manager'`. | Same |
| Recipient 3 — MANAGER | The employee with `POSITION_NAME='HR and Administration Manager'`. | Same |
| Recipient 1 — SUPERVISOR | Derived from the evaluated employee's employee-master row, falling back to the appraiser's `SUPERVISOR_NAME`. The SQL is not a plain direct-manager lookup, so verify actual rows rather than assuming. | Same |
| Recipient 2 — SUPERVISOR | The supervisor of `EVALUATED_BY`. | Same |
| Recipient 3 — SUPERVISOR | The employee with `POSITION_NAME='HR Officer'`. | Same |
| Name resolution | Position and person lookups match on `FULL_NAME` / `POSITION_NAME` and take one arbitrary row (`row_array()`) when several employees match. | Same |
| Step 1 approve | Status stays `Inprocess`; assigns step 2. If `RECIPIENT2_NAME = RECIPIENT3_NAME`, it skips directly to step 3. | `controllers/PRFFlow.php::step1` |
| Step 2 approve | Sets status `Approved` **and still assigns step 3** — the final status is written before the last approver acts. | `PRFFlow.php::step2` |
| Step 3 approve | Sets status `Approved`, closes the request and notifies the requester. | `PRFFlow.php::step3` |
| Reject | Any step sets `Rejected`; the requester is notified. | `PRFFlow.php` |
| Delegation | Looks up the delegation (form code `1010`) and then immediately overwrites the delegated variables with the saved recipient, so delegation never takes effect. | `PRFFlow.php`; `Rating.php` |

V2 should use its authenticated task actions, delegation and RFI rules, and close completed tasks correctly. Do not reproduce the legacy public action-link pattern, mail-before-commit ordering, the `Approved`-at-step-2 defect, delegation that is silently discarded, or recipient selection by name/position text without a uniqueness check. The V2 form handler is not registered today; the setup below is configuration work and does not make the form live.

## 3. Step 1 — Register the form

Open **Workflow Manager V2 → Forms → Register form**. If it is already registered, reuse that entry and its permanent code.

| Field | Suggested value |
|---|---|
| Name | Employee Performance Appraisal |
| Code | `PERFORMANCE_APPRAISAL` (use the existing catalogued code if already registered) |
| Module | Human Resources |
| Business owner | HR |
| Form page | `/hr/performance/appraisal/:appraisalId` |
| Event | Submit; add Resubmit only if the form team wires it |

Done when the form appears in Forms and its setup trail can open Data mapping.

## 4. Step 2 — Map the form data

Open the form → **Data mapping**. Use the live Oracle dictionary and the current revamp record source; never enter SQL in the configurator.

### 4.1 Find the record

- Main object: `XXZP.XXZPI_HR_PA_HEADER_TAB` (choose the matching object exposed by the live data dictionary).
- Record key: `HEADER_ID` (one appraisal header). `UUID` exists but is an internal identifier, not the legacy reference.
- Do not use `EMPLOYEE_NUMBER` + `YEAR` as the record key; it is a business rule, not a unique record identity.

Add the three detail tables as repeating rows:

| Detail | Object | Line key |
|---|---|---|
| Rating criteria (20 lines) | `XXZP.XXZPI_HR_PA_RATING_TAB` | `RATING_ID` |
| Development goals | `XXZP.XXZPI_HR_PA_DEV_TAB` | `IND_DEV_ID` |
| Training needs | `XXZP.XXZPI_HR_PA_PLANNING_TAB` | `PLANNING_ID` |

The legacy workflow snapshot `XXZP.XXZP_RATING_WF_LOOKUP` holds the three recipients per header. Map it only if it is exposed in the live dictionary and can be linked safely on `FORM_HEADER_ID = HEADER_ID`; treat it as read-only reference data and never write it from V2.

### 4.2 Link the requester employee

The requester is the appraiser who prepared the appraisal (`CREATED_BY`), not the evaluated employee. Link the header creator to a unique current employee-master row so the **Requester** role carries an employee number, not a name:

| Link name | Linked from | Table | Match | Required |
|---|---|---|---|---|
| Appraiser employee | Business record | `XX_DIGI_EMP_MASTER` | `CREATED_BY` = `USER_ID` | Yes |

Select the linked employee's `EMPLOYEE_NUMBER` as **Requester (employee number)** and map `FULL_NAME` for display. The evaluated employee is a separate column on the header (`EMPLOYEE_NUMBER`, `EMPLOYEE_NAME`); never use those for the Requester role.

### 4.3 Map repeating detail rows

Link each detail table by header `HEADER_ID` = line `HEADER_ID`. Include rating, development and training rows only if approvers need criterion-level detail in the task or e-mail; the approval route does not depend on them.

### 4.4 Select workflow values

Select the fields from the live mapping cards. The business name becomes the field key used in the designer and `{{field.*}}` placeholders.

| From | Column | Business name / key | Role |
|---|---|---|---|
| Business record | `HEADER_ID` | Appraisal ID / `appraisalId` | Record reference |
| Business record | `EMPLOYEE_NAME` | Employee name / `employeeName` | — |
| Business record | `EMPLOYEE_NUMBER` | Employee number / `employeeNumber` | — |
| Business record | `JOB_TITLE` | Job title / `jobTitle` | — |
| Business record | `DEPARTMENT_NAME` | Department / `department` | Department only if verified as V2 organization scope |
| Business record | `YEAR` | Appraisal year / `appraisalYear` | — |
| Business record | `APPRAISAL_PERIOD_FROM` | Period from / `periodFrom` | — |
| Business record | `APPRAISAL_PERIOD_TO` | Period to / `periodTo` | — |
| Business record | `EVALUATED_BY` | Appraiser / `appraiserName` | —; not an approver field unless HR confirms it |
| Business record | `FINAL_RATING_TOTAL` | Final rating / `finalRating` | — |
| Business record | `ATTRIBUTE10` | Grade / `grade` | — |
| Business record | `ATTRIBUTE9` | Rating description / `ratingDescription` | — |
| Business record | `APP_REMARKS` | Appraiser remarks / `appraiserRemarks` | — |
| Business record | `EMP_REMARKS` | Employee remarks / `employeeRemarks` | — |
| Appraiser employee | `EMPLOYEE_NUMBER` | Requester employee number / `requesterEmployeeNumber` | **Requester** |
| Appraiser employee | `FULL_NAME` | Requester employee name / `requesterEmployeeName` | — |
| Rating lines | `COMPETENCY_NAME`, `DESCRIPTION`, `RATINGS` | Competency, justification, rating | — |
| Development lines | `IDENTIFIED_NEEDS` | Development need / `developmentNeed` | — |
| Planning lines | `OBJECTIVE` | Training objective / `trainingObjective` | — |

Map only the fields the workflow and e-mails will actually use. Confirm every column against the live cards before selecting it.

### 4.5 Map statuses and test the mapping

Select header `STATUS`. Legacy steps write title-case values, and the revamp service uses them too:

| Workflow outcome | Value V2 should store | Source / note |
|---|---|---|
| In approval | `Inprocess` | Create writes `Inprocess`; step 1 approval keeps it |
| Approved | `Approved` | Step 2 (prematurely) and step 3 in legacy; V2 must write it only at the final level |
| Rejected | `Rejected` | Any legacy step |

There is **no draft state**: the legacy form inserts the record as `Inprocess` on save. The current revamp service refuses edits while the stored value is `Inprocess`, and the client also treats `SUBMITTED` and `INPROCESS` as locked. Confirm the exact stored casing with the form team's V2 `applyStatus` handler; do not invent a `Draft` value or a numeric final status.

Test a recent record. Confirm `HEADER_ID`, evaluated employee, appraiser link, year, final rating and the three detail sets. Then **Save draft**, clear blocking items, and **Publish mapping**.

## 5. Step 3 — Email setup

**Publish the Data mapping before creating these templates.** The email editor exposes mapped header fields as `{{field.*}}` tokens. The checker accepts mapped header fields from the form's published mapping as well as explicit workflow Form-tab fields. Values from the published mapping are included in the request snapshot for email rendering. Workflow Form-tab fields are still needed when a value drives approval rules, task details, or routing.

Required order:

1. Finish and publish the Performance Appraisal data mapping.
2. Create the workflow and bind the form to **Submit**.
3. Add any values needed by approval rules and task details to the workflow Form tab; save the workflow draft.
4. Create/publish the email templates below, then select them on the workflow **Emails** tab and save the draft again.

If the workflow already exists, confirm the mapping is published and the selected form is correct in the template editor. Do not change a data-mapping key after inserting it into an email; update the email reference if a mapping key is renamed.

| Exact email placeholder | Workflow Form-tab key | Bind to mapping field |
|---|---|---|
| `{{field.employeeName}}` | `employeeName` | Header `EMPLOYEE_NAME` |
| `{{field.employeeNumber}}` | `employeeNumber` | Header `EMPLOYEE_NUMBER` |
| `{{field.jobTitle}}` | `jobTitle` | Header `JOB_TITLE` |
| `{{field.department}}` | `department` | Header `DEPARTMENT_NAME` |
| `{{field.appraisalYear}}` | `appraisalYear` | Header `YEAR` |
| `{{field.finalRating}}` | `finalRating` | Header `FINAL_RATING_TOTAL` |
| `{{field.grade}}` | `grade` | Header `ATTRIBUTE10` |

These are the seven keys used by the email bodies in this guide. They must exist as header fields in the form's published mapping, with these exact keys. The template checker and runtime use the published mapping contract for these tokens, so duplicating them as workflow Form-tab fields is unnecessary unless rules, task details, or other workflow behavior needs them.

Create templates under **Email templates → New template**. Suggested templates and recipients:

| Event | Name | Code | Recipient |
|---|---|---|---|
| Submitted | Performance Appraisal — submitted | `PA_SUBMITTED` | Requester/appraiser |
| Task assigned | Performance Appraisal — task assigned | `PA_TASK_ASSIGNED` | Current approvers |
| Rejected | Performance Appraisal — rejected | `PA_REJECTED` | Requester/appraiser |
| Approved | Performance Appraisal — approved | `PA_APPROVED` | Requester/appraiser |

Create, preview and publish each template as described in Guide 4. Insert placeholders from the palette so they match this workflow. Common placeholders include `{{form.name}}`, `{{request.reference}}`, `{{requester.name}}`, `{{task.assignee}}`, `{{level.name}}`, `{{action.actor}}`, `{{action.comment}}`, `{{link.task}}`, `{{link.form}}`, and `{{history}}`.

### Submitted — requester/appraiser

Subject
```
Submitted: {{form.name}} {{request.reference}}
```

Body
```
Hello {{requester.name}},

Your performance appraisal {{request.reference}} was submitted for approval.

Employee: {{field.employeeName}} ({{field.employeeNumber}})
Job title: {{field.jobTitle}}
Department: {{field.department}}
Appraisal year: {{field.appraisalYear}}
Final rating: {{field.finalRating}} ({{field.grade}})

View the appraisal: {{link.form}}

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

An employee performance appraisal is waiting for your approval.

Requester: {{requester.name}} ({{requester.number}})
Reference: {{request.reference}}
Employee: {{field.employeeName}} ({{field.employeeNumber}})
Job title: {{field.jobTitle}}
Department: {{field.department}}
Appraisal period: {{field.periodFrom}} to {{field.periodTo}}
Final rating: {{field.finalRating}} ({{field.grade}})
Appraiser remarks: {{field.appraiserRemarks}}
Approval level: {{level.name}}
Due: {{task.dueAt}}

Open the task: {{link.task}}
Open the appraisal: {{link.form}}

Approval history
{{history}}
```

### Rejected — requester/appraiser

Subject
```
Rejected: {{form.name}} {{request.reference}}
```

Body
```
Hello {{requester.name}},

Performance appraisal {{request.reference}} was rejected.

Rejected by: {{action.actor}}
Reason: {{action.comment}}

View the appraisal: {{link.form}}

Approval history
{{history}}
```

### Approved — requester/appraiser

Subject
```
Approved: {{form.name}} {{request.reference}}
```

Body
```
Hello {{requester.name}},

Performance appraisal {{request.reference}} has been approved.

Approved by: {{action.actor}}
Comment: {{action.comment}}

View the appraisal: {{link.form}}

Approval history
{{history}}
```

Do not build the `Approved`/`Rejected` wording on the final rating or grade. Those are evaluation results, not approval decisions.

## 6. Step 4 — Create and publish the workflow

Select **Workflows → New workflow**:

- Name: **Performance Appraisal approval**
- Code: accept the generated code
- Type: **Standard**

### Form tab

1. Bind Employee Performance Appraisal to **Submit**, scope `*` unless HR has verified an organization scope.
2. Add each field in the email-contract table in Step 3, with the exact key and published mapping field. Also add `appraisalId`, `periodFrom`, `periodTo`, and `appraiserRemarks` if they are used in the other template bodies or task details.
3. Confirm the workflow **Requester** is the appraiser employee mapped from `CREATED_BY` → `USER_ID`.
4. **Save draft now.** Verify the Form tab includes every field needed for routing/task details. Return to **Emails**, create and publish the templates from Step 3, select them on the workflow Emails tab, then save the workflow draft again. Email-only mapped fields can remain in the published mapping without being duplicated in the workflow field list.

### Approval tab

Choose **No paths** and add three sequential levels. The legacy recipients are resolved at save time from the appraiser's position, so first confirm with HR which branch applies to the records this form creates:

| Level | Legacy recipient | V2 configuration |
|---|---|---|
| 1 | MANAGER branch: the appraiser (`EVALUATED_BY`). SUPERVISOR branch: derived from the evaluated employee's employee-master row, falling back to the appraiser's supervisor. | Confirm the actual recipient on real records (read the saved `XXZP_RATING_WF_LOOKUP` row with HR/DBA), then use **Field value** on a mapped employee-number field, or the HR-approved equivalent. |
| 2 | MANAGER: employee with `POSITION_NAME='General Manager'`. SUPERVISOR: supervisor of `EVALUATED_BY`. | **Supervisor chain** (depth 1 from the appraiser field) for the SUPERVISOR branch; for the MANAGER branch use a **Role** or a verified **Named employee**, since the legacy lookup is a position name. |
| 3 | MANAGER: `POSITION_NAME='HR and Administration Manager'`. SUPERVISOR: `POSITION_NAME='HR Officer'`. | **Role** or a verified **Named employee**. Confirm the current holder and an active V2 account; a position name is not an approver identity. |

Rules for this step:

- The legacy name/position SQL can resolve several people or the wrong person (it takes one arbitrary row). Resolve every level to exactly one current employee and verify with **Who would approve?**.
- In the MANAGER branch, level 1 is the appraiser — the same person who submitted the request. HR must explicitly confirm that a requester may approve their own appraisal; otherwise get the intended first approver in writing before publishing.
- If HR requires both legacy variants for different appraisers, add **paths** keyed on a mapped, verified appraiser-position field. Do not infer the branch from a person's name or from `EVALUATED_BY` text.
- Keep **“Skip this level when its approver already approved the previous level”** enabled. Legacy skips step 2 when recipient 2 and recipient 3 are the same person.
- Use **Add person to this level** only when several people must approve together; use **Add approval level** for each sequential step.

### Rules tab

- Allow **Approve**, **Reject**, **Request information**, **Forward**, and **Reassign** as permitted by the form owner and V2 policy.
- Require a comment on Reject. Require question and answer text for Request information.
- Do not route on the final rating, grade, or department. They are appraisal content, not approval authority.
- Add deadlines/reminders only when HR supplies an SLA; escalation does not approve the request.

### Emails tab

Select the published `PA_SUBMITTED`, `PA_TASK_ASSIGNED`, `PA_REJECTED`, and `PA_APPROVED` templates for their matching events. A missing email does not stop portal tasks, but the right rail warns about missing Task assigned and Information requested templates.

### Test and publish

1. Save draft and resolve all blocking **Checks**.
2. Use **Who would approve?** with real records from both appraiser positions (manager and non-manager). Confirm requester/appraiser, the evaluated employee, and all three resolved approvers.
3. Compare the resolved level 2/3 people with the saved `XXZP_RATING_WF_LOOKUP` recipient rows for those same records; any difference is an HR decision, not a guess.
4. Simulate every level, a rejection at each level, and the duplicate-recipient case (levels 2 and 3 the same person).
5. Confirm the status stays `Inprocess` after level 1 and level 2, and becomes `Approved` only after level 3.
6. Publish the workflow version. Publishing alone does not start live approvals.

## 7. Step 5 — Go live (blocked pending form integration)

The current Performance Appraisal module has no V2 `formHandlerRegistry` registration or `workflowRuntime.submit` call. A developer must implement the submit integration — and either its own handler or the generic connection with a writable status column — as described in [Guide 8](08-FORM-INTEGRATION.md), preserving the module's HR-only access, duplicate-appraisal rule (`EMPLOYEE_NUMBER` + `YEAR`, ignoring rejected records) and the `Inprocess` edit lock. Only then can an administrator:

1. Confirm the form is active and its mapping and workflow are published.
2. Confirm legacy PRF approval is bypassed for this form/event when V2 is live; one form/event must have one active engine.
3. Select **Go live** and confirm.
4. Submit a test appraisal and verify the request, status, first task, terminal outcome, history, and email outbox.

Until that code change is deployed, do not claim the workflow is live or expect the current form's Submit button to start V2.

## 8. Legacy-to-V2 mapping

| Legacy | V2 |
|---|---|
| `XXPHP_WORKFLOW` rows with `MSG_TYPE=PRF` | V2 request, stages, tasks and immutable action history |
| Appraiser `CREATED_BY` → `XX_DIGI_EMP_MASTER` | Mapped Requester employee number |
| `XXZP_RATING_WF_LOOKUP` `RECIPIENT1/2/3_NAME/EMAIL` | Verified approver per level (field value, supervisor chain, role or named employee) |
| `ATTRIBUTE2/3/4` recipient e-mail copies | Not mapped; V2 resolves approvers and sends its own e-mails |
| Header `STATUS` (`Inprocess`, `Approved`, `Rejected`) | Form handler maps V2 `IN_PROCESS`, `APPROVED`, `REJECTED` outcomes to the verified stored values |
| Step 2 writing `Approved` before step 3 acts | Corrected: `Approved` only after the final level |
| Position/name-based recipient SQL | Stable employee numbers, roles or field values with exactly one match |
| Duplicate recipient 2 = recipient 3 skip | Duplicate-person skipping on the approval level |
| Delegation looked up then discarded | V2 delegation and task reassignment |

## 9. Common mistakes

- Reusing the Probation Evaluation workflow; the annual appraisal has three levels and different recipients.
- Treating the evaluated employee as the requester. Legacy routes from the appraiser.
- Recreating the legacy name/position matching, which can pick an arbitrary employee or the wrong role holder.
- Publishing while level 1 is the requester's own appraiser without HR's written confirmation.
- Writing `Approved` at level 2, reproducing the legacy premature-status defect.
- Inventing a draft status or a score-derived approval outcome.
- Turning on Go live before the module's status handler and submit integration exist.
- Running legacy PRF and V2 for the same Submit event.
