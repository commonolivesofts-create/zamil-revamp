# Overtime Requisition Slip (OTR) — Legacy CI3 Analysis

> **Purpose of this document:** A simple, complete explanation of the **Overtime Requisition Slip** in the old PHP CodeIgniter 3 application (`php-ci3-old-app`). It explains which module it belongs to, what the form does, how data is stored, and how its email approval workflow works.
>
> **Source analysed (read-only):**
> - `php-ci3-old-app/zamil_old_codebase/zpil_codebase/pmform_codebase/controllers/OTR.php`
> - `php-ci3-old-app/zamil_old_codebase/zpil_codebase/pmform_codebase/controllers/OTRFlow.php`
> - `php-ci3-old-app/zamil_old_codebase/zpil_codebase/pmform_codebase/models/OTR_model.php`
> - `php-ci3-old-app/zamil_old_codebase/zpil_codebase/pmform_codebase/views/otr.php`
> - `php-ci3-old-app/zamil_old_codebase/zpil_codebase/pmform_codebase/views/updateotr.php`
> - `php-ci3-old-app/zamil_old_codebase/zpil_codebase/pmform_codebase/views/report_otr.php`
> - Supporting code: `config/constants.php`, `helpers/all_helper.php`, `models/Workflow_model.php`, `models/Data_model.php`, `views/` shared `Zmailer` action pages

---

## 1. Which CI3 module / sub-module is this?

The legacy system has a CI3 application called **`pmform_codebase`** (served at `/pmform/`). It is the **internal forms / workflow portal** of Zamil Plastic and contains many forms (HR forms, work permits, material forms, etc.).

Inside `pmform_codebase`, the Overtime Requisition Slip is its own sub-module:

| Layer | Name / File |
| --- | --- |
| CI3 application | `pmform_codebase` (PM Forms portal) |
| Sub-module | **OTR — Overtime Requisition Slip** |
| Main controller | `controllers/OTR.php` (`class OTR`) |
| Workflow controller | `controllers/OTRFlow.php` (`class OTRFlow`) |
| Model | `models/OTR_model.php` |
| Main views | `views/otr.php` (new request), `views/updateotr.php` (view/edit/submit), `views/report_otr.php` (report) |
| Main Oracle tables | `XXPZ_OT_REQ_HEADER`, `XXPZ_OT_REQ_LINE` |
| Workflow code | `1019` (hard-coded) |
| Workflow table | `XXPHP_WORKFLOW` (`MSG_TYPE = 'OTR'`) |
| Delegation table | `XXZP.WF_DIGI_ROUTING_RULES` (`FORM_CODE = 1019`) |
| Main URL | `/pmform/index.php/otr` |
| Report URL | `/pmform/index.php/otr/report_otr` |

> **Do not confuse with `Emp_overtime`:** `controllers/Emp_overtime.php` + `models/Emp_overtime_model.php` + `views/Emp_overtime/report.php` are a separate **overtime register report** (reads `XXRPT_OVERTIME_REGISTER`). That is not the Overtime Requisition Slip workflow. Also, `OTR::report_srf()` is a leftover copy of the Stationery Request Form report and is not part of this form.

---

## 2. What is the Overtime Requisition Slip for?

It is a request form used by an employee to request **overtime approval for one or more employees**. The requester (the logged-in user) fills:

- Which business unit / division the request belongs to.
- Who the request is **from** (the logged-in employee) and **to** (their direct manager).
- A list of employees who will work overtime, with each employee's name, department, job assignment, work assignment, and the overtime date.

The slip is saved as a draft, then submitted into a **3-step email approval workflow** (with delegation support). After the final approval the request is marked **Accepted**; a rejection marks it **Rejected**.

There are **no attachments, no uploaded files, and no generated PDF** in this module. Printing is done with the browser's Print button (`window.print()`).

---

## 3. End-to-end user journey

1. **Open the form:** `/pmform/index.php/otr`.
   - If the session key `FormsSession` is missing, the user is redirected to the login page and returned after login.
2. **Requester identity is auto-filled:**
   - `From` = logged-in user's full name from `XX_DIGI_EMP_MASTER`.
   - `To` = that employee's direct manager name (from `XX_DIGI_EMP_MASTER.SUPERVISOR_NAME`).
   - Hidden requester email = logged-in user's `EMAIL_ADDRESS`.
