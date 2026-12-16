# Guide 15 — Performance Appraisal and Reward Nomination workflows in V2

This guide records the workflows found in the legacy CodeIgniter project. It covers **Employee Performance Appraisal** and **Employee Reward Nomination**. **Personal Status Change has no workflow in the legacy controller and is intentionally skipped.** These are configuration recipes; neither form should be considered live in V2 until its data mapping and submit/status integration are implemented.

## 1. Setup flow

**Register → Map data → Emails → Workflow → Go live**

Use the Workflow Manager V2 tabs **Form → Approval → Rules → Emails → Test and publish**. Follow Guides [1](01-REGISTER-A-FORM.md), [2](02-MAP-FORM-DATA.md), [4](04-EMAILS-AND-APPROVERS.md), [6](06-SIMULATE-AND-PUBLISH.md), and [8](08-FORM-INTEGRATION.md). Create templates only after the workflow Form tab is saved, so `{{field.*}}` checks can validate the selected fields.

## 2. Legacy workflow evidence

Source: `C:\xampp\htdocs\zpil_codebase\pmform_codebase`.

| Form | Legacy evidence | Workflow found? |
|---|---|---|
| Performance Appraisal / Performance Rating Form (`PRF`) | `controllers/Rating.php::add_rating` starts the approval chain; `controllers/PRFFlow.php::step1`, `step2`, `step3` process three levels and call `Workflow_model::callXXPHP_WORKFLOW`. | Yes — three sequential approvers. |
| Employee Reward Nomination (`EMF`) | `controllers/Emp_mon_flow.php::submit` starts the workflow; `::workflow` processes approval and rejection. | Yes — direct manager followed by a configured final approver, with an employee-specific one-step exception. |
| Personal Status Change | `controllers/Rec_change.php` exposes form, add, delete, employee lookup, and list only. No workflow submission/action, approval lookup, or call to `callXXPHP_WORKFLOW` was found. | **No — skip workflow setup.** Its `STATUS` field alone is not evidence of an approval workflow. |

V2 should use authenticated tasks, current employee identities, delegation and RFI handling. Do not reproduce public action links, embedded mail/action behavior, or hard-coded approver routing without owner approval.

## 3. Performance Appraisal workflow

### 3.1 Register

| Field | Suggested value |
|---|---|
| Name | Employee Performance Appraisal |
| Code | `PERFORMANCE_APPRAISAL` (reuse an existing catalogued code) |
| Module | Human Resources |
| Business owner | HR |
| Form page | Use the registered revamp route; the legacy form is `Rating` / `PRF`. |
| Event | Submit; add Resubmit only when implemented by the form team. |

### 3.2 Map data

Legacy header: `XXZP.XXZPI_HR_PA_HEADER_TAB`. Legacy detail and workflow-recipient structures are also used by `Data_model::add_rating`; confirm their exact live dictionary objects and relationships before mapping. Do not infer that the probation PAF tables are the same form: the requested Employee Performance Appraisal is the annual `PRF` route.

- Main record key: `HEADER_ID`.
- Requester: legacy stores `CREATED_BY` as the appraiser/user identity. Link to a unique current employee by the verified employee-master user ID, then assign its `EMPLOYEE_NUMBER` the **Requester** role. Validate against actual records before publishing the mapping.
- Record reference: `HEADER_ID`, unless a verified business reference exists.
- Map only fields needed by the approval form and emails. Candidate header fields evidenced in `README_performance_appraisal_form.md` include employee name/number, department, job title, appraisal year/period, appraiser comments, final rating, and `STATUS`. Confirm actual columns in the live mapping cards.
- Include rating detail rows only if approvers need them; use the real header foreign key and row key from dictionary metadata.

Legacy form creation writes `STATUS='Inprocess'` immediately, with no draft state. Workflow calls do not show a reliable canonical final status update; the legacy API README also notes that its CRUD path does not write workflow status. **Do not configure V2 status writes from assumption.** Confirm the current form handler’s status contract before publishing or going live.

### 3.3 Approval

Create one route with **three sequential levels**. Legacy `Rating::add_rating` chooses the first approver; its recipient record persists three approver identities. `PRFFlow::step1`, `step2`, and `step3` advance through recipients 1, 2, and 3. Use the saved recipient identities only if those columns are exposed and verified in the live mapping. Otherwise configure the equivalent approved employee or lookup rules in V2 after HR confirms the intended roster. Do not invent a lookup type or hard-code employee numbers from legacy SQL.

Configure the levels as:

| Level | Legacy role | V2 setup |
|---|---|---|
| 1 | `FIRST_APPROVER` | Resolve the verified first recipient identity to one current employee. |
| 2 | `SECOND_APPROVER` | Resolve the verified second recipient identity to one current employee. |
| 3 | `THIRD_APPROVER` | Resolve the verified third recipient identity to one current employee. |

