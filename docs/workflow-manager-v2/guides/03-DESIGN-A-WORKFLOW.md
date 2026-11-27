# Guide 3 — Design a workflow and share it between forms

**Screens:** *Workflow Manager V2 → Workflows* (`/workflow-manager-v2/workflows`). **Status:** live on TEST (slice M3).

**Permissions:**
- `WORKFLOWS:VIEW`, `WORKFLOWS:CREATE`, `WORKFLOWS:UPDATE` and `WORKFLOWS:DELETE` (drafts only).
- `PUBLICATION:*` for review and publication. Unlike data mappings, a workflow is reviewed by a second person before it is published (Guide 6).

**Before you start:** the form is registered (Guide 1) and its data mapping is **published** (Guide 2). The mapping's **Publish** card has a **Design the workflow** button that brings you here.

**What a workflow does not contain:** absences. You only say *who* approves at each level, such as "the requester's supervisor" or "HR manager". If an approver is on leave, they set a delegation themselves under **My delegations** (Guide 5); their tasks and task e-mails then go to their substitute automatically.

## How a workflow is built

| Part | What it is |
|---|---|
| **Workflow fields** | The workflow's own values, such as Requester, Division and Amount. Conditions and dynamic approvers use only these. |
| **Forms using this workflow** | Each form maps its own fields onto the workflow fields, so one workflow can serve several forms. |
| **Routes** | **Standard:** one route for every request. **Advanced:** routes are checked top to bottom and the first match wins. The last route may be the default; otherwise a request that matches no route stops with an exception. It is never approved automatically. |
| **Levels** | Run in order. Several approvers in one level work in parallel:<ul><li>**Any one approver**</li><li>**Everyone must approve**</li><li>**A set number must approve** (quorum)</li></ul> |
| **Approvers** | **Fixed:** named employee, application role, approver list (lookup).<br>**Dynamic:** supervisor chain (depth 1–5) of an employee field, employee held in a field, the requester. |
| **FYI** | Information only. FYI recipients never vote and never block approval. |

## Worked example: the Personnel Requisition route

The legacy system hard-codes this route:
1. Direct supervisor.
2. The supervisor's supervisor.
3. Employee 2280.
4. Employee 1190.

A step is skipped when the same person would approve twice in a row. In V2 this is configuration.

1. **Workflows → New workflow.** Name *HR standard approval*. The code fills in as `HR_STANDARD_APPROVAL`. Choose **Standard**.
2. **Step 1 — Forms and fields:**
   - Choose **Personnel Requisition** and select **Use for this form**. Event: Submit. Scope `*` means every organization.
   - Select **Add this form's fields to the workflow**, then **Match fields automatically**.
   - Make sure the field with the **Requester** role is mapped to *Requested by*. A form's number field may feed a text workflow field; employee numbers are numbers in some tables and text in others.
   - Add Personnel Requisition again with event **Resubmit** if rejected requisitions may be resubmitted.
3. **Step 3 — Approval levels:**

   | Level | Approver |
   |---|---|
   | Direct supervisor | Supervisor chain → Direct supervisor of Requester |
   | Supervisor's supervisor | Supervisor chain → Supervisor's supervisor of Requester |
   | HR | Named employee → search `2280` |
   | HR manager | Named employee → search `1190`; FYI: The requester |

   Keep **"Skip this level when its approver already approved the previous level"** ticked. This reproduces the legacy duplicate skip.
4. **Step 4 — Actions and timing:**
   - Allowed actions: Approve, Reject, Request information and Forward.
   - Comments are required on Reject, Return, Forward and Reassign. Request information always needs a question and an answer.
   - Optional: due and reminder hours, and an escalation target. Escalation only informs; it never approves.
5. **Step 5 — Emails:**
   - Each moment of a request is one row, with when it is sent and to whom. Pick a published template, or leave **No email** (people still see their tasks in *My approvals*).
   - **Create or edit email templates** opens the template list (Guide 4). A template marked *not published yet* sends nothing until it is published.
6. **Step 6 — Simulate, review and publish:**
   - Check the hierarchy picture, then **Save draft**.
   - The **Checks** panel lists problems and notes. On TEST, employee **1190 (AL ESSA, SAAD) has no application account** and is shown as a note: that person cannot act on tasks until an account exists.
   - **Simulate** a few real requests (Guide 6).
   - **Submit for review.** A different person approves, and an authorized publisher publishes.

## Share the workflow with more forms (inheritance)

Open the published workflow and select **New version from this**. Then, in step 1:
1. Choose another form, for example *Transfer Request*, and select **Use for this form**.
2. Select **Match fields automatically**. Fields match by the same name first, then by the same business role (Requester, Division, Amount…).
3. Fill in any field still marked *Not mapped*. Every workflow field must be mapped for every form.

Send the new version for review and publish it. Both forms now use the same approval route. Requests that already started keep the version they began with.

Need different logic for one form? Use **Copy to a new workflow** on the workflow page instead of changing the shared one. The copy gets its own code; bindings stay with the original.

## Rules that protect you

- **One workflow per form, event and scope.** If another published workflow already serves *Personnel Requisition / Submit*, publishing is refused with *"already served by the published workflow…"*. Scopes such as `IPP BU` versus `*` overlap.
- **Published versions never change.** Changes go into a new version that passes review again.
- **Mapping changes are checked too.** A new data-mapping version cannot be published if it drops a field that a published workflow uses (*"Workflow … v1: map the workflow field …"*).
- **Publishing a workflow does not start live approvals.** Each form is switched on separately (*Go live*) after its development team has integrated it.

## Troubleshooting

| Message | What to do |
|---|---|
| One workflow field must carry the Requester role | Give the requester's employee-number field the Requester role in step 1. |
| … has no published data mapping yet | Publish the form's mapping first (Guide 2). |
| Map the workflow field … | Fill in the field map for that form in step 1. |
| … can never be used / … can never be chosen | A route without a condition, or a duplicate condition, hides the routes after it. Reorder the routes or change the conditions. |
| A quorum needs at least 2 approvals / … only N approvers are configured | Lower the number, add approvers, or use a role or approver list. |
| Employee … is not a current employee | Choose a current employee. |
| Role … does not exist / approver list … does not exist | Choose an existing role or lookup type. |
