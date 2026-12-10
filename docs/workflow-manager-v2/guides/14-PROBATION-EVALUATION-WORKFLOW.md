# Guide 14 — Build the Probation Evaluation workflow in V2

This guide follows the same five-step setup as [Interview Assessment](12-INTERVIEW-ASSESSMENT-WORKFLOW.md), using the legacy Probation (`EPRBF`) flow as evidence. It configures one two-level sequential approval. The revamp module now has a V2 status handler and submit/resubmit hook, but Go Live remains blocked until catalog, mapping, workflow, approver, criteria, and legacy single-engine checks are verified.

## 1. The setup flow

**Register → Map data → Emails → Workflow → Go live**

The Workflow designer tabs are **Form → Approval → Rules → Emails → Test and publish**. Mapping and workflow can be published independently; neither starts approvals until the form is integrated and Go live is confirmed. Follow Guides [1](01-REGISTER-A-FORM.md), [2](02-MAP-FORM-DATA.md), [4](04-EMAILS-AND-APPROVERS.md), [6](06-SIMULATE-AND-PUBLISH.md), and [8](08-FORM-INTEGRATION.md) for the screen controls referenced below.

The legacy route always has two sequential steps, so use **No paths**. Total rating and evaluation type are not legacy approval-routing conditions.

## 2. What the legacy system actually does

Source: `C:\xampp\htdocs\zpil_codebase\pmform_codebase` and this repository's `docs/testing/probation-legacy-comparison.md` §4 / §8.

| Legacy item | Behavior | Source |
|---|---|---|
| Submit | Starts two steps and sets `REQUEST_STATUS=INPROCESS`. It is refused when already `INPROCESS` or `APPROVED`; a rejected record may be submitted again. | `controllers/ProbationFlow.php::submit` |
| Level 1 | `Probation_Model::fetchDirectManager(USER_NAME)` resolves the direct manager of the preparer/requester saved on the evaluation. | `controllers/ProbationFlow.php::submit`; `models/Probation_Model.php::fetchDirectManager` |
| Missing manager | Legacy falls back to a fixed IT mailbox/person. | `Probation_Model.php::fetchDirectManager` |
| Level 2 | Lookup `XX_PROBATION_WF`, sequence/code `2`; active identity is held in the lookup's Meaning/Description. | `ProbationFlow.php::workflow`; `Probation_Model.php::fetchApprover` |
| Step 1 approve | Closes step 1 and assigns step 2; status remains `INPROCESS`. | `ProbationFlow.php::workflow` |
| Step 2 approve | Sets `REQUEST_STATUS=APPROVED` and notifies requester. | Same |
| Reject | Either level can reject and sets `REQUEST_STATUS=REJECTED`; requester is notified. | Same |
| Other actions | Legacy exposes Forward, Reassign and Request Information. An open RFI blocks approval decisions. Delegation can replace a recipient. | `ProbationFlow.php::workflow`; shared `Zmailer` |
| Evaluation result | Email body derives `Accepted` when `TOTAL_RATING > 70`, otherwise `Rejected`. This is separate from approver decisions. | `ProbationFlow.php::submit` and `::workflow` |

V2 should use its authenticated task actions, delegation and RFI rules, and close completed tasks correctly. Do not reproduce the legacy public action-link pattern, mail-before-commit coupling, hard-coded IT fallback, or score-derived email result as a workflow decision. The module registers its handler under the suggested code; the actual catalog entry remains unverified. Configuration does not make the form live.

## 3. Step 1 — Register the form

Open **Workflow Manager V2 → Forms → Register form**. If it is already registered, reuse that entry and its permanent code.

| Field | Suggested value |
|---|---|
| Name | Probation Evaluation |
| Code | `PROBATION_EVALUATION` (use the existing catalogued code if already registered) |
| Module | Human Resources |
| Business owner | HR |
| Form page | `/hr/recruitment/probation-evaluation/:evaluationId` |
| Event | Submit and Resubmit; the module supports both (verify the catalog event codes) |

Done when the form appears in Forms and its setup trail can open Data mapping.

## 4. Step 2 — Map the form data

Open the form → **Data mapping**. Use the live Oracle dictionary and the current revamp record source; never enter SQL in the configurator.

### 4.1 Find the record

