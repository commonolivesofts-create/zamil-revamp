# Guide 21 — Build the Business Visa Request workflow in V2

This guide configures the workflow for the **Business Visa Request** form, which requests a business visa for a visitor. The legacy CI3 project has a real approval route for this form (`BVF`). It is separate from **Business Visa Letter**, the outbound embassy letter form, which has no approval workflow.

The legacy route has four sequential approvers. Level 1 is the requester's direct manager; levels 2–4 are fixed people hard-coded in CI3. Verify the current owners for those last three levels with HR before configuring them. The current revamp Business Visa Request module does not submit to V2 or write workflow outcomes yet, so this guide prepares the configuration but does **not** make the form live.

## 1. The setup flow

**Register → Map data → Emails → Workflow → Go live**

The Workflow designer tabs are **Form → Approval → Rules → Emails → Test and publish**. Mapping and workflow can be published independently; neither starts approvals until the form is integrated and Go live is confirmed. Follow Guides [1](01-REGISTER-A-FORM.md), [2](02-MAP-FORM-DATA.md), [4](04-EMAILS-AND-APPROVERS.md), [6](06-SIMULATE-AND-PUBLISH.md), and [8](08-FORM-INTEGRATION.md) for the screen controls referenced below.

## 2. What the legacy system actually does

Sources: `C:\xampp\htdocs\zpil_codebase\pmform_codebase\controllers\Visa.php`, `controllers\visa_flow.php`, `models\Visa_model.php`, and `models\Data_model.php::Get_DM_DIRECTOR_GM_HR`.

| Legacy item | Behavior | Source |
|---|---|---|
| Save | Inserts a `XX_BUS_VISA_HEADER` row with `STATUS='DRAFT'`; request documents are rows in `XX_BUS_VISA_DOCS`. The request reference is built from division and `HEADER_ID`. | `Visa_model::Add_form` |
| Submit guard | Blocks a new workflow when status is `APPROVED`, `Approved`, `Accepted`, `Inprocess`, or `INPROCESS`. Rejected records can be submitted again. | `visa_flow.php::submit` |
| Level 1 | Direct manager of the **request creator**, resolved from `CREATED_BY` using the employee's `SUPERVISOR_NAME`. If no manager row matches, the resolver falls back to `AL ESSA, SAAD` (`saad.alessa@zamilplastic.com`). | `visa_flow.php::submit`; `Data_model::direct_manager_from_user_id` |
| Level 2 | `SAEED, MUHANNAD` (`Mohannad@zamilplastic.com`), hard-coded in the level resolver. | `Data_model::Get_DM_DIRECTOR_GM_HR` |
| Level 3 | `Alsulaim, Bader` (`bader.alsulaim@zamilplastic.com`), hard-coded in the level resolver. | Same |
| Level 4 | `AL ESSA, SAAD` (`saad.alessa@zamilplastic.com`), hard-coded in the level resolver. | Same |
| Sequence | Four sequential approval steps (`last_step=4`). Each approval sends the request to the next numbered step. | `visa_flow.php::submit`, `::workflow` |
| In-process status | Writes `INPROCESS` after the first task is created. Intermediate approvals leave the request in process. | `visa_flow.php::submit`, `::workflow`; `Visa_model::updateRequestStatus` |
| Final approval | The fourth approval writes `APPROVED`, closes the workflow, and emails the requester. The legacy code also CCs a fixed address; confirm that recipient with HR before adding an FYI in V2. | `visa_flow.php::workflow` |
| Rejection | A rejection at any level writes `REJECTED` and emails the requester. | Same |
| Approval snapshot columns | `DM_NAME/DM_APP`, `DIR_NAME/DIR_APP`, `GM_NAME/GM_APP`, and `HR_NAME/HR_APP` record legacy step names and decisions. | `Visa_model::updateApprovalStatus` |
| Attachments | Request documents are attached to legacy workflow emails. | `Visa_model::line_data`; `visa_flow.php` |

Important differences and risks:

