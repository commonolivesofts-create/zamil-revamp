# Recycling Request Form (Material Recycle / Re-grind Form — SOF) — Legacy CI3 Analysis

> **Purpose of this document:** A simple, complete explanation of the **Recycling Request Form** in the old PHP CodeIgniter 3 application (`php-ci3-old-app`). In the live legacy code it is called the **Material Recycle (Re-grind) Form**, and in the code its short name is **`sof`**. This document focuses on what is specific to the recycling form; the shared code and mechanics are also explained in `docs/old_forms/material_disposal_form.md`.
>
> **Source analysed (read-only):**
> - `php-ci3-old-app/zamil_old_codebase/zpil_codebase/pmform_codebase/controllers/MDF.php`
> - `php-ci3-old-app/zamil_old_codebase/zpil_codebase/pmform_codebase/controllers/MDFFlow.php`
> - `php-ci3-old-app/zamil_old_codebase/zpil_codebase/pmform_codebase/models/MDF_model.php`
> - `php-ci3-old-app/zamil_old_codebase/zpil_codebase/pmform_codebase/views/mdf.php`
> - `php-ci3-old-app/zamil_old_codebase/zpil_codebase/pmform_codebase/views/update-mdf.php`
> - `php-ci3-old-app/zamil_old_codebase/zpil_codebase/pmform_codebase/views/report_mdf.php`
> - `php-ci3-old-app/zamil_old_codebase/zpil_codebase/pmform_codebase/views/mdf/mdf-attachment.php`
> - Historical (not active): `views/mdf-old.php`, `views/update-mdf-old.php`, `controllers/MDF-old.php`
> - Supporting code: `config/constants.php`, `helpers/all_helper.php`, `models/Workflow_model.php`, `controllers/Zmailer.php`

---

## 1. Which CI3 module / sub-module is this?

The legacy system has a CI3 application called **`pmform_codebase`** (served at `/pmform/`). It is the **internal forms / workflow portal** of Zamil Plastic and contains many forms (HR forms, work permits, material forms, etc.).

Inside `pmform_codebase`, the recycling form does **not** have its own controller, model, tables, or workflow code. It is a **second path inside the shared Material Disposal Form (MDF) module**:

| Layer | Name / File |
| --- | --- |
| CI3 application | `pmform_codebase` (PM Forms portal) |
| Sub-module | **Recycling Request Form / Material Recycle (Re-grind) Form — `sof`** (inside the shared MDF module) |
| Main controller | `controllers/MDF.php` (`class MDF`) — shared with MDF |
| Workflow controller | `controllers/MDFFlow.php` (`class MDFFlow`) — shared with MDF |
| Model | `models/MDF_model.php` — shared with MDF |
| Main views | `views/mdf.php` (new), `views/update-mdf.php` (view/edit/submit), `views/report_mdf.php` (report), `views/mdf/mdf-attachment.php` (PDF HTML) |
| Main Oracle tables | `XXZP.XXZP_MDF_HEADER`, `XXZP.XXZP_MDF_LINES`, `XXZP.XXZP_ALL_ATTACHMENTS` |
| Workflow code / tables | `XXPHP_WORKFLOW` (`MSG_TYPE = 'MDF'`), `XXZP.WF_DIGI_ROUTING_RULES` (`FORM_CODE = 1018`) |
| Workflow form code | `1018` |
| New recycling form URL | `/pmform/index.php/mdf/sof` |
| Saved record URL | `/pmform/index.php/mdf/index/<header_id>` (or `/mdf/sof/<header_id>`) |
| Report URL | `/pmform/index.php/mdf/report_sof` |

### Important: Recycling and MDF share the same code and tables

| Form | On-screen title (live code) | Short name | `TYPE_OF_FORM` | Control number |
| --- | --- | --- | --- | --- |
| Material Disposal Form | Material Disposal Form | `mdf` | `mdf` | `ZPI.LWH.FM.10` |
| Recycling Request Form | Material Recycle (Re-grind) Form | `sof` | `sof` | `ZPI.LWH.FM.11` |

Which form a saved record belongs to is decided mainly by **`XXZP_MDF_HEADER.FORM_TYPE`**:

- **Disposal (MDF) request types:** `sell`, `dispose`, `quality dispose`, `qa-hold`, `qa-return`
- **Recycling (SOF) request types:** `crf-return`, `reject-material`, `npi`, `expired`