3. **Select Division:** dropdown built from `APP_BU_INFO` (`IPP BU` or `FPP BU`).
4. **Add overtime lines:**
   - Click **+** to add a row.
   - Enter **Emp no**; on change the page calls `otr/fetch_product_details` and auto-fills **Name**, **Department**, and **Job Assignment** from `XX_DIGI_EMP_MASTER`.
   - Enter **Work Assignment** and **Date** manually (free-text fields).
5. **Save:** `OTR/insertotr` creates the header row and all line rows, then opens the saved record at `/otr/index/<header_id>`.
6. **Edit saved record:** the same record page allows editing lines (and the `From`/`To`/Division inputs), clicking **Update** (`OTR/updateotr`), adding lines, or deleting a line (trash icon → `OTR/delete_record`).
7. **Submit for approval:** on the saved record page, click **Submit** (`OTR/submitForWorkflow`).
   - The request status becomes `Inprocess`.
   - The first approver is emailed Accept / Reject / Forward / Request Information links.
8. **Approvals:** each approver clicks **Accept** or **Reject** in their email. The link goes to `OTRFlow/workflow`, which emails the next approver (or the requester) and updates the request status.
9. **Finish:** after the last step the requester is emailed and the request is `Accepted`. A rejection closes the request as `Rejected`.

---

## 4. Form layout (fields)

### 4.1 Header (`XXPZ_OT_REQ_HEADER`)

| Field on screen | Stored in | Notes |
| --- | --- | --- |
| Division (`div`) | `DIVISION` | Dropdown from `APP_BU_INFO`: `IPP BU`, `FPP BU` (BU ids, not inventory ids) |
| From (`requisition`) | `REQUEST_FROM` | Also stored in `CREATION_BY` and used as the requester name in workflow notifications |
| To (`to`) | `REQUSTED_TO` | Note the legacy column name spelling `REQUSTED_TO` |
| Requester email (`usermail`, hidden) | `REQUESTOR_EMAIL` | Used in workflow notifications / rejection emails |
| Created on | `CREATION_ON` | Set by server as `d-M-Y` |
| UUID | `UUID` | Generated on insert (`uuid_v4()`); used to read back the new `HEADER_ID` |
| Status | `STATUS` | Blank = draft, `Inprocess`, `Accepted`, `Rejected` |

Other header columns that exist in the schema and are read by the model (but **not written by the current save code**):

- Approval status columns: `PRODUCTION_MANAGER`, `PLANNING_MANAGER`, `MAINTENANCE_MANAGER`, `ADMIN_MANAGER`, `QUALITY_MANAGER`, `WHEREHOUSE_MANAGER`, `OPERATION_MANAGER`, `GENRAL_MANAGER` (legacy spelling).
- Approval date columns: `PRODUCTION_DATE`, `OPERATION_DATE`, `ADMINIS_DATE`, `GM_DATE`.
- Audit columns: `UPDATED_BY`, `UPDATED_ON`, `ATTRIBUTE1`–`ATTRIBUTE5`, `UNIQUE_NO`.

The model `insertotr()` reads POST fields `pro_mngr`, `plng_mngr`, `maint_mngr`, `adm_mngr`, `qlty_mngr`, `wher_mngr`, `oprt_mngr`, `gnrl_mngr`, but **never uses them**; the new-form view does not even render these inputs.

### 4.2 Overtime lines (`XXPZ_OT_REQ_LINE`)

| Column | Meaning |
| --- | --- |
| `HEADER_ID` | Parent request |
| `SERIAL_NO` | Line number (1, 2, 3…) / S/N |
| `EMP_NO` | Employee number |
| `RNAME` | Employee name (auto-filled) |
| `DEPARTMENT` | Department (auto-filled) |
| `JOB_ASS` | Job assignment / job title (auto-filled) |
| `WORK_ASS` | Work assignment (manual free text) |
| `CDATE` | Date (manual free text) |
| `DIVISION` | Division (written on insert only) |