- **Three fixed recipients are source literals.** They may be former employees or no longer own those decisions. Do not copy their names into V2 without HR confirmation and a live account check.
- **Manager source is the requester.** The visitor named on the request is not the person whose supervisor starts the route. Map the authenticated creator (`CREATED_BY`) as the V2 requester.
- **The legacy manager fallback duplicates level 4.** If the requester's manager cannot be found, CI3 assigns `AL ESSA, SAAD` at level 1; that person is also the fixed level-4 approver. V2 should stop on a missing manager unless HR explicitly approves this fallback. If approved, preserve the two separate levels unless HR decides to remove the duplicate approval.
- **No deduplication is visible in the four-step sequence.** Keep all four levels unless HR approves a duplicate-approver policy.
- **`ACCEPTED` is compatibility data.** The active legacy final-approval branch writes `APPROVED`; the submit guard and current report also recognize historical `Accepted` values. Do not make `ACCEPTED` the V2 terminal status.
- **Old step columns are not V2 history.** The current revamp repository reads these legacy workflow columns but does not write them. V2 should keep its own request history; any synchronization of the old columns needs a form integration change.
- **Old mail behavior is not the target integration.** Legacy links allow decisions from email and messages may carry passport documents. V2 tasks are authenticated; keep documents behind the form's access controls unless the security owner approves another method.

## 3. Step 1 — Register the form

Open **Workflow Manager V2 → Forms → Register form**. If the form is already registered, reuse its permanent code.

| Field | Suggested value |
|---|---|
| Name | Business Visa Request |
| Code | `BUSINESS_VISA_REQUEST` (use the existing catalogued code if already registered) |
| Module | Human Resources |
| Business owner | HR / Employee Services |
| Form page | `/hr/letters/business-visa/:requestId` |
| Event | Submit; add Resubmit if the form team wires rejected-request resubmission |

Done when the form appears in Forms and its setup trail can open Data mapping.

## 4. Step 2 — Map the form data

Open the form → **Data mapping**. Select the record and columns from the live dictionary; do not type SQL in the configurator.

### 4.1 Find the record

- Main object: `XXZP.XX_BUS_VISA_HEADER` (select the matching owner-qualified object shown by the live dictionary).
- Record key: `HEADER_ID`.
- Human reference: `REQ_NO` (the legacy form builds it from the division and header ID).
- Request documents: `XXZP.XX_BUS_VISA_DOCS`, joined by `HEADER_ID`. These are form attachments, not workflow approvers or approval steps.

### 4.2 Link the requester

The route starts with the **creator**. Legacy `CREATED_BY` stores the signed-in user's ID; it is not an employee number. Join it to `XX_DIGI_EMP_MASTER.USER_ID` and use that employee identity as the V2 requester.

| Link name | Linked from | Table | Match | Required |
|---|---|---|---|---|
| Requester employee | Business record | `XX_DIGI_EMP_MASTER` | `CREATED_BY` = `USER_ID` | Yes |
| Requester's direct manager | Requester employee | `XX_DIGI_EMP_MASTER` | `SUPERVISOR_NAME` = manager `FULL_NAME` | Required for level 1 |

Mark the linked requester's `EMPLOYEE_NUMBER` as **Requester (employee number)** and their `FULL_NAME` as **Requester (name)**. Use the V2 supervisor-chain resolver for level 1. Do not route from `VISIT_NAME`: that is the visitor, not the request creator.

### 4.3 Select workflow fields

Select only the values needed for the reference, approver resolution, task details, emails, and status. The business name becomes the key used in the workflow and `{{field.*}}` email placeholders.

