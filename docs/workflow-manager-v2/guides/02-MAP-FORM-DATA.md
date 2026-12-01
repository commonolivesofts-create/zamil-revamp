# Guide 2 — Map a form's data

**Screen:** open the form under *Workflow Manager → Forms*, then select **Data mapping** (`/workflow-manager-v2/forms/:formId/mapping`).

**Permissions:**
- `MAPPINGS:VIEW` to see the mapping.
- `MAPPINGS:CREATE`, `MAPPINGS:UPDATE` and `MAPPINGS:DELETE` to create, edit, **publish** and delete drafts.
- `PUBLICATION:CLOSE` to retire a published mapping.

The mapping tells Workflow Manager where the form's data lives: which table holds one request, and which values approvals and emails need. You pick names from the live database; you never write SQL. The existing roles and record access still apply to everyone.

**No approval is needed anywhere in the flow.** The person who maps the data publishes it, then sets up emails and publishes the workflow directly. After publishing the mapping you continue with emails (Guide 4), then the workflow (Guide 3).

## How the screen works

- **Left:** six steps, always visible. Each step starts with a one-line question and a **What to do here** box. Use **Next** and **Back** at the bottom, or click a step.

  | Step | Question |
  |---|---|
  | 1. Find the record | Where is one request of this form stored? |
  | 2. Linked info *(optional)* | Do you need details from another table, such as the employee? |
  | 3. Repeating rows *(optional)* | Does one request have rows, such as items? Most forms have none. |
  | 4. Pick the values | Which values do approvals and emails need? |
  | 5. Status values | How does the form store In approval, Approved and Rejected? |
  | 6. Test it | Do the values look right for a real request? |

- **Right:** always beside the steps.
  - **Save draft / Discard** stays pinned at the top, with "Unsaved changes" or "All changes saved".
  - **What is left to do** lists only the open items. Each says which step fixes it; click it to go there. When you fix one it ticks and shows **Fixed**, then moves under **Done**.
  - **Checked against the database when you saved**: problems found on the last save. Once you edit the part a problem refers to, it shows *Edited — save to re-check*.
  - **Publish**: enabled when nothing is left to do and everything is saved.

## Worked example: Personnel Requisition

Checked against Oracle TEST.

### 1. Find the record

- The search box already shows the tables and views that match the form's name. Pick `XXZPI_PER_REQUISITIONS_ALL` (marked **Best match**). If yours is not listed, type part of its name.
- **Record key:** click the `REQUISITION_ID` card. Cards marked **DB key** are keys the database enforces.
  - This table has no enforced key, so also tick *"The form owner confirmed that REQUISITION_ID always identifies exactly one record"*. Workflow Manager never assumes a key.
- **Mapping mode:** choose **Advanced** only if you need a link that starts from another link (step 2) or repeating rows (step 3).

### 2. Linked info (optional)

Select **Add linked info** for each extra record. In each card: give it a name, pick the table, then under **How the two records match** pick the column on each side of the **=**.

| Name | Linked from | Table | Match |
|---|---|---|---|
| Requester | Business record | `XX_DIGI_EMP_MASTER` | `REQUESTED_BY` = `EMPLOYEE_NUMBER` (Required on) |
| Supervisor | Requester | `XX_DIGI_EMP_MASTER` | `SUPERVISOR_ID` = `PERSON_ID` |

- **Required** on: the request stops with a problem when this record is missing, instead of routing with a gap.
- **Remove** (top right of a card) deletes that linked info; the **×** at the end of a match row deletes just that row.

After saving you may see two notes (information only):
- **Matched as text:** `REQUESTED_BY` is a number and `EMPLOYEE_NUMBER` is text, so `02280` and `2280` would not match.
- **Not enforced unique:** if a record ever matches two employees, you get a problem; one is never picked at random.

### 3. Repeating rows

None for the requisition — skip this step.

### 4. Pick the values

Use the search box and the **All / Used / Not used** filter to find columns. Tick a column to use it, then check its business name.

| From | Column | Business name | Role |
|---|---|---|---|
| Business record | `REQUISITION_NUMBER` | Requisition number | Record reference |
| Business record | `REQUESTED_BY` | Requester | **Requester (employee number)** |
| Business record | `DEPT_NAME` | Department | Department |
| Business record | `BUDGETED_SAL` | Budgeted salary | Amount |
| Business record | `REQUEST_DATE` | Request date | Request date |
| Requester | `DIVISION` | Division | Division |
| Supervisor | `FULL_NAME` | Supervisor | — |

The **Requester** role is required: approvers such as "direct supervisor" start from it.

### 5. Status values

Pick `REQUISITION_STATUS`, select **Show stored values**, and choose the stored value for each outcome:

| Workflow status | Stored value |
|---|---|
| Draft | `Draft` |
| In approval | `Inprocess` |
| Approved | `Approved` |
| Rejected | `Rejected` |

**Organization scope:** *From a business field* → **Division** (optional).

Select **Save draft**. The database check runs; fix anything listed in red.

### 6. Test it

Pick a recent record. Workflow Manager reads it (read only) and shows each value — for example requester 2172, division "IPP BU", supervisor "MAHMOOD, MOHAMMAD". Nothing is written.

### 7. Publish

When **What is left to do** is empty and your changes are saved, select **Publish mapping** and confirm. It is checked against the database once more, then becomes the version in use. Select **Next: emails** to continue with Guide 4; the workflow comes next.

To change a published mapping later:
- Select **New version**, edit it, and publish it. The old version is retired automatically.
- Requests that already started keep the version they began with.
- A mapping cannot be retired while published workflows use the form.

## Troubleshooting

| Message | What to do |
|---|---|
| The database does not enforce these key columns as unique | Pick a **DB key** card, or tick the form owner's confirmation. |
| Mark the requester | Give the requester's employee number the **Requester** role in step 4. |
| Map the In approval, Approved and Rejected values | Choose a stored value for each in step 5. |
| Finish the items above first | The Publish button waits until nothing is left to do. |
| Save your changes first | Save the draft, then publish. |
| … needs Advanced mode | Links from links and repeating rows need Advanced mode (step 1). |
| Version N is still a draft | Only one draft per form. Finish it or delete it. |