The same list drives the request-type dropdown, the report split (`report_mdf` vs `report_sof`), the PDF title/control number, and the workflow skip rule. The workflow code is shared and the PDF file name becomes `Material_Disposal_form_...` for disposal and `Material_Recycle_Form_...` for recycling.

### Naming history ("Recycling Request Form")

The name **"Recycling Request Form"** comes from the previous generation of the same screens (`views/mdf-old.php`, `views/update-mdf-old.php`):

- In `mdf-old.php`, the page title/header changed to "Recycling Request Form" when `form_type == 'sof'`.
- In `update-mdf-old.php`, the title changed to "Recycling Request Form" for `qa-hold` and `qa-return` records (an older, different type grouping).
- That older page used the old division values (`ZPI` / `Z3P`) and hard-coded reviewer/approver names.

The current active code renames the recycling form to **"Material Recycle (Re-grind) Form"** and uses the `FORM_TYPE` list above. The `*-old` files are **not used** by the active controller and should not be treated as current behaviour. When someone says "Recycling Request Form", they mean this `sof` recycling path.

---

## 2. What is the Recycling Request Form for?

It is a request form used to get approval for **recycling / re-grinding material** owned by a division — material returned from a Customer Return Form (CRF), rejected material, non-performing inventory, or expired material.

A requester lists the material items (code, quantity, cost, reason) and attaches supporting files. Finance records the financial values (Book Value, Value, Gain/Loss). The request then goes through the shared six-step email approval workflow.

### Recycling request types

| Request type value | Meaning (simple) |
| --- | --- |
| `crf-return` | Material returned through a Customer Return Form |
| `reject-material` | Rejected material |
| `npi` | NPI — Non-Performing Inventory |
| `expired` | Expired material |

> These four values are the recycling types; **any other `FORM_TYPE` outside the disposal list** is also treated as recycling by the report/PDF/workflow classification.

---

## 3. End-to-end user journey

1. **Login:** User must have a valid `FormsSession`. Otherwise they are redirected to `/pmform/login`.
2. **Open new recycling form:** `/pmform/index.php/mdf/sof`.
3. **Fill header:**
   - Type (recycling type: CRF Return, Reject Material, NPI, Expired Material)
   - Division / Business Unit (`IPP BU` or `FPP BU`)
   - Date / Filled-on date
   - Reference number — auto-generated as `<BU name>-<next header id>`
   - Requester attachment(s) (file upload)
   - `TYPE_OF_FORM` hidden field is set to `sof` by the `/sof` page.
4. **Add line items:**
   - Code (autocomplete from Oracle item master for the selected division)
   - Description, UoM, Unit Cost (auto-filled from item master/cost table)
   - Sub-inventory and on-hand quantity (fetched from Oracle on-hand table)
   - Quantity — UI checks it cannot exceed on-hand
   - Total Cost = Quantity × Unit Cost
   - Remarks / reason
5. **Finance section:**
   - Book Value (sum of line total costs), Book Value comments
   - Value (SAR), Value comments
   - Gain/Loss (= Value − Book Value), Gain/Loss comments
   - "Require EMT and EVP for Group approval" checkbox (`IS_REQUIRED`)
   - Finance/account users can edit these; other users see them read-only.
6. **Save:** `MDF::insertmdf()` creates the header and lines and uploads files. Opens the saved record at `/mdf/index/<header_id>`.
7. **Edit:** Before the request is `Inprocess`, the requester or direct manager can update the header/lines/files (`MDF::updatemdf()`); once in process, updates are blocked with "Request Is Inprocess Cannot Update Data".
8. **Submit for workflow:** Click **Submit** → `MDF::submitForWorkflow()` → generates the recycling PDF, sends email to the first approver, creates workflow records, sets status to `Inprocess`.
9. **Approvals:** Approvers click **Approve / Reject / Forward / Reassign / Request Information** from the email, handled by `Zmailer` and `MDFFlow::workflow()`.
10. **Finish:** After final approval the request is `Accepted`, requester is notified, Finance is copied, and the record is closed. A rejection at any step sets `Rejected` and closes the request.

---

## 4. Form layout (fields)