| From | Column | Business name / key | Role |
|---|---|---|---|
| Business record | `HEADER_ID` | Record ID / `recordId` | Record key |
| Business record | `REQ_NO` | Request number / `requestNo` | Request reference |
| Business record | `CREATED_BY` | Creator user ID / `createdBy` | Join to requester employee; not an approver value |
| Requester employee | `EMPLOYEE_NUMBER` | Requester employee number / `requesterEmployeeNumber` | **Requester** and supervisor-chain source |
| Requester employee | `FULL_NAME` | Requester employee name / `requesterEmployeeName` | Requester display |
| Requester employee | `EMAIL_ADDRESS` | Requester email / `requesterEmail` | Requester notification |
| Business record | `DIVISION` | Division / `division` | — |
| Business record | `DEPT` | Department / `department` | — |
| Business record | `DATES` | Request date / `requestDate` | — |
| Business record | `VISIT_NAME` | Visitor name / `visitorName` | — |
| Business record | `NATION` | Nationality / `nationality` | — |
| Business record | `PROFESSION` | Profession / `profession` | — |
| Business record | `PASS_NO` | Passport number / `passportNumber` | —; include in emails only if HR approves |
| Business record | `ISSUE_DATE` | Passport issue date / `passportIssueDate` | — |
| Business record | `EXPIRY_DATE` | Passport expiry date / `passportExpiryDate` | — |
| Business record | `COMPANY_NAME` | Visitor company / `visitorCompany` | — |
| Business record | `COMING_FROM` | Coming from / `comingFrom` | — |
| Business record | `TRAVEL_ROUTE` | Travel route / `travelRoute` | — |
| Business record | `VISIT_PURPOSE` | Visit purpose / `visitPurpose` | — |
| Business record | `SAUDI_EMBASSY` | Embassy / `embassy` | — |
| Business record | `ARRIVAL_DATE` | Arrival date / `arrivalDate` | — |
| Business record | `STATUS` | Request status / `status` | Form status |

Map phone, visa-type, travel/hotel expense, and document-summary fields only if approvers or their templates need them. The expense checkboxes can contain the legacy literal `Null`; do not treat that string as an approver or a boolean without confirming the mapping. Do not use `REQUESTED_BY` as the requester identity when the linked `CREATED_BY` employee is available.

Do not use the legacy step snapshot columns (`DM_*`, `DIR_*`, `GM_*`, `HR_*`) as V2 approval state. V2 task and action history is authoritative after integration.

### 4.4 Map statuses and confirm the current record

| Workflow state | Stored value | Legacy behavior |
|---|---|---|
| Draft | `DRAFT` | New request |
| In approval | `INPROCESS` | Set when workflow is submitted; remains during intermediate approvals |
| Approved | `APPROVED` | Set by the final, level-4 approval |
| Rejected | `REJECTED` | Set by a rejection at any level |

Legacy records may also contain mixed-case values, and reports recognize historical `Accepted`/`ACCEPTED`. Keep those values readable for existing records, but configure V2's active terminal outcome as `APPROVED`.

The current revamp module permits edits while the record is `DRAFT` or `REJECTED`; keep that rule when adding the V2 submit and status handler. Test a recent request and confirm `HEADER_ID`, `REQ_NO`, requester employee, department, visitor, request status, and documents. Then **Save draft**, clear mapping errors, and **Publish mapping**.

## 5. Step 3 — Email setup

**Save the workflow Form tab before creating field-based templates.** Email checks validate `{{field.*}}` against the saved workflow field list. If the templates are created first, placeholders can be reported as missing even when the values exist in Data mapping. Use the **Insert a value** palette and publish templates only after those checks pass.

Suggested templates:

| Event | Name | Code | Recipient |
|---|---|---|---|
| Submitted | Business Visa Request — submitted | `BVR_SUBMITTED` | Requester |
| Task assigned | Business Visa Request — task assigned | `BVR_TASK_ASSIGNED` | Current approvers |
| Rejected | Business Visa Request — rejected | `BVR_REJECTED` | Requester |
| Approved | Business Visa Request — approved | `BVR_APPROVED` | Requester |

Use only mapped workflow fields. Example formats:

### Submitted — requester

Subject
```
Submitted: {{form.name}} {{request.reference}}
```