- Main object: `XXZP.XXZP_PAF_PROBATION_HEADER` (choose the matching object exposed by the live data dictionary).
- Record key: `HEADER_ID` (one evaluation header).
- Do not use the evaluation type or employee number as the record key; multiple evaluations can share them.

### 4.2 Link the preparer/requester employee

Legacy level 1 uses the direct manager of `USER_NAME`, which the current form saves as the signed-in preparer's name. For V2, map the creator identity to a unique employee number so the **Requester** role and Supervisor chain use an ID, not a name:

| Link name | Linked from | Table | Match | Required |
|---|---|---|---|---|
| Preparer employee | Business record | `XX_DIGI_EMP_MASTER` | `CREATED_BY` = `USER_ID` | Yes |

Select the linked employee's `EMPLOYEE_NUMBER` as **Requester (employee number)**. Also map `FULL_NAME` for display. Verify on real records that `CREATED_BY` identifies the same person as `USER_NAME`/Prepared by; if not, ask the form owner to confirm the authoritative preparer field and join. Do not resolve by matching names alone.

### 4.3 Map repeating criteria

Add `XXZP.XXZP_PAF_PROBATION_LINES` as repeating rows, linked by header `HEADER_ID` = line `HEADER_ID`; select `LINE_ID` as the row key if required. Map `PARAM_NAME`, `PARAMA_NAME_AR`, and `RATING_LINE` only if approvers need criterion-level detail in the task or email.

### 4.4 Select workflow values

Select the fields from the live mapping cards. The business name becomes the field key used in the designer and `{{field.*}}` placeholders.

| From | Column | Business name / key | Role |
|---|---|---|---|
| Business record | `HEADER_ID` | Evaluation ID / `evaluationId` | Record reference if no separate reference is used |
| Business record | `FORM_NAME` | Evaluation type / `evaluationType` | — |
| Business record | `FORM_DATE` | Form date / `formDate` | Request date if appropriate |
| Business record | `EMP_NAME` | Employee name / `employeeName` | — |
| Business record | `EMP_NUMBER` | Employee number / `employeeNumber` | — |
| Business record | `JOB_T` | Job title / `jobTitle` | — |
| Business record | `DEPARTMENT` | Department / `department` | Department only if verified as V2 organization scope |
| Business record | `TOTAL_RATING` | Total rating / `totalRating` | — |
| Business record | `PREPARED_BY_CMNT` | Preparer comments / `preparerComments` | — |
| Business record | `APPROVED_BY_CMNT` | Suggestion / `suggestion` | —; it is form content, not an approval decision |
| Business record | `USER_NAME` | Prepared by / `preparedBy` | — |
| Preparer employee | `EMPLOYEE_NUMBER` | Requester employee number / `requesterEmployeeNumber` | **Requester** |
| Preparer employee | `FULL_NAME` | Requester employee name / `requesterEmployeeName` | — |
| Line rows | `PARAM_NAME`, `PARAMA_NAME_AR`, `RATING_LINE` | Criterion, Arabic criterion, rating | — |

The evaluated employee and the workflow requester are different roles. The old approval's level-1 manager comes from the preparer/requester, not the evaluated employee's manager.

### 4.5 Map statuses and test the mapping

Select `REQUEST_STATUS`. **Stored values and labels shown in the current form are different.** The revamp form normalizes the four status values to title-case display labels. Legacy workflow writes the uppercase values shown below; its report view sometimes displayed the raw value, so legacy in-progress rows could appear as `INPROCESS` rather than a clean label.

| Workflow outcome | Value V2 should store | Label shown by current Probation form | Legacy writes |
|---|---|---|---|
| Draft | `DRAFT` | Draft | Create writes `DRAFT` |
| In approval | `INPROCESS` | In process | Submit writes `INPROCESS` |
| Approved | `APPROVED` | Approved | Final approval writes `APPROVED` |
| Rejected | `REJECTED` | Rejected | Rejection writes `REJECTED` |

Confirm these exact values against the live dictionary and the form team's V2 `applyStatus` handler. The UI labels are not the values to write: for example, store `INPROCESS`, while the current form displays **In process**. Test a real evaluation and verify the requester join, employee details, criteria, and total. Then **Save draft**, clear blocking items, and **Publish mapping**.

## 5. Step 3 — Email setup