The recycling form uses the **exact same fields, layout, and tables as MDF**; only the title, control number, request-type list, report path, PDF file name, and workflow path differ. The full field details are in `docs/old_forms/material_disposal_form.md`; the summary is repeated here so this document stands alone.

### 4.1 Header (`XXZP_MDF_HEADER`)

| Field | Stored in | Notes |
| --- | --- | --- |
| Form type (`mdf` or `sof`) | `TYPE_OF_FORM` | Hidden field; set from the page used to open the form (`/sof` → `sof`) |
| Request type | `FORM_TYPE` | Recycling list: `crf-return`, `reject-material`, `npi`, `expired` |
| Division / BU | `DIVISION` | Oracle BU id: `300000003618177` = IPP BU, `300000003618190` = FPP BU |
| Filled on date | `FILLED_ON` | `d-M-Y` |
| Reference number | `REFERENCE_NUMBER` | Auto-filled by JS as `IPP BU-<id>` or `FPP BU-<id>` |
| Requested by (user id) | `REQUESTED_BY` | From session |
| Requestor name | `REQUESTOR_NAME` | From employee master |
| Requestor email | `ATTRIBUTE4` | Hidden field |
| Reviewed by (direct manager) | `REVIEWED_BY` / `ATTRIBUTE5` | Direct manager name from employee supervisor |
| Direct manager email | `DIRECT_MANAGER_EMAIL` | Used for workflow email |
| Approved by | `APPROVED_BY` | Stored but largely legacy/hard-coded in the view |
| Status | `REQUEST_STATUS` | Blank = draft, `Inprocess`, `Accepted`, `Rejected` |
| Admin file list | `FILE_PATHS` | Comma-separated admin attachment names |
| Generated PDF | `PDF_FORM_FILE` | PDF file name in `pdf_forms/` |
| UUID | `UUID` | Used after insert to fetch the new `HEADER_ID` |

### 4.2 Line items (`XXZP_MDF_LINES`)

| Column | Meaning |
| --- | --- |
| `HEADER_ID` | Parent record |
| `LINE_NUMBER` | Line order (1, 2, 3…) |
| `SERIAL_NUMBER` | S/N shown to user |
| `CODE` | Oracle item code (`SEGMENT1`) |
| `DESCRIPTION` | Item description |
| `QUANTITY` | Requested quantity |
| `UOM` | Unit of measure |
| `UNIT_COST` | Cost per unit |
| `TOTAL_COST` | Quantity × unit cost |
| `REMARKS` | Reason / remark |
| `SUBINV` | Selected sub-inventory |
| `ONHAND` | On-hand quantity for that sub-inventory |

### 4.3 Finance fields (header)

| Column | Meaning |
| --- | --- |
| `BOOK_VALUE` | Book value (SAR) |
| `BOOK_VALUE_COMMENTS` | Finance comment |
| `VALUE_VALUE` | Value (SAR) |
| `VALUE_COMMENTS` | Finance comment |
| `GAIN_LOSS_VALUE` | Gain/Loss (Value − Book Value) |
| `GAIN_LOSS_COMMENTS` | Finance comment |
| `IS_REQUIRED` | `Yes` if "Require EMT and EVP for Group approval" checkbox is ticked; adds an extra EMT/EVP approval block on the PDF |

**Cost visibility rule:** If the logged-in user is the requester or the direct manager (`flag_of_hide = 1`), unit cost, total cost, book value, value, and gain/loss are masked as `***` in the UI/PDF. Finance/account users can edit the finance section; other users cannot.

### 4.4 Approval fields (header)

Six status/date pairs track the workflow (same columns for MDF and recycling):

| Column group | Workflow step |
| --- | --- |
| `DIRECT_MANAGER_STATUS` / `_DATE` | Step 1 — Direct Manager |
| `OP_MANAGER_STATUS` / `_DATE` | Step 2 — QHSE Manager |
| `ACC_SUP_STATUS` / `_DATE` | Step 3 — DGM / Operations Manager |
| `ACC_MANAGER_STATUS` / `_DATE` | Step 4 — Senior Accountant |
| `VP_FINANCE_STATUS` / `_DATE` | Step 5 — Finance Manager |
| `GENERAL_MANAGER_STATUS` / `_DATE` | Step 6 — General Manager |