Body
```
Hello {{requester.name}},

Business Visa Request {{request.reference}} was submitted for approval.

Visitor: {{field.visitorName}}
Nationality: {{field.nationality}}
Division: {{field.division}}
Department: {{field.department}}
Visit purpose: {{field.visitPurpose}}
Arrival date: {{field.arrivalDate}}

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

A Business Visa Request is waiting for your approval.

Requester: {{requester.name}} ({{requester.number}})
Reference: {{request.reference}}
Visitor: {{field.visitorName}}
Nationality: {{field.nationality}}
Division / department: {{field.division}} / {{field.department}}
Visit purpose: {{field.visitPurpose}}
Arrival date: {{field.arrivalDate}}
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

Business Visa Request {{request.reference}} was rejected.

Rejected by: {{action.actor}}
Reason: {{action.comment}}
Visitor: {{field.visitorName}}
Visit purpose: {{field.visitPurpose}}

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

Business Visa Request {{request.reference}} has been approved.

Approved by: {{action.actor}}
Comment: {{action.comment}}
Visitor: {{field.visitorName}}
Visit purpose: {{field.visitPurpose}}
Arrival date: {{field.arrivalDate}}

View the request: {{link.form}}

Approval history
{{history}}
```

Do not place passport numbers or passport scans in email by default. Give approvers a permission-checked form link; add sensitive values only after the HR/security owner approves the template content.

## 6. Step 4 — Create and publish the workflow

Select **Workflows → New workflow**:

- Name: **Business Visa Request approval**
- Code: accept the generated code
- Type: **Standard**
- Paths: **No paths**

### Form tab

1. Bind Business Visa Request to **Submit**, scope `*` unless HR has verified an organization scope. Add **Resubmit** only when the form team implements rejected-request resubmission.
2. Add the saved fields that appear in the task and email examples above.
3. Set the requester to the employee linked from `CREATED_BY`.
4. **Save draft** before creating the field-based templates in Step 3. Return to the Emails tab after the templates are published.

### Approval tab

Add four sequential levels, keeping the legacy requester-based route:

| Level | Name | Approver |
|---|---|---|
| 1 | Requester's direct manager | **Supervisor chain**, depth 1, starting from the requester employee |
| 2 | DGM approver | **Named employee** or HR-maintained role, verified against the live database |
| 3 | GM approver | **Named employee** or HR-maintained role, verified against the live database |
| 4 | HR final approver | **Named employee** or HR-maintained role, verified against the live database |

CI3 has no approver lookup type for levels 2–4. It hard-codes `SAEED, MUHANNAD`, `Alsulaim, Bader`, and `AL ESSA, SAAD` as people. Ask HR to confirm who owns the DGM, GM, and final HR decisions now. In the Approval tab, choose each confirmed employee or a maintained role; use **Check live approver** and confirm the displayed person has an active V2 account. If HR provides a lookup instead, use the exact lookup type/code they verify in the live database—do not invent one from the old source.

Keep all four levels. The legacy route does not show duplicate-level skipping; leave automatic duplicate skipping off unless HR explicitly approves collapsing adjacent approvals. By default, a missing level-1 manager should stop with a visible check. The legacy fallback is `AL ESSA, SAAD`, who also appears at level 4; add that fallback only if HR explicitly approves it and V2 supports the required configuration. Simulate the missing-manager case and confirm the expected behavior.

### Rules tab

- Allow **Approve** and **Reject** at each approval level.
- Require a comment on Reject. Enable **Request information** only if HR confirms that requests should be returned for clarification.
- Keep **Forward** and **Reassign** only if allowed by the workflow owner and V2 policy.
- Add deadlines, reminders, or escalation only when HR provides an SLA. Escalation does not approve the request.

### Emails tab

Select the published `BVR_SUBMITTED`, `BVR_TASK_ASSIGNED`, `BVR_REJECTED`, and `BVR_APPROVED` templates for their matching events. Use the standard task and requester recipients. The legacy final approval CC is hard-coded; add an FYI only if HR confirms its current recipient and the V2 notification policy supports it.

### Test and publish