**Order matters for field-based templates.** The email checker validates `{{field.*}}` against the workflow's saved **Form** tab. If you create these templates before adding the fields in Step 4, you will get “not a field of the submitted workflow” errors even though those columns are in the data mapping. Skip the Emails trail step for now (or make templates using common values only); first create the workflow and save its Form tab with all the fields listed below. Then return here and create the field-based templates. Do not publish templates while those field checks are unresolved.

Create templates under **Email templates → New template**. Suggested templates and recipients:

| Event | Name | Code | Recipient |
|---|---|---|---|
| Submitted | Probation Evaluation — submitted | `PE_SUBMITTED` | Requester/preparer |
| Task assigned | Probation Evaluation — task assigned | `PE_TASK_ASSIGNED` | Current approvers |
| Rejected | Probation Evaluation — rejected | `PE_REJECTED` | Requester/preparer |
| Approved | Probation Evaluation — approved | `PE_APPROVED` | Requester/preparer |

Create, preview and publish each template as described in Guide 4. Insert placeholders from the palette; the workflow fields below must be added in the Form tab first. Common placeholders include `{{form.name}}`, `{{request.reference}}`, `{{requester.name}}`, `{{task.assignee}}`, `{{level.name}}`, `{{action.actor}}`, `{{action.comment}}`, `{{link.task}}`, `{{link.form}}`, and `{{history}}`.

### Submitted — requester/preparer

Subject
```
Submitted: {{form.name}} {{request.reference}}
```

Body
```
Hello {{requester.name}},

Your probation evaluation {{request.reference}} was submitted for approval.

Employee: {{field.employeeName}} ({{field.employeeNumber}})
Evaluation type: {{field.evaluationType}}
Department: {{field.department}}
Total rating: {{field.totalRating}}

View the evaluation: {{link.form}}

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

A probation evaluation is waiting for your approval.

Requester: {{requester.name}} ({{requester.number}})
Reference: {{request.reference}}
Employee: {{field.employeeName}} ({{field.employeeNumber}})
Job title: {{field.jobTitle}}
Department: {{field.department}}
Evaluation type: {{field.evaluationType}}
Total rating: {{field.totalRating}}
Preparer comments: {{field.preparerComments}}
Suggestion: {{field.suggestion}}
Approval level: {{level.name}}
Due: {{task.dueAt}}

Open the task: {{link.task}}
Open the evaluation: {{link.form}}

Approval history
{{history}}
```

### Rejected — requester/preparer

Subject
```
Rejected: {{form.name}} {{request.reference}}
```

Body
```
Hello {{requester.name}},

Probation evaluation {{request.reference}} was rejected.

Rejected by: {{action.actor}}
Reason: {{action.comment}}

View the evaluation: {{link.form}}

Approval history
{{history}}
```

### Approved — requester/preparer

Subject
```
Approved: {{form.name}} {{request.reference}}
```

Body
```
Hello {{requester.name}},

Probation evaluation {{request.reference}} has been approved.

Approved by: {{action.actor}}
Comment: {{action.comment}}

View the evaluation: {{link.form}}

Approval history
{{history}}
```

Do not add a `Accepted/Rejected` result based on the 70-point threshold to the approval subject or status. If HR wants to notify the evaluation outcome, create a separate form-owned event after confirming its business meaning.

## 6. Step 4 — Create and publish the workflow

Select **Workflows → New workflow**:

- Name: **Probation Evaluation approval**
- Code: accept the generated code
- Type: **Standard**

### Form tab

1. Bind Probation Evaluation to **Submit**, scope `*` unless HR has verified an organization scope.
2. Add the mapped fields needed by approvers: `evaluationId`, `evaluationType`, `employeeName`, `employeeNumber`, `jobTitle`, `department`, `totalRating`, `preparerComments`, and `suggestion`.
3. Confirm workflow **Requester** is the preparer employee mapped from `CREATED_BY` → `USER_ID`.
4. **Save draft now.** The email-template checker needs this saved workflow field contract. If you are using the setup trail, return to **Emails** now, create and publish the templates from Step 3, then return to this workflow's Emails tab.

### Approval tab

Choose **No paths** and add two sequential levels:

| Level | Name | Approver |
|---|---|---|
| 1 | Preparer's direct manager | **Supervisor chain**, starting from the mapped Requester |
| 2 | Probation approver | Named employee or role verified from sequence 2 of `XX_PROBATION_WF` |

