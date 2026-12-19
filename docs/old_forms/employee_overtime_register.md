# Employee Overtime Register — Legacy CI3 Analysis

> **Purpose of this document:** A simple, complete explanation of the **Employee Overtime Register** report in the old PHP CodeIgniter 3 application (`php-ci3-old-app`). It explains which module it belongs to, what it shows, how it is filtered, where the data comes from, and what is notable about the legacy implementation.
>
> **Source analysed (read-only):**
> - `php-ci3-old-app/zamil_old_codebase/zpil_codebase/pmform_codebase/controllers/Emp_overtime.php`
> - `php-ci3-old-app/zamil_old_codebase/zpil_codebase/pmform_codebase/models/Emp_overtime_model.php`
> - `php-ci3-old-app/zamil_old_codebase/zpil_codebase/pmform_codebase/views/Emp_overtime/report.php`
>
> **Not to be confused with the Overtime Requisition Slip:** `OTR` / `OTRFlow` / `OTR_model` is the separate overtime *approval request* workflow (see `docs/old_forms/overtime_requisition_slip.md`). This module is a **read-only overtime register report** only.

---

## 1. Which CI3 module / sub-module is this?

The legacy system has a CI3 application called **`pmform_codebase`** (served at `/pmform/`). It is the **internal forms / workflow portal** of Zamil Plastic and contains many forms, reports, and workflows.

Inside `pmform_codebase`, the Employee Overtime Register is a standalone report sub-module:

| Layer | Name / File |
| --- | --- |
| CI3 application | `pmform_codebase` (PM Forms portal) |
| Sub-module | **Employee Overtime Register** (page title: "Employee Overtime Report") |
| Controller | `controllers/Emp_overtime.php` (`class Emp_overtime`) |
| Model | `models/Emp_overtime_model.php` (`class Emp_overtime_model`) |
| View | `views/Emp_overtime/report.php` |
| Main Oracle view / table | `XXRPT_OVERTIME_REGISTER` (read-only) |
| Supporting Oracle table | `XX_DIGI_EMP_MASTER` (active employee list for the Emp# dropdown) |
| Permissions lookup table | `XX_DIGI_LOOKUP_INFO` (`LOOKUP_TYPE = 'XXZP_HR'`) — queried but **unused** |
| Main URL | `/pmform/index.php/emp_overtime` |
| Search URL | `/pmform/index.php/emp_overtime/index?action=search&division=<div>&emp_no=<emp>&year=<year>` |
| Workflow / approval | **None** — this module has no workflow, no email, no attachments, no PDF |

---

## 2. What is the Employee Overtime Register for?

It is a **report screen** that lists employees' overtime **hours and overtime pay values month by month for a selected year**, grouped by organization, payroll/division, and employee.

- It is **read-only**: the module has no save, update, delete, or submit actions.
- The user chooses a **Division**, an **Employee Number** (or `ALL`), and a **Year**, then clicks **Run** to load the matching rows.
- Each row shows the employee's basic salary, then for each month **January through December**:
  - overtime **hours** worked in that month, and
  - the overtime **pay value** for that month,
  - plus the cost center (`CC`).
- The footer shows **grand totals** for Basic and for each month's Pay Value.
- Filtering by division uses **Payroll Name** values, and filtering by employee is optional (`ALL`).

---

## 3. End-to-end user journey

1. **Open the report:** `/pmform/index.php/emp_overtime`.
   - A valid CI3 session (`FormsSession`) is required. If missing, the user is redirected to the login URL.
2. **Default screen:**
   - Division filter (`#division`)
   - Emp# filter (`#emp_no`) with a datalist of active employee numbers plus `ALL`
   - Year filter (`#year`), default = `date('y')` (2-digit current year)
   - **Run** button
   - The table is rendered with no rows until a search is run.
3. **Choose filters and click Run:**
   - JavaScript navigates to:
     `/pmform/index.php/emp_overtime/index?action=search&division=<division>&emp_no=<emp_no>&year=<year>`
4. **Server loads the view:**
   - If `action=search`, the controller calls `Emp_overtime_model->fetchRecords($div, $emp_no, $year)` and passes the rows to the view.
   - The Emp# datalist is reloaded and the selected filter values are passed back to the view.
5. **Result table:**
   - Rows are rendered in an HTML table (`#table1`) with columns for all 12 months and a totals footer.
   - Client-side DataTables adds search/sort/paging (15 rows per page) and an Excel export button.

> **Important current state:** `Emp_overtime_model::fetchRecords()` immediately executes `return [];` **before** its SQL query. As a result, the search always returns **zero rows** in the live legacy code. The query below it still exists but is unreachable unless that early return is removed. The table, filters, and DataTables still render, but with no data.

---

## 4. Filters on the screen

| Filter | Control | Default | Notes |
| --- | --- | --- | --- |
| Division | `<select id="division">` | Built from `APP_BU_INFO` (`IPP BU`, `FPP BU`); the selected value is passed as `($fatch['ORG_ID'] ?? '')`, which is not provided by the controller, so nothing is pre-selected | Uses `render_bu_options(APP_BU_INFO, ...)` — option values are **Oracle BU ids** (`300000003618177`, `300000003618190`) |
| Emp# | text input `#emp_no` with `<datalist id="emp-list">` | `ALL` on first load | Datalist lists distinct `EMPLOYEE_NUMBER` from active `XX_DIGI_EMP_MASTER` rows plus `ALL` |
| Year | number input `#year` | `date('y')` (2-digit current year) | Passed to the query as `YER = $year` |
| Run | button `#run` | — | JS builds the search URL; no form submit |

**Parameter meanings when search runs:** `division`, `emp_no`, `year` are read from the GET query string. Without `action=search`, the data array stays empty even if the filter parameters are in the URL.

> **Value-mismatch watch-out:** The Division dropdown sends BU ids (from `APP_BU_INFO`), but the dormant SQL expects payroll names (`IBM`, `IM`, `Z3P`, `ALL`, or a literal `PAYROLL_NAME`). The default controller value is `"IBM"`, which is also not one of the dropdown option values. This mismatch was already present in the legacy code.

---

## 5. Report columns

The report table has **34 columns**:

| # | Column | Source column in `XXRPT_OVERTIME_REGISTER` |
| --- | --- | --- |
| 1 | `#` | Row counter (generated by the view) |
| 2 | Organization Name | `ORGANIZATION_NAME` |
| 3 | Year | `YER` |
| 4 | Payroll Name | `PAYROLL_NAME` |
| 5 | Employee Number | `EMPLOYEE_NUMBER` |
| 6 | Full Name | `FULL_NAME` |
| 7 | Basic | `BASIC` |
| 8–29 | Monthly hours and pay values, in order: `JAN_HOURS`, `JAN_PAY_VALUE`, `FEB_HOURS`, `FEB_PAY_VALUE`, `MAR_HOURS`, `MAR_PAY_VALUE`, `APR_HOURS`, `APR_PAY_VALUE`, `MAY_HOURS`, `MAY_PAY_VALUE`, `JUN_HOURS`, `JUN_PAY_VALUE`, `JUL_HOURS`, `JUL_PAY_VALUE`, `AUG_HOURS`, `AUG_PAY_VALUE`, `SEP_HOURS`, `SEP_PAY_VALUE`, `OCT_HOURS`, `OCT_PAY_VALUE`, `NOV_HOURS`, `NOV_PAY_VALUE`, `DEC_HOURS`, `DEC_PAY_VALUE` | Same names as the table columns |
| 30 | CC | `CC` |

### Footer totals

- The view accumulates in PHP:
  - `BASIC` → grand total Basic
  - each month's `*_PAY_VALUE` → grand total for that month
- Hours are **not** totalled.
- Totals are formatted with `number_format(..., 2)` and shown in bold red text in the table footer:
  - column 7 (Basic), column 9 (Jan Pay Value), column 11 (Feb Pay Value), … column 31 (Dec Pay Value).
- The commented-out block in the view shows an earlier design that also tried to compute per-row totals; it is not active.

---

## 6. Data source and query logic

### Active query (model)

`Emp_overtime_model::fetchRecords($div, $emp_no, $year)` is intended to run:

```sql
SELECT *
FROM XXRPT_OVERTIME_REGISTER
WHERE PAYROLL_NAME = DECODE('$div', 'IBM', 'IM', 'Z3P', 'Z3P', 'ALL', PAYROLL_NAME, '$div')
  AND YER = $year
  AND EMPLOYEE_NUMBER = DECODE('$emp_no', 'ALL', EMPLOYEE_NUMBER, '$emp_no')
```

What the filters mean in this SQL:

- **Division:**
  - `'IBM'` → matches `PAYROLL_NAME = 'IM'`
  - `'Z3P'` → matches `PAYROLL_NAME = 'Z3P'`
  - `'ALL'` → matches any `PAYROLL_NAME`
  - anything else → matches `PAYROLL_NAME = <that value>`
- **Employee:** `'ALL'` → all employees; otherwise the exact `EMPLOYEE_NUMBER`.
- **Year:** matches `YER` directly. No validation or binding is used.

### Employee list query

`Emp_overtime_model::listOfEmp()`:

```sql
SELECT DISTINCT employee_number
FROM XX_DIGI_EMP_MASTER
WHERE CURRENT_EMP_FLAG = 'Y'
UNION
SELECT 'ALL' FROM DUAL
ORDER BY 1
```

This populates the Emp# datalist; it returns only active employees plus `ALL`.

### Oracle data notes

- `XXRPT_OVERTIME_REGISTER` is a **reporting view/table**; the module only reads from it. It exposes one row per employee/year with monthly hours, monthly pay values, basic salary, organization name, payroll name, and cost center.
- `XXRPT_OVERTIME_REGISTER` is selected with `SELECT *`, and the view accesses the expected columns by name.
- No database writes are made anywhere in this module.

---

## 7. Client-side behaviour (DataTables, exports, print)

- **DataTables** on `#table1`:
  - `dom: 'Bfrtip'`, `footer: true`, `pageLength: 15`
  - `buttons`: Excel HTML5 export (`excelHtml5`, `footer: true`)
  - `columnDefs`: wraps column index `[3]` (zero-based = Payroll Name column) in a scrollable `div`
- **Print button (`#printTable`):** opens a popup window and prints the table HTML. The element `#printTable` **does not exist** in the view.
- **Custom Excel export (`#exportExcel`):** `exportToExcel()` uses SheetJS and writes a file named `Job_wise_waste_report.xlsx` — a copy-paste leftover from the Job Waste Report. The element `#exportExcel` **does not exist** in the view.
- Both click listeners are attached to elements that are absent, so `document.getElementById("exportExcel").addEventListener(...)` throws a JavaScript error in the browser. Because it is in a separate `<script>` block, the next script block (DataTables and the Run button handler) still runs.
- The DataTables `excelHtml5` button is the export that actually appears on screen.
- CSS classes and `columnDefs` also contain leftover copy-paste references (e.g., `.assembly-description`).

---

## 8. Access, permissions, and session

- **Session check:** `index()` requires `FormsSession`; if missing it redirects to `base_url('login')` (note: not the `/pmform/login` return-URL flow used by MDF/OTR).
- **HR restriction is dead code:**
  - The controller runs a lookup against `XX_DIGI_LOOKUP_INFO` (`LOOKUP_TYPE = 'XXZP_HR'`, `LOOKUP_CODE = $userid`) and assigns `$hr_exist = isset($hr_exist['TAG'])` (the query only selects `LOOKUP_CODE`, so `TAG` is never present).
  - The intended "Only HR & IT Can Access This Report" branch is commented out.
  - Therefore, in practice, **any logged-in form user** can open the report and run the search; there is no effective role/permission check in this module.
- No CSRF token, no write endpoints, no backend authorization beyond the session check.

---

## 9. Controller actions (URL map)

| URL / action | Method | What it does |
| --- | --- | --- |
| `Emp_overtime/index` (no query) | GET | Loads the empty report screen with default filters (`division = "IBM"`, `emp_no = "ALL"`, `year = date('y')`) |
| `Emp_overtime/index?action=search&division=<div>&emp_no=<emp>&year=<year>` | GET | Loads the active employee list and calls `fetchRecords()` for the result table (currently always `[]`) |

That is the entire public surface — the controller has only `__construct()` and `index()`.

---

## 10. Database summary

### Read-only / reference tables

- **`XXRPT_OVERTIME_REGISTER`** — the overtime register reporting view/table. Columns used: `ORGANIZATION_NAME`, `YER`, `PAYROLL_NAME`, `EMPLOYEE_NUMBER`, `FULL_NAME`, `BASIC`, `JAN_HOURS` … `DEC_HOURS`, `JAN_PAY_VALUE` … `DEC_PAY_VALUE`, `CC`.
- **`XX_DIGI_EMP_MASTER`** — active employee numbers (`CURRENT_EMP_FLAG = 'Y'`) for the Emp# datalist.
- **`XX_DIGI_LOOKUP_INFO`** — queried for `LOOKUP_TYPE = 'XXZP_HR'` (dead/unused permission lookup).

### Tables written

- **None.**

---

## 11. Notable legacy behaviours / things to watch when replacing it

These are facts from the code, useful for any revamp or migration:

1. **Report is switched off:** `Emp_overtime_model::fetchRecords()` starts with `return [];`, so no data is returned even after a search. Remove/confirm this before treating the legacy report as a data source.
2. **Division filter mismatch:** the dropdown offers BU ids (`APP_BU_INFO`), while the SQL compares against payroll names (`IBM`, `IM`, `Z3P`, `ALL`, or literal). The controller's default `"IBM"` does not match any dropdown option either. Any new version should use one consistent set of division/payroll values.
3. **No HR/IT access restriction in practice:** the HR lookup and "Only HR & IT" message are commented out; the only real guard is the `FormsSession` check.
4. **Dead permission query:** the `XXZP_HR` query selects `LOOKUP_CODE` but the code checks `$hr_exist['TAG']`; also `$isHR` is assigned inside the `if` condition and never used for authorization.
5. **Query built by string concatenation:** `fetchRecords()` interpolates `$div`, `$emp_no`, and `$year` directly into SQL (SQL injection / invalid SQL risk if ever re-enabled). It also passes unused bind parameters to `query()`.
6. **String `YER` comparison:** Year is passed as free text; no numeric validation. Default `date('y')` yields a 2-digit year, which may or may not match how `YER` is stored.
7. **JavaScript errors:** the print/export helper script attaches listeners to `#exportExcel` and `#printTable`, which do not exist in the view, causing a console/runtime error. The Excel helper also downloads `Job_wise_waste_report.xlsx` (copy-paste leftover).
8. **Copy-paste leftovers:** `.assembly-description` CSS, `Job_wise_waste_report.xlsx`, the unused footer `columnDefs` scroll wrapper, commented-out per-row totals, and `include_once 'application/views/contractor/alert.php'`.
9. **Emp# datalist loop variable shadowing:** the view loops `foreach ($list_of_emps as $emp_no)`, reusing the `$emp_no` filter variable; the `selected` attribute on `<option>` inside a `<datalist>` is not meaningful.
10. **Division select is not pre-selected on search:** the view calls `render_bu_options(APP_BU_INFO, ($fatch['ORG_ID'] ?? ''))`, but `$fatch` is never set by the controller.
11. **Page title differs from the module name:** the page says "Employee Overtime Report", while the requested module name is "Employee Overtime Register" (from the `XXRPT_OVERTIME_REGISTER` source view).
12. **No workflow/attachments/PDF:** this is a report only; do not expect approval steps, emails, attachments, or stored PDFs.
13. **Uppercase URL in JS:** the Run button navigates to `Emp_overtime/index?...` while the menu/links use lowercase `emp_overtime`; keep CI3 routing behaviour in mind when migrating.

---

## 12. Quick glossary

| Term | Meaning |
| --- | --- |
| **Employee Overtime Register** | The read-only monthly overtime report described in this document (source view `XXRPT_OVERTIME_REGISTER`) |
| **Payroll Name** | Payroll/division grouping used by the register view (`IM`, `Z3P`, etc.); the dropdown sends BU ids instead |
| **YER** | Year column in `XXRPT_OVERTIME_REGISTER` |
| **Pay Value** | Overtime pay amount for the month |
| **Basic** | Employee basic salary on the register row |
| **CC** | Cost center |
| **FormsSession** | CI3 session key that identifies the logged-in form user |
| **OTR** | Overtime Requisition Slip — a separate approval form, not this register |

---

*Document created from read-only analysis of the legacy CI3 code. No application code was modified.*
