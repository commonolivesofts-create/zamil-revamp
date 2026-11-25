# Guide 2 — Map a form's data

**Screens:** open the form under *Workflow Manager V2 → Forms*, then select **Data mapping** (`/workflow-manager-v2/forms/:formId/mapping`). **Status:** live on TEST (slice M2).

**Permissions:**
- `MAPPINGS:VIEW` to see the mapping.
- `MAPPINGS:CREATE/UPDATE/DELETE` to edit drafts.
- `PUBLICATION:SUBMIT` to send for review.
- `PUBLICATION:APPROVE` and `PUBLICATION:REJECT` to review.
- `PUBLICATION:RELEASE` to publish.
- `PUBLICATION:CLOSE` to retire.

The mapping tells V2 where the form's data lives. You choose names from the live database; you never write SQL. There are no privacy labels. The existing roles and record access still apply to everyone.

## Worked example: Personnel Requisition

Everything below was checked against Oracle TEST on 2026-11-25.

### 1. Start the mapping

Select **Data mapping**, then choose:
- **Business record:** search `REQUISITION` and pick `XXZPI_PER_REQUISITIONS_ALL`.
- **Record key:** tick `REQUISITION_ID`.
  - The database enforces **no** unique key on this table, so tick *"The form owner confirmed that REQUISITION_ID always identifies exactly one record"*.
  - Without this confirmation the mapping cannot be submitted. V2 never assumes a key.
- **Status column:** `REQUISITION_STATUS`.

Select **Create draft**. Version 1 opens as a draft.

### 2. Related data

Choose **Advanced** mode in step 1 so you can link from a link. Then add two related records:

| Name | Linked from | Table | Match |
|---|---|---|---|
| Requester | Business record | `XX_DIGI_EMP_MASTER` | `REQUESTED_BY` → `EMPLOYEE_NUMBER` (required) |
| Supervisor | Requester | `XX_DIGI_EMP_MASTER` | `SUPERVISOR_ID` → `PERSON_ID` |

You will see two **notes**:
- **Matched as text:** `REQUESTED_BY` is a number and `EMPLOYEE_NUMBER` is text. They are matched as text, so `02280` and `2280` would not match.
- **Not enforced unique:** the employee table does not enforce one row per employee number. If a record ever matches two employees, V2 reports an error. It never picks one.

### 3. Detail lines

None. The requisition has no line table.

### 4. Business fields

| Source | Column | Business name | Role |
|---|---|---|---|
| Business record | `REQUISITION_NUMBER` | Requisition number | Record reference |
| Business record | `REQUESTED_BY` | Requester | **Requester (employee number)** |
| Business record | `DEPT_NAME` | Department | Department |
| Business record | `JOB_NAME` | Job | — |
| Business record | `BUDGETED_SAL` | Budgeted salary | Amount |
| Business record | `REQUEST_DATE` | Request date | Request date |
| Requester | `DIVISION` | Division | Division |
| Requester | `EMAIL_ADDRESS` | Requester email | — |
| Supervisor | `FULL_NAME` | Supervisor | — |

The **Requester** role is required. Dynamic approvers such as "direct supervisor" start from it.

### 5. Status and scope

Select **Show stored values** and map each status to the value the form actually stores:

| Workflow status | Stored value |
|---|---|
| Draft | `Draft` |
| In approval | `Inprocess` |
| Approved | `Approved` |
| Rejected | `Rejected` |
| Returned / Cancelled | Not used (the requisition form does not support them) |

**Organization scope:** *From a business field* → **Division**.

Select **Save draft**. The **Checks** panel re-validates against the live database:
- **Errors** must be fixed before review.
- **Notes** are information only.

### 6. Preview

Choose a record under **Recent records**. V2 reads it read-only and shows each business field.

Example result: requester 2172, division "IPP BU", supervisor "MAHMOOD, MOHAMMAD", status Draft.

A missing required link, or a link that matches several rows, is listed as a problem. Nothing is guessed, and nothing is written.

### 7. Review and publish (maker/checker)

1. The maker selects **Submit for review**. The draft is now frozen.
2. A **different** person approves or requests changes. A comment is required to request changes. The creator and the submitter can never approve their own version.
3. An authorized publisher selects **Publish**. Version 1 becomes the version in use and can never change.

To change a published mapping:
- Select **New version from this**, edit, and send it for review again.
- Publishing the new version retires the old one. Requests that already started keep the version they began with.
- A mapping cannot be retired while published workflows use the form.

## Troubleshooting

| Message | Meaning |
|---|---|
| The database does not enforce these key columns as unique | Choose an enforced key, or get the form owner's confirmation and tick it. |
| Mark the field holding the requester employee number… | Give one field the Requester role. |
| Map the stored value for … | In approval, Approved and Rejected must be mapped. |
| … needs Advanced mode | Multi-step links and detail lines need Advanced mode. |
| Version N is still draft/review/approved | Only one open version per form. Finish it or delete the draft. |