The legacy lookup type is `XX_PROBATION_WF`, code 2. In the approved environment, verify its current `MEANING` and `DESCRIPTION`; identify the corresponding active employee/account or approved role. Confirm with **Who would approve?**. If the entry is a placeholder, ambiguous, inactive, or does not resolve to an account, stop and have the workflow owner specify the intended V2 role. Do not guess or use a name-only match.

Keep duplicate-person skipping enabled if available. The legacy fallback to a fixed IT identity is not a safe default for V2; missing managers should produce a visible resolution problem unless HR explicitly approves a fallback.

### Rules tab

- Allow **Approve**, **Reject**, **Request information**, **Forward**, and **Reassign** as permitted by the form owner and V2 policy.
- Require a comment on Reject. Require question and answer text for Request information.
- Keep the same two levels for every form type. Do not route on `TOTAL_RATING`; it is an evaluation result, not approval authority.
- Add deadlines/reminders only when HR supplies an SLA; escalation does not approve the request.

### Emails tab

Select the published `PE_SUBMITTED`, `PE_TASK_ASSIGNED`, `PE_REJECTED`, and `PE_APPROVED` templates for matching events. Missing email does not stop portal tasks, though checks warn when Task assigned or Information requested lacks a template.

### Test and publish

1. Save draft and resolve every blocking item in **Checks**.
2. Use **Who would approve?** with real records from each evaluation type. Confirm requester/preparer identity, its direct manager, and the verified sequence-2 recipient.
3. Simulate a missing-manager record; it must stop with a problem unless HR has approved a real fallback.
4. Confirm that score bands do not affect route or final approval status.
5. Publish the workflow version. Publishing alone does not start live approvals.

## 7. Step 5 — Go live (blocked pending operational verification)

The revamp module now registers a module-specific `formHandlerRegistry` handler and calls
`workflowRuntime.submit` through `POST /api/v1/hr/probation-evaluations/{headerId}/submit`.
The code uses the suggested `PROBATION_EVALUATION` identifier because the TEST catalog was
unreachable during implementation; reuse the catalog's permanent code and adjust the integration
if it differs. Do not create a duplicate form entry.

Before an administrator selects **Go live**:

1. Verify the permanent form code, active form entry, published mapping, and published workflow.
2. Verify the mapping targets `XXZP_PAF_PROBATION_HEADER.HEADER_ID` and the existing
   `REQUEST_STATUS` values; Returned and Cancelled return the record to `DRAFT`.
3. Verify the preparer/requester join and the two-level route, including the configured sequence-2
   approver. Do not use the evaluated employee's manager or a hard-coded fallback.
4. Have HR confirm the current criteria fallback for all five evaluation types; the older TEST
   comparison reports only Department Managers had a stored criteria set.
5. Confirm legacy Probation approval is bypassed for this form/event when V2 is live; one
   form/event must have one active engine.
6. Restore TEST access, submit a controlled evaluation, and verify requester, status, first task,
   terminal outcome, history, and queued email.
7. Only after those checks and owner approval, select **Go live** and verify the active state.

The module code does not activate V2 or write to Oracle by itself. Until these operational gates
are cleared, do not claim the workflow is live or expect a submission to start V2.

## 8. Legacy-to-V2 mapping

| Legacy | V2 |
|---|---|
| `XXPHP_WORKFLOW` rows with `MSG_TYPE=EPRBF` | V2 request, stages, tasks and immutable action history |
| `USER_NAME` preparer → direct manager | Requester employee number → Supervisor chain |
| `XX_PROBATION_WF` code 2 | Verified named employee or approved role at level 2 |
| `REQUEST_STATUS` values | Form handler maps V2 `IN_PROCESS`, `APPROVED`, and `REJECTED` outcomes to verified stored values |
| `TOTAL_RATING > 70` display result | Keep as evaluation data; never treat as workflow outcome |
| Criteria and points | Form details; not separate approval levels |

## 9. Common mistakes

- Treating the evaluated employee's manager as level 1; legacy uses the preparer/requester's manager.
- Guessing the sequence-2 lookup recipient or using name-only matching.
- Using `Accepted/Rejected` at 70 points as an approval decision.
- Reusing the Orientation, Interview, or Requisition workflow; their chains differ.
- Turning on Go live before the catalog, mapping, approver, criteria, and legacy single-engine checks pass.
- Running legacy Probation and V2 for the same Submit event.
