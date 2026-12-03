# Guide 1 — Register a form

**Screens:** *Workflow Manager V2 → Forms* (`/workflow-manager-v2/forms`). **Status:** live on TEST (slice M1).
**Permissions:** `WORKFLOW_MANAGER_V2.FORMS` — VIEW to see forms; CREATE, UPDATE, ACTIVATE, DEACTIVATE to change them.

A form is registered **once**. Different approval routes for different divisions are added later as conditions in the workflow; they are never separate registrations.

## Steps

1. Open **Forms** and select **Register form**.
2. Fill in:

   | Field | Personnel Requisition example | Notes |
   |---|---|---|
   | Form code | `REQUISITIONS` | Permanent. Capital letters, digits and `_`. **Pick it from the suggested list: it must be the form's own permission resource** (e.g. `HR.REQUISITIONS`), because that permission decides who sees and uses *Submit for approval*. |
   | Form name | Personnel Requisition | Shown in every list and email. |
   | Module | Human Resources | The application module that owns the form. |
   | Business owner | HR Recruitment | The team that decides the approval process. |
   | Form page in the application | `/hr/recruitment/requisition/:requisitionId` | **Required to go live.** The record page's route, with one parameter per record-key column (usually one, the `HEADER_ID`). It places *Submit for approval* on that page and is used for "Open form" links. |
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

## The "Submit for approval" button comes automatically

Every form page built on the shared form shell shows the **approval block** — *Submit for approval*, *Resubmit for approval* after a rejection, and where the request stands — as soon as its form is live. No form code is needed. For forms on the generic connection, **Go live refuses** (and says why) until the button can work:

| Go live says | Fix |
|---|---|
| Register the form page | Add the record page route (see the table above). |
| The page route cannot identify the record | Give the route one parameter per record-key column; a one-column key needs one parameter. |
| The record key includes the status column | Map the key from the identifying column(s) only, usually `HEADER_ID`. |
| No permission matches this form | Register the form under the code of its own permission resource (with View and Update). |
| Status values missing | Map the stored Draft, In approval, Approved and Rejected values; the record must be saved as Draft for the button to offer Submit. |

A form that registered its own code handler (Personnel Requisitions) keeps its own submit button instead.