Form input names are numbered: `s_num1`, `emp1`, `name1`, `dep1`, `job_assg1`, `work_assg1`, `date1`, etc. The number of rows is posted as `hidden_total_rows`.

### 4.3 Approval status panel on the saved-record page

`updateotr.php` shows three approval labels at the bottom:

| Label on screen | Read from column | Display rule |
| --- | --- | --- |
| Production Manager | `PRODUCTION_MANAGER` | `Accept` → "Accepted", `Reject` → "Rejected", else "Draft" |
| Operation Manager | `OPERATION_MANAGER` | same |
| Administration Manager | `ADMIN_MANAGER` | same |

> **Legacy inconsistency:** the active workflow code does **not** write these columns (the relevant update code in `OTRFlow.php` is commented out). Unless a database trigger or another process updates them, these three labels stay as "Draft" even after workflow approval. The workflow state is actually tracked in `STATUS` and `XXPHP_WORKFLOW`.

---

## 5. Lookup / Oracle integration

- **Logged-in employee:** `XX_DIGI_EMP_MASTER` by `USER_ID` from `FormsSession` → name, email, employee number.
- **Direct manager:** `XX_DIGI_EMP_MASTER.SUPERVISOR_NAME` looked up to get the manager's name.
- **Division list:** `APP_BU_INFO` in `config/constants.php`:
  - `IPP BU` → id `300000003618177`
  - `FPP BU` → id `300000003618190`
- **Employee auto-fill:** `otr/fetch_product_details` reads `FULL_NAME`, `JOB_TITLE`, `DEPARTMENT`, division/payroll mapping from `XX_DIGI_EMP_MASTER` for the given `emp_no` (active employees only).
- **Approval hierarchy helper `getNextUser($emp_no)`:** reads `XX_DIGI_EMP_MASTER` with self-joins to find the employee's direct supervisor and the supervisor's supervisor. The third-level approver is a **literal hard-coded employee** inside the SQL (not from a lookup table).
- **Workflow delegation:** `Workflow_model::delegatedUser($name, 1019)` checks `XXZP.WF_DIGI_ROUTING_RULES` for an active delegation (`BEGIN_DATE`–`END_DATE`, `STATUS = 'active'`, `FORM_CODE = 1019`).

---

## 6. Attachments & PDF

- **None.** This module has no file upload, no `XXZP_ALL_ATTACHMENTS` usage, no mPDF/HTML attachment view, and no PDF stored in `pdf_forms/`.
- Both forms include `enctype="multipart/form-data"` and the controllers load `phpmailer_lib`, but no files are attached to emails.
- Emails are **HTML notification messages only** (with action links).
- Printing is browser side (`window.print()`), with print CSS in the views.

---

## 7. Reports & exports

- **Report page:** `/pmform/index.php/otr/report_otr` → `OTR_model::getOTRFormData()`.
- Query: selects `HEADER_ID`, `REQUEST_FROM`, `REQUSTED_TO`, `CREATION_BY`, `CREATION_ON`, `STATUS`, `DIVISION` from `XXPZ_OT_REQ_HEADER` ordered by `HEADER_ID` descending.
- **Columns:** Header ID, Requested From, Requested To, Created By, Created On, Status, Division.
- **Status colour:** `Inprocess` (blue), `Accepted` (green), `Rejected` (red); other values (blank draft) default black.
- DataTables with 25 rows per page, sorted newest first by default.
- Clicking any row opens `/otr/index/<header_id>` (the saved-record page).
- No CSV/Excel export exists for OTR in this code (the DataTables export JS references in the views are commented out / no export button is wired).

---

## 8. Workflow — how it works

The workflow is **email-driven** and stored in the shared **`XXPHP_WORKFLOW`** table under **`MSG_TYPE = 'OTR'`** (`MSG_NAME = 'Overtime Reuisition Slip'`), form code **`1019`**, with a fixed length of **3 steps**.

### 8.1 The three approval steps

| Step | Role / recipient source | Recipient source in code |
| --- | --- | --- |
| 1 | First approver | Computed on submit from the requester's department/organization name (fixed recipients per department), otherwise the requester's direct manager |
| 2 | Next-level manager | `getNextUser(EMP_NO)` → `APP_2` (the requester's supervisor's supervisor) |
| 3 | Final approver | `getNextUser(EMP_NO)` → `APP_3` (a literal fixed employee hard-coded in the SQL) |

