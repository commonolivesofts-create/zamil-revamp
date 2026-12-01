# Guide 1 — Register a form

**Screens:** *Workflow Manager V2 → Forms* (`/workflow-manager-v2/forms`). **Status:** live on TEST (slice M1).
**Permissions:** `WORKFLOW_MANAGER_V2.FORMS` — VIEW to see forms; CREATE, UPDATE, ACTIVATE, DEACTIVATE to change them.

A form is registered **once**. Different approval routes for different divisions are added later as conditions in the workflow; they are never separate registrations.

## Steps

1. Open **Forms** and select **Register form**.
2. Fill in:

   | Field | Personnel Requisition example | Notes |
   |---|---|---|
   | Form code | `PERSONNEL_REQUISITION` | Permanent. Capital letters, digits and `_`. |
   | Form name | Personnel Requisition | Shown in every list and email. |
   | Module | Human Resources | The application module that owns the form. |
   | Business owner | HR Recruitment | The team that decides the approval process. |
   | Form page in the application | `/hr/recruitment/requisition/:requisitionId` | Optional. Used for "Open form" links. |
   | Events that start approval | Submit, Resubmit after rejection | Resubmit applies only if the form allows it. |

3. Select **Register form**. The form page opens and shows **Setup progress**:
   *Registered → Data mapped → Workflow published → Form integrated → Live*.

## Rules you will see

- A form code can be registered only once.
- The Workflow Manager and Security Administration modules cannot own forms.
- Deactivating a form also stops its live approvals. Forms are never deleted, so their history is kept.
- **Go live** stays unavailable until all four conditions hold:
  - the form is active;
  - its development team has integrated it with V2 ("Form integrated");
  - a published workflow serves it;
  - you confirm that **no other approval engine** (Workflow Manager V1 or the legacy system) handles it.

  The confirmation is recorded.