1. Save the draft and resolve every blocking **Check**.
2. Use **Who would approve?** on a recent request. Confirm level 1 resolves from the requester's employee record and levels 2–4 resolve to the HR-confirmed people or roles.
3. Simulate approvals through levels 1–4. Confirm the form status stays `INPROCESS` until level 4, then becomes `APPROVED`.
4. Simulate a rejection at each level and confirm the terminal value is `REJECTED` and the requester is notified.
5. Test a requester with no current manager and verify it stops with a visible approver-resolution problem.
6. Verify any duplicate adjacent approvers follow HR's explicit decision.
7. Publish the workflow version. Publishing alone does not start live approvals.

## 7. Step 5 — Go live (blocked pending form integration)

The current Business Visa Request API stores and reads the legacy workflow columns but does not submit requests to V2 or write approval outcomes. A form development change is required before Go live. Implement a V2 submit handler and status updates as described in [Guide 8](08-FORM-INTEGRATION.md), preserving the current record access, document permissions, and edit rule (`DRAFT` / `REJECTED` only).

Before enabling Go live:

1. Confirm the form, mapping, templates, and workflow are published.
2. Make V2 the only active approval engine for new Business Visa Request submissions; bypass the legacy `visa_flow.php` submit route for the V2 event.
3. Ensure form status updates write `INPROCESS`, `APPROVED`, and `REJECTED` to the request record, and the form no longer allows edits after submission until a rejection.
4. Submit a controlled test request and verify the first task, all four approval stages, rejection, final status, action history, emails, and permission-checked document access.
5. Only then select **Go live** and confirm.

Until that handler is deployed, leave Go live off. The published configuration is a prepared workflow and the existing form continues to have no V2 approval runtime.

## 8. Legacy-to-V2 mapping

| Legacy | V2 |
|---|---|
| `XXPHP_WORKFLOW` rows with `MSG_TYPE='BVF'`, `USER_KEY=HEADER_ID` | V2 request, four sequential levels, tasks, and action history |
| `CREATED_BY` → requester employee → `SUPERVISOR_NAME` | Requester employee link → Supervisor chain, depth 1 |
| Hard-coded level 2–4 names in `Get_DM_DIRECTOR_GM_HR` | HR-confirmed current employees or maintained roles; verify with live approver check |
| `STATUS` | `DRAFT` → `INPROCESS` → `APPROVED` / `REJECTED` |
| `DM_*`, `DIR_*`, `GM_*`, `HR_*` columns | V2 approval history; only synchronize old columns if the form team explicitly implements it |
| Passport files attached to legacy workflow email | Permission-checked form link; files remain behind the form's access controls |
| Public approval links and mail-before-update behavior | Authenticated V2 tasks and transactional outcome handling |

## 9. Forms checked and intentionally skipped

These four forms were checked in the legacy CI3 controllers and models. None calls the workflow engine or implements an approval sequence. An approval/signatory field on a printable form is not an approval workflow.

| Requested form | Legacy finding | Result |
|---|---|---|
| Salary Certificate | `Salary_cert.php` / `Salary_cert_arabic.php` save and generate certificates. The selected approval name is certificate content; there is no workflow submission or approval controller. | **No workflow guide created.** |
| Business Visa Letter | `Business_visa_letter.php` and its model manage the separate embassy-letter record; no workflow engine call or approval route. | **No workflow guide created.** |
| Tourist Visa Letter | `Tourist_visa.php` saves a selected `APPROVAL_NAME` for the letter; no workflow engine call or approval route. | **No workflow guide created.** |
| Warning Letter | `Warning_letter.php` and its model save and manage letter records/status; no workflow engine call or approval route. | **No workflow guide created.** |

## 10. Common mistakes

- Routing level 1 from the visitor rather than the employee in `CREATED_BY`.
- Copying hard-coded CI3 identities for levels 2–4 without HR confirmation and checking that they have active V2 accounts.
- Treating a chosen certificate/letter signatory as an approval workflow.
- Using `DM_APP`/`DIR_APP`/`GM_APP`/`HR_APP` as the V2 status field.
- Sending passport details or documents in email without the HR/security owner's approval.
- Turning Go live on before the Business Visa Request handler can submit to V2 and persist workflow outcomes.