For every step, before emailing, the code calls `Workflow_model::delegatedUser($name, 1019)` and, if an active delegation exists, sends the notification to the delegate instead and records `IS_DELEGATED = '1'` / `DELEGATED_FOR` on the workflow row.

> **Submit recipient quirk:** at the end of the recipient-selection block in `OTR::submitForWorkflow()`, the recipient email variable is unconditionally overwritten with a **fixed address hard-coded in the controller** (appears to be a test override). That means the first approval email is actually sent to that fixed address, even though the workflow row and email body store the computed recipient name/email. Treat this as legacy behaviour to fix in a revamp.

### 8.2 Simple flow diagram

```text
Requester saves form (STATUS blank, draft)
        |
        v
Click Submit (OTR::submitForWorkflow)
  - guard: STATUS must be null; otherwise returns "exist"
  - pick step-1 recipient (department rule / direct manager)
  - apply delegation (form code 1019)
  - email recipient (Accept / Reject / Forward / Request Info links)
  - insert XXPHP_WORKFLOW row:
      MSG_TYPE = 'OTR', CURRENT_STEP = 1, NEXT_STEP = 2,
      NUMBER_OF_STEPS = 3, STATUS = 'Open'
  - set header STATUS = 'Inprocess'
        |
        v
Step 1 (CURRENT_STEP = 1) clicks Accept
  - close notification 1 as Accept
  - next recipient = APP_2 (skip-level manager), delegation check
  - email step 2 with action links
  - insert workflow row for CURRENT_STEP = 2, NEXT_STEP = 3
        |
        v
Step 2 (CURRENT_STEP = 2) clicks Accept
  - close notification 2 as Accept
  - next recipient = APP_3 (fixed employee), delegation check
  - email step 3 with action links
  - insert workflow row for CURRENT_STEP = 3, NEXT_STEP = 4
        |
        v
Step 3 (CURRENT_STEP = 3 = last)
  - close notification 3
  - email requester (status "Accepted" message, form link)
  - insert a workflow row (recipient = requester)
  - close that new row and set header STATUS = 'Accepted'
```

### 8.3 Rejection behaviour

- **Reject at step 1 or step 2** (`action = 0`, `current_step < last_step`):
  - The current workflow row is closed as Reject.
  - A rejection email is sent to the requester (`REQUESTOR_EMAIL` from the notification row).
  - Header `STATUS` is set to `Rejected`.
  - No further approval email is sent.
- **Reject at step 3** (the last step):
  - The code does **not** check `action` in the `current_step == last_step` branch. It sends the requester the "Accepted" message, inserts the closing workflow row, and sets `STATUS = 'Accepted'` even if the link was Reject. This is a legacy bug to be aware of.

### 8.4 Key workflow rules

- **Start guard:** `OTR::submitForWorkflow()` checks header `STATUS`; if it is not null (meaning already `Inprocess`, `Accepted`, or `Rejected`), it returns `"exist"` and does not resubmit. There is no explicit draft-only edit lock elsewhere.
- **Step tracking:** `XXPHP_WORKFLOW.CURRENT_STEP` drives the logic; `NUMBER_OF_STEPS` is stored as `3` from `last_step`. `OTRFlow` computes `next = current + 1` and closes the current notification through `Data_model::updateWorkflowStatus($group_id, $noti_id, $action)`:
  - `action = 1` → `MAIL_STATUS = 'Accept'`
  - `action = 0` → `MAIL_STATUS = 'Reject'`
  - also sets `STATUS = 'Close'` and `END_DATE = today`.