The legacy model contains multiple historical/commented recipient-selection implementations. Verify which active `Data_model::add_rating` branch is deployed and compare its returned recipient values with the persisted recipient columns before setting up production routing. Do not assume the annual appraisal chain is a manager hierarchy or a particular lookup list.

### 3.4 Emails and publication

Suggested templates: Submitted to requester, Task assigned to current approver, Rejected to requester, and Approved to requester. Use common values (`{{form.name}}`, `{{request.reference}}`, `{{requester.name}}`, `{{task.assignee}}`, `{{level.name}}`, `{{action.comment}}`, `{{link.task}}`, `{{link.form}}`, `{{history}}`) and only fields saved in the Form tab. Save the workflow draft, clear checks, simulate each of the three levels, then publish. Keep Go live blocked until the form submission handler, status lifecycle, and mapped recipient source have been verified.

## 4. Employee Reward Nomination workflow

### 4.1 Register and map

| Field | Suggested value |
|---|---|
| Name | Employee Reward Nomination |
| Code | `EMPLOYEE_REWARD_NOMINATION` (reuse an existing catalogued code) |
| Module | Human Resources |
| Business owner | HR |
| Form page | Registered Employee Reward Nomination route; legacy pages are Shared Services / Production variants. |
| Event | Submit; add Resubmit only when integrated. |

Legacy header is `XXZP.XX_EMP_RATING_EOM_HEADER`; details are in `XXZP.XX_EMP_RATING_EOM_LINES` (verify exact metadata and case via live dictionary). The legacy report query joins open workflow rows by `MSG_TYPE='EMF'` and `USER_KEY=HEADER_ID`.

- Use `HEADER_ID` as the request key. Scope by the form variant only if the registered source and records distinguish it reliably.
- Legacy `Emp_mon_flow::submit` reads `CREATED_BY` for requester identity and `CREATED_BY_EMP_NUM` for direct-manager resolution. Map the saved requester employee number as the **Requester** role; do not use the nominated employee as requester.
- Include `REQUEST_NO` as Record reference if present; otherwise use the verified key.
- Map nominated employee name/number, department, position, request/activity date, department type, request description and status only as needed by the saved workflow and notifications. Add lines by the verified header relationship and stable line key.

Legacy status behavior: submission writes `INPROCESS`; final approval writes `APPROVED`; rejection writes `REJECTED`. The legacy submit guard refuses already approved or in-process requests but allows rejected requests to be reinitialized. V2 should map the exact stored values only after confirming the live form status reader and integration handler.

### 4.2 Approval

Configure two sequential levels, with the documented legacy exception:

| Route | Level 1 | Level 2 |
|---|---|---|
| Standard requester | Direct manager of `CREATED_BY_EMP_NUM` | Legacy selected a recipient based on organizational department type. The source contains department-specific employee numbers; do not copy these as V2 constants. Configure a verified lookup list/role after HR confirms its active membership. |
| Special requester | Legacy checks requester display name `Test, Supervisor` and assigns a fixed senior manager as the only step. | No second level. Do not reproduce the name-based exception; obtain HR’s V2 rule for this requester/organization before enabling it. |

The active legacy code calls `direct_manager_from_emp_id` for the standard first approver. It passes the requester to a second-approver selector whose SQL uses hard-coded employee numbers by department type. A later special case sets one approval step. These are legacy behaviors, not safe V2 defaults. Until HR verifies the intended current approver groups and the exception, keep the route in draft and do not publish it for live submissions.

### 4.3 Emails and publication

Suggested templates: Submitted to requester, Task assigned to current approvers, Rejected to requester, and Approved to requester. Use workflow Form fields and common V2 placeholders only. Save draft, resolve check findings, and simulate both standard levels and the one-step exception after routing has been confirmed. Do not enable Go live before the form writes status consistently and submits through the V2 handler.

## 5. Personal Status Change — no workflow

Skip Workflow Manager V2 registration and approval setup for Personal Status Change. Legacy `Rec_change.php` only provides form CRUD/list and employee lookup; it does not submit an approval or invoke the workflow engine. The legacy API README describes `STATUS` as form data, not proof of a workflow. Revisit only if a separate legacy approval implementation or an approved new business requirement is supplied.

## 6. Legacy references

- `pmform_codebase/controllers/Rating.php::add_rating` and `::update_rating`
- `pmform_codebase/controllers/PRFFlow.php::step1`, `::step2`, `::step3`
- `pmform_codebase/models/Data_model.php::add_rating`
- `pmform_codebase/controllers/Emp_mon_flow.php::submit` and `::workflow`
- `pmform_codebase/models/Emp_mon_model.php::getExpenseFlowRec`, `::updateRequestStatus`
- `pmform_codebase/controllers/Rec_change.php`
- `README_performance_appraisal_form.md`; `README_personal_status_change_form.md`