Each status stores `Accept` or `Reject` (blank/draft before action). The column names are historical and do not always match the business role name exactly — the step-to-column mapping is fixed in `MDFFlow.php`.

### 4.5 Control number and version on the form

| Item | Recycling form | MDF (for comparison) |
| --- | --- | --- |
| Title | Material Recycle (Re-grind) Form | Material Disposal Form |
| Control Number | `ZPI.LWH.FM.11` | `ZPI.LWH.FM.10` |
| Version | `1.1` | `1.1` |
| Revision Date | `15 Apr 2019` | `15 Apr 2019` |

The PDF HTML (`mdf-attachment.php`) chooses `ZPI.LWH.FM.11` when `FORM_TYPE` is `crf-return`, `expired`, `npi`, or `reject-material`.

---

## 5. Lookup / Oracle integration

The recycling form reads the same Oracle inventory and employee data as MDF for the selected division:

- **Item code list:** `XX_DIGI_ITEM_MASTER` filtered by `ORGANIZATION_ID` mapped from the BU (`APP_BU_INFO` in `config/constants.php`):
  - IPP BU (`300000003618177`) → inventory org `300000003595398`
  - FPP BU (`300000003618190`) → inventory org `300000003595383`
- **Item details:** description, UoM (`NVL(WEIGHT_UOM_CODE,'Kg')`), and unit cost from `XX_DIGI_ITEM_MASTER` + `XX_DIGI_ITEM_COST`.
- **Sub-inventories & on-hand:** `XX_DIGI_ITEM_ONHAND_QTY` grouped by `SUBINVENTORY_CODE`.
- **Employees / managers:** `XX_DIGI_EMP_MASTER`, `XX_DIGI_PERSON_INFO`.
- **Digital signatures:** `XXZP_EMP_DIGITAL_SIGN` (loaded by `recipient_signatures()`, though the current attachment PDF does not actually render them).

---

## 6. Attachments & PDF

- Requester attachments are uploaded to `./files/` and recorded in `XXZP_ALL_ATTACHMENTS` with **`FORM_NAME = 'MDF'`** (same tag for MDF and recycling) and `FORM_HEADER_ID = header id`.
- Admin/Finance attachments are uploaded to `./files/` and listed in `XXZP_MDF_HEADER.FILE_PATHS` (comma-separated).
- Allowed extensions: images, txt, doc/docx, pdf, xls/xlsx, csv, html, ppt/pptx, odt.
- On workflow submission, an HTML attachment view (`mdf/mdf-attachment.php`) is rendered with **mPDF** into `pdf_forms/`:
  - Recycling: **`Material_Recycle_Form_<header_id>_<timestamp>.pdf`**
  - Disposal: `Material_Disposal_form_<header_id>_<timestamp>.pdf`
- The PDF filename is stored in `XXZP_MDF_HEADER.PDF_FORM_FILE`. On later workflow steps the same file is regenerated so approval statuses stay current, and it is emailed together with the requester's files.
- PDF footer: "This is a computer-generated document. No signature is required" plus the Dammam address.

---

## 7. Reports & exports

- **Recycling report:** `/pmform/index.php/mdf/report_sof` → `MDF::report_sof()` → `MDF_model::getSofFormData()` → records where `FORM_TYPE NOT IN ('sell','dispose','quality dispose','qa-hold','qa-return')`.
- Uses the shared `views/report_mdf.php` with the page title **"Material Recycle (Re-grind) Form"**; the "Request Form" nav button links back to `/mdf/sof`.
- **Columns:** `#`, Type, Ref#, Creation Date, Requester, Division, Status, Pending At, Start Date, End Date, Last Action.
- **Division display:** decoded as `IPP` / `FPP` from the BU id.
- **Status display:** blank → `Draft`, `Inprocess` → `Inprocess`, `Accepted`/`Approved` → `Approved`, otherwise `Rejected`.
- **Pending At:** comes from the open row in `XXPHP_WORKFLOW` for `MSG_TYPE = 'MDF'`.
- **Last Action:** derived from the latest closed workflow row (user + Approved/Rejected).
- Clicking a row opens the record at `/mdf/index/<header_id>`.
- **Line-item CSV export:** `MDF::export_to_csv?header_id=<id>` exports S/N, Code, Description, Subinv, Quantity, UOM, Unit Cost, Total Cost, Remarks (file name prefix `MDF_REPORT`; shared with MDF).