- **Next recipient lookup:** `OTRFlow` reads the header by `header-id`, finds `EMP_NO` by matching header `CREATION_BY` to `XX_DIGI_EMP_MASTER.FULL_NAME` (where `USER_ID != 0`), then calls `getNextUser($emp_no)`.
- **Delegation:** checked for each next recipient before emailing; if found, the recipient name/email are replaced by the delegate and the workflow row is flagged `IS_DELEGATED = '1'`.
- **Forward / Reassign / Request Information (RFI):** the email links point to shared `Zmailer` controllers (`index.php/Zmailer/forward...`, `index.php/Zmailer/request_information...`), not OTR-specific code. `Workflow_model` provides RFI helpers (`add_question`, `add_answer`, `update_answer_param`, `check_RFI_mode`) used by the shared flow.
- **Closed requests:** if the notification row `STATUS` is not `Open`, `OTRFlow::workflow()` simply responds "Request Closed".
- **No PDF / no attachments:** unlike MDF, no PDF is generated or attached at any step.
- **History:** OTR does not render a notification-history table in its emails (unlike MDF).

### 8.5 Workflow status values

- Header `STATUS`: blank (Draft), `Inprocess`, `Accepted`, `Rejected`
- `XXPHP_WORKFLOW.STATUS`: `Open` → `Close`
- `XXPHP_WORKFLOW.MAIL_STATUS`: `Accept`, `Reject` (set by `updateWorkflowStatus`)
- Legacy header approval columns (`PRODUCTION_MANAGER`, `OPERATION_MANAGER`, `ADMIN_MANAGER`, etc.): `Accept` / `Reject` / blank by convention, but **not updated by the current workflow code**

---

## 9. Controller actions (URL map)

| URL / action | Method | What it does |
| --- | --- | --- |
| `OTR/index` (no id) | GET | New OTR form; requires `FormsSession` (else redirect to login) |
| `OTR/index/<header_id>` | GET | Saved record page (`updateotr.php`) with header + lines (no session guard) |
| `OTR/insertotr` | POST | Save new header + lines, redirect to saved record |
| `OTR/updateotr` | POST | Update existing lines / insert new lines for a header (header fields are **not** updated) |
| `OTR/delete_record` | GET | Delete one line by `header_id` + `line_id` (SERIAL_NO) |
| `OTR/insert` → `OTR/getDetailsByCode` | POST (AJAX) | Item details by code + division (dead/leftover in OTR views) |
| `OTR/getLovForDivision` | POST (AJAX) | Item code list by division (dead/leftover in OTR views) |
| `OTR/fetch_product_details` | POST (AJAX) | Employee name / job title / department by `emp_no` |
| `OTR/submitForWorkflow` | GET (AJAX) | Submit draft into workflow: email step 1, insert workflow row, status `Inprocess` |
| `OTRFlow/workflow` | GET | Handle approve (`action=1`) / reject (`action=0`) from email or link |
| `OTR/report_otr` | GET | OTR report list (no session guard) |
| `OTR/report_srf` | GET | Leftover stationery report action, not part of OTR |
| `Zmailer/forward`, `Zmailer/request_information` | GET/POST | Shared workflow email actions (Forward / RFI) |

---

## 10. Database summary

### Tables owned/used for writes

- **`XXPZ_OT_REQ_HEADER`** — one row per request (division, from, to, created by/on, requester email, status, UUID, legacy approval columns).
- **`XXPZ_OT_REQ_LINE`** — one row per overtime employee line belonging to a header.
- **`XXPHP_WORKFLOW`** — one row per workflow notification/step (`MSG_TYPE = 'OTR'`, `USER_KEY = header_id`, `FORM_HEADER_ID = header_id`, `MSG_NAME = 'Overtime Reuisition Slip'`).
- **`XXZP.WF_DIGI_ROUTING_RULES`** — read for active delegation rules with `FORM_CODE = 1019`.

### Reference / read-only tables

- `XX_DIGI_EMP_MASTER` (employee details, supervisor name, email, department/organization name, job title, user id)
- `XX_DIGI_EMP_DETAILS` (fallback names in workflow / delegation helpers)
- `XX_DIGI_PERSON_INFO` / `XX_DIGI_ASSIGNMENT_INFO` / `XX_DIGI_ORG_INFO` (used by `getDepartmentByName`)
- `XX_DIGI_ITEM_MASTER` / `CST_ITEM_COST_TYPE_V` (only for leftover item-code methods, not used by the OTR form UI)

---

## 11. Notable legacy behaviours / things to watch when replacing it

These are facts from the code, useful for any revamp or migration:

1. **Hard-coded step-1 override:** after computing the department/direct-manager recipient, `OTR::submitForWorkflow()` overwrites the recipient email with a fixed hard-coded address. The first approval email always goes there. The computed recipient is still stored on the workflow row.
2. **Hard-coded recipients:** department-based routing uses fixed people for Supply Chain Warehouse, QC/QA, Production Management, Production Injection/Assembly/Planning, and Maintenance departments; the step-3 approver is a literal employee hard-coded in `getNextUser()` SQL.
3. **Step progression skips APP_1:** `getNextUser()` selects the direct supervisor as `APP_1`, but `OTRFlow` uses `APP_2` after step 1 and `APP_3` after step 2; `APP_1` is never emailed by the workflow.
4. **Last-step reject bug:** rejecting at step 3 still marks the request `Accepted` and emails the requester the "Accepted" message because the final branch ignores `$action`.
5. **Display-only approval columns:** `updateotr.php` reads `PRODUCTION_MANAGER`, `OPERATION_MANAGER`, `ADMIN_MANAGER`, but the workflow never updates them; they stay "Draft" unless changed elsewhere.
6. **Update does not save header:** `OTR_model::updateotr()` only handles lines. Editing Division / From / To on the saved page and clicking Update does not persist those header changes.
7. **Update path debug output:** `updateotr()` echoes every generated SQL statement to the response before redirecting.
8. **No edit lock:** records can still be edited after submission; the only status guard is in `submitForWorkflow()` (cannot submit if `STATUS` is not null).
9. **Thin authorization:** only the new-form `index` checks `FormsSession`. Saved-record edit, report, insert, update, delete, and submit actions have no visible session/role guard. There is no backend per-role permission check and no CSRF token in the views/forms.
10. **String-built SQL:** most queries build SQL by concatenating POST/GET/URI input instead of bind variables (some helpers use bindings). `EMP_NO` in the line update/insert SQL is unquoted; an empty or non-numeric value can break the statement.
11. **Hard-coded SMTP credentials** appear in `OTR.php` and `OTRFlow.php` (not reproduced here). Do not copy them into new code.
12. **Typos in identifiers:** `MSG_NAME 'Overtime Reuisition Slip'`, column `REQUSTED_TO`, `GENRAL_MANAGER`, `WHEREHOUSE_MANAGER` — keep in mind when mapping or migrating data.
13. **Leftover copy-paste code:** item-code/cost JS (`#drpSP`, `getDetailsByCode`, `getLovForDivision`, `.getTotalCost`, `.calc-value`, `#browsers`) and `report_srf()` reference fields/tables not rendered by OTR. `updateotr.php` reads `$record['ORG_ID']` and `$record['div']`, which are not returned by `getHeaderDataByID()` (it returns `DIVISION`), so the saved Division dropdown may not pre-select correctly.
14. **Empty lookup:** `type_name`/`lookup` is stored as an empty string in the workflow row; the older `getRecepient()` lookup helper is present but unused.
15. **No PDF/attachments:** only HTML emails and browser print. Do not assume OTR has the same PDF/attachment flow as MDF.
16. **No `OTR` report export:** DataTables export scripts are loaded/commented out, but no export endpoint or button is wired in the OTR views.
17. **URL casing:** code links mix `/otr/...` and `/OTR/...` (e.g., `index.php/OTR/...` in AJAX calls, lowercase in links); keep the routing behaviour in mind when migrating.
18. **Unrelated module:** `Emp_overtime` is an overtime register report, not this requisition slip.

---

## 12. Quick glossary

| Term | Meaning |
| --- | --- |
| **OTR** | Overtime Requisition Slip |
| **IPP BU / FPP BU** | The two business units / divisions |
| **S/N** | Serial number of a line in the table |
| **RFI** | Request For Information (workflow clarification before approval) |
| **Forward / Reassign** | Sending the approval task to another person through shared `Zmailer` actions |
| **XXPHP_WORKFLOW** | Shared legacy workflow notification table |
| **FormsSession** | CI3 session key that identifies the logged-in form user |
| **Delegation** | Active routing rule in `XXZP.WF_DIGI_ROUTING_RULES` that redirects a step to a delegate |

---

*Document created from read-only analysis of the legacy CI3 code. No application code was modified.*