---

## 8. Workflow — how it works

The workflow is email-driven and stored in the shared **`XXPHP_WORKFLOW`** table under **`MSG_TYPE = 'MDF'`**, form code **`1018`**. Recycling and disposal use the same workflow controller and the same six-step path; the only difference is the **QHSE skip rule**.

### 8.1 The six approval steps (recycling uses all six)

| Step | Role (business name) | Header status column | Recipient source |
| --- | --- | --- | --- |
| 1 | Direct Manager (Requestor's manager) | `DIRECT_MANAGER_STATUS/DATE` | Dynamic from employee master (`REVIEWED_BY` / `DIRECT_MANAGER_EMAIL`) |
| 2 | QHSE Manager | `OP_MANAGER_STATUS/DATE` | Hard-coded recipient in `MDFFlow.php` |
| 3 | DGM / Operations Manager | `ACC_SUP_STATUS/DATE` | Hard-coded recipient in `MDFFlow.php` |
| 4 | Senior Accountant | `ACC_MANAGER_STATUS/DATE` | Hard-coded recipient in `MDFFlow.php` |
| 5 | Finance Manager | `VP_FINANCE_STATUS/DATE` | Hard-coded recipient in `MDFFlow.php` |
| 6 | General Manager | `GENERAL_MANAGER_STATUS/DATE` | Hard-coded recipient in `MDFFlow.php` |

### 8.2 QHSE skip rule — not applied to recycling

- Only `sell` and `dispose` (disposal types) skip Step 2 (QHSE) and jump from Step 1 to Step 3.
- **All four recycling types (`crf-return`, `reject-material`, `npi`, `expired`) follow the complete 6-step path**, including QHSE at Step 2.

### 8.3 Simple flow diagram

```text
Requester saves recycling form (/mdf/sof)
        |
        v
Click Submit (MDF::submitForWorkflow)
        |
        +--> Generate PDF (Material_Recycle_Form_<id>_<ts>.pdf) + save PDF_FORM_FILE
        +--> Email Direct Manager (Step 1); next_step = 2 (no skip for recycling)
        +--> Request status = Inprocess
        |
        v
Step 1: Direct Manager approves?
        |
        +-- NO --> Rejected (closed, email requester)
        |
        +-- YES
             |
             v
Step 2 (QHSE) --> Step 3 (DGM / Operations) --> Step 4 (Senior Accountant)
             --> Step 5 (Finance Manager) --> Step 6 (General Manager)
        |
        v (Step 6 approved)
Request status = Accepted, workflow closed
Email requester + CC Finance; PDF and attachments included
```

### 8.4 Key workflow rules

- **Start:** `MDF::submitForWorkflow()` builds the first notification (`current_step = 1`). `next_step = 3` only for `sell`/`dispose`; **`next_step = 2` for recycling**, and `last_step = 6`.
- **Approval action:** each step updates its own header status/date column to `Accept` (or `Reject`) and moves to the next step. The step-1 handler repeats the QHSE skip logic for `sell`/`dispose` only.
- **Rejection:** any reject (`action = 0`) emails the requester, closes the workflow notification, sets `REQUEST_STATUS = 'Rejected'`, and stops the flow.
- **Final approval:** when `current_step == last_step` and approved, the request becomes `Accepted`, workflow rows are closed, requester gets the email, and Finance is CC'd (plus one hard-coded finance contact).
- **Delegation:** before emailing a recipient, `Workflow_model::delegatedUser($name, 1018)` checks `XXZP.WF_DIGI_ROUTING_RULES` for an active delegation for form code `1018`. If found, the email/notification goes to the delegate and the workflow row is marked `IS_DELEGATED = '1'`.
- **Forward / Reassign / Request Information (RFI):** the email links go to shared `Zmailer` controllers, not MDF-specific code. `MDFFlow` checks `Workflow_model::check_RFI_mode()` and refuses action if the request is waiting for RFI answer.
- **Closed requests:** if the notification is not `Open` (already handled/closed), `MDFFlow` returns "Request has been closed !".
- **PDF on every step:** if `PDF_FORM_FILE` already exists, the PDF is regenerated over the existing file so it shows the latest approval statuses; otherwise a new PDF is created and its name stored on the header.
- **History emails:** each email includes a "Workflow Notification History" table built from `all_notifications_under_group()`.

### 8.5 Workflow status values

- Header `REQUEST_STATUS`: blank (Draft), `Inprocess`, `Accepted`, `Rejected`
- Per-step header status columns: `Accept`, `Reject`, or blank
- `XXPHP_WORKFLOW.STATUS`: `Open` / closed state
- `XXPHP_WORKFLOW.MAIL_STATUS`: workflow mail state shown as Approved/Rejected in history

---

## 9. Controller actions (URL map)

All actions are in the shared `MDF` controller and serve both MDF and recycling records.

| URL / action | Method | What it does |
| --- | --- | --- |
| `MDF/sof` | GET | New recycling form (`TYPE_OF_FORM = sof`), or open a saved record if `sof/<id>` |
| `MDF/index` | GET | New MDF form, or open a saved record if `index/<id>` (works for recycling records too) |
| `MDF/insertmdf` | POST | Save new header + lines + requester files |
| `MDF/updatemdf` | POST | Update header/lines/files if not in process |
| `MDF/update_finance_mdf` | POST | Save Finance section (book value, value, gain/loss, `IS_REQUIRED`) |
| `MDF/submitForWorkflow` | GET (AJAX) | Generate PDF, email first approver, create workflow, set Inprocess |
| `MDFFlow/workflow` | GET/POST | Handle approve/reject action from email or workflow page |
| `MDF/getDetailsByCode` | POST (AJAX) | Item description/UoM/cost by code + division |
| `MDF/getSubInv` | POST (AJAX) | Sub-inventories + on-hand for an item + division |
| `MDF/fetchSubInventories` | GET (AJAX) | Same for edit page reload |
| `MDF/getLovForDivision` | POST (AJAX) | Item code list for division |
| `MDF/report_sof` | GET | Recycling records report |
| `MDF/report_mdf` | GET | Disposal records report |
| `MDF/export_to_csv` | GET | Export line items of a header to CSV |
| `MDF/abc`, `MDF/testMDF` | GET | Debug/preview attachment HTML/PDF |
| `Zmailer/request_status`, `forward`, `request_information` | GET/POST | Shared email action handlers used by workflow links |

---

## 10. Database summary

### Tables owned/used for writes (shared with MDF)

- **`XXZP.XXZP_MDF_HEADER`** — one row per request. For recycling, `FORM_TYPE` is one of `crf-return`, `reject-material`, `npi`, `expired`, and `TYPE_OF_FORM` is `sof`.
- **`XXZP.XXZP_MDF_LINES`** — item lines belonging to a header.
- **`XXZP.XXZP_ALL_ATTACHMENTS`** — requester attachments with `FORM_NAME = 'MDF'`.
- **`XXPHP_WORKFLOW`** — one row per workflow notification/step (`MSG_TYPE = 'MDF'`, `USER_KEY = header_id`).
- **`XXZP.WF_DIGI_ROUTING_RULES`** — delegation rules (read for `FORM_CODE = 1018`).

### Reference / read-only tables

- `XX_DIGI_ITEM_MASTER`, `XX_DIGI_ITEM_COST`, `XX_DIGI_ITEM_ONHAND_QTY`
- `XX_DIGI_EMP_MASTER`, `XX_DIGI_PERSON_INFO`, `XX_DIGI_EMP_DETAILS`
- `XXZP_EMP_DIGITAL_SIGN`
- `XX_DIGI_LOOKUP_VALUES` (helper `getRecepient()` exists but current flow uses hard-coded recipients)

---

## 11. Notable legacy behaviours / things to watch when replacing it

These are facts from the code, useful for any revamp or migration:

1. **Shared code, no separate recycle module:** the recycling form has no own controller/model/tables/form code. Any change to MDF also affects recycling and vice versa; a revamp must separate or preserve both type sets carefully.
2. **Two different type groupings in history:** the dead old views classified `qa-hold`/`qa-return` as "Recycling Request Form"; the active code now classifies those as MDF disposal types, and the recycling types are `crf-return`, `reject-material`, `npi`, `expired`. Do not rely on the old views.
3. **Reporting by exclusion:** `report_sof` selects `FORM_TYPE NOT IN (disposal list)`. Any new/unknown `FORM_TYPE` value will appear in the recycling report (and be treated as recycling by the PDF/workflow checks) unless the list is updated.
4. **`TYPE_OF_FORM` vs `FORM_TYPE`:** the form title in the initial submit email/PDF depends on `TYPE_OF_FORM` and the page used to open it, while the report/PDF control number/workflow classification depend on `FORM_TYPE`. In `MDF::submitForWorkflow()` the attachment view receives `$data['form_type'] = $typeOfForm`, so a recycling-type record opened through `/mdf/index` with `TYPE_OF_FORM = mdf` would get disposal wording on the PDF. Create recycling requests through `/mdf/sof`.
5. **Hard-coded people:** approval recipients for steps 2–6 are hard-coded names/emails inside `MDFFlow.php` instead of lookup/configuration. Step 1 (Direct Manager) is dynamic from `XX_DIGI_EMP_MASTER.SUPERVISOR_NAME`.
6. **Hard-coded CC on final approval:** Finance address plus one hard-coded finance contact in `MDFFlow.php` (not reproduced here).
7. **Subject precedence bug:** in `MDF::submitForWorkflow()`, the subject expression means recycling emails get the full "Material Recycle (Re-grind) Form Workflow Notification - <user>" subject while MDF gets only "Material Disposal Form".
8. **`MSG_NAME` stays MDF:** the workflow row for a recycling request is stored with `MSG_TYPE = 'MDF'` and `MSG_NAME = 'Material Disposal Form Workflow Notification'`; tracing/filtering recycling records must use `FORM_TYPE` on the header, not the workflow name.
9. **Column vs role naming:** columns like `OP_MANAGER_STATUS`, `ACC_SUP_STATUS`, `ACC_MANAGER_STATUS`, `VP_FINANCE_STATUS` are historical names; the business roles are listed in section 8.1.
10. **Permission model is thin:** login only checks `FormsSession`. Finance editability is inferred from the user's department/organisation name containing `FINANCE` or `ACCOUNT`. There is no backend role-permission check per action.
11. **Cost masking is UI/PDF-level:** `flag_of_hide` only masks values in the rendered form/PDF for requester/direct manager; it is not an API-level authorization boundary.
12. **String-built SQL:** most model queries concatenate input instead of using bind variables; only a few helpers use query bindings.
13. **Hard-coded SMTP credentials** appear in `MDF.php`/`MDFFlow.php` (not reproduced here). Do not copy these into new code.
14. **Hard-coded internal host/attachment logo URL** in the attachment view (`mdf-attachment.php`) and a PDF footer with the company address.
15. **Duplicate helpers / dead code:** duplicate JS helpers exist in `update-mdf.php`; debug endpoints `abc()` / `testMDF()` have no visible auth guard beyond session on the main pages; `export_to_csv` uses `MDF_REPORT` file prefix for both forms.
16. **Attachments are on local disk** (`files/`, `pdf_forms/`), not in the database; both forms share the `FORM_NAME = 'MDF'` attachment tag.
17. **Old files are dead:** `MDF-old.php`, `MDF_model-old.php`, `views/mdf-old.php`, `views/update-mdf-old.php`, and `views/mdf/mdf-attachment copy.php` are not part of the active flow and should not be treated as current behaviour.

---

## 12. Quick glossary

| Term | Meaning |
| --- | --- |
| **SOF** | Short code for the Material Recycle (Re-grind) / Recycling Request Form (shares code with MDF) |
| **Recycling Request Form** | Older name for the same `sof` form; live code calls it "Material Recycle (Re-grind) Form" |
| **MDF** | Material Disposal Form (shares the same controller, model, tables and workflow code) |
| **CRF** | Customer Return Form; `crf-return` is a recycling request type |
| **NPI** | Non-Performing Inventory (`npi` request type) |
| **IPP BU / FPP BU** | The two business units / divisions |
| **QHSE** | Quality, Health, Safety & Environment approval step (Step 2; not skipped for recycling) |
| **DGM** | Deputy / Divisional General Manager (Step 3 role in the flow) |
| **RFI** | Request For Information (workflow clarification before approval) |
| **XXPHP_WORKFLOW** | Shared legacy workflow notification table |
| **FormsSession** | CI3 session key that identifies the logged-in form user |

---

*Document created from read-only analysis of the legacy CI3 code. No application code was modified.*
