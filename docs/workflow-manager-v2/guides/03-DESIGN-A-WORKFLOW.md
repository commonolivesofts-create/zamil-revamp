# Guide 3 — Design the Personal Requisition workflow

**Screen:** *Workflow Manager V2 → Workflows* (`/workflow-manager-v2/workflows`).
**Open it from:** the published data mapping's **Next: emails** / **Next: design the workflow** hand-off, or **New workflow** on the workflows list. When you arrive from that hand-off, the form is selected for you automatically.

**Permissions:** `WORKFLOWS:VIEW`, `WORKFLOWS:CREATE`, `WORKFLOWS:UPDATE`, `WORKFLOWS:DELETE` (drafts only). Publishing is a header action beside **Deactivate** and requires `WORKFLOWS:UPDATE`.

**Before you start:** the form is registered (Guide 1) and its data mapping is published (Guide 2). A form with no published mapping cannot be added to a workflow.

## The words on the screen

| Term | Meaning |
|---|---|
| **Form** (step 1) | The form whose submitted requests will follow this workflow. Its published mapping supplies the values your rules and approvers use. |
| **Approval** (step 2) | Both **paths** and **approval levels** in one place. See *No paths* and *Conditional paths* below. |
| **Level** | One approval step. Level 1 acts first, then level 2, and so on. |
| **Approver** | Who acts at a level: supervisor chain, named employee, role, requester, field value or lookup list. |
| **FYI** | Informed only. FYI recipients never vote and never block the request. |
| **Path** | A complete approval chain with its own condition. Used only in *Conditional paths* mode. |
| **Rules** (step 3) | What approvers may do (approve, reject, return, forward, RFI) and optional timing. |
| **Emails** (step 4) | Which published email template is sent at each moment. |
| **Test and publish** (step 5) | Simulate real requests, clear **Checks**, then publish. |

## No paths vs Conditional paths

**No paths (use this for Personal Requisition).** Every request follows the same levels:
```
Submit → Direct supervisor → Supervisor's supervisor → HR (2280) → HR manager (1190) → Approved
```

**Conditional paths** are only for when different requests need different approvers:
```
1. High value   (Amount > 50,000) → Direct supervisor → Finance manager → CFO
2. IT requests  (Department = IT) → IT manager → HR (2280)
3. Main route   (no condition)    → Direct supervisor → Supervisor's supervisor → HR → HR manager
```
Paths are checked **top to bottom** and the **first match** wins. Keep the path with **no condition last** as the default so nothing falls through. If nothing matches and there is no default, the request stops as an exception — it is **never** automatically approved.

Inside a condition, **All** means every rule must be true; **Any** means at least one. Rename a path by clicking its name in the path bar; drag it (or use the arrows) to change the order. **Add path** creates a whole new chain. **Add approval level** adds the next step inside the selected path.

## Worked example — Personal Requisition, end to end

The legacy system hard-codes this chain: direct supervisor → supervisor's supervisor → employee `2280` → employee `1190`, skipping a level when the same person would approve twice. In V2 it is configuration.

### 1. Create the workflow
1. **Workflows → New workflow.**
2. Name: **Personal requisition approval**. The code fills in as `PERSONNEL_REQUISITION_APPROVAL`.
3. Choose **Standard**, then create. If you came from the mapping hand-off, the form is already linked and the Form step opens with a green confirmation.

### 2. Form step
1. In **Choose a form to start this workflow**, search for **Personnel Requisition** (or click the **Suggested for you** chip if it appears) and select **Add**.
2. Set the event to **Submit** and leave scope `*` (every organization).
3. Check **Requester** is linked to the form's *Requested by* field. A number field may feed a text workflow field — employee numbers differ across tables.
4. Use **Use another form value** only if a rule or approver needs it. The designer creates and links the value in one step.

### 3. Approval step — No paths
The step opens in **No paths** mode. Build the chain in the graph:

| Level | Name | Approver | How to set it |
|---|---|---|---|
| 1 | Direct supervisor | Direct supervisor of Requester | **Choose approvers → Supervisor chain**: select *Direct supervisor* and field *Requester*. |
| 2 | Supervisor's supervisor | Supervisor's supervisor of Requester | **Add approval level**, then **Supervisor chain**: *Supervisor's supervisor* of *Requester*. |
| 3 | HR | Employee `2280` | **Add approval level**, then approver type **Named employee** → search `2280` → pick the person. |
| 4 | HR manager | Employee `1190` | **Add approval level**, **Named employee** → `1190`. In **More options**, add the requester as **FYI**. |

Important UI distinctions:
- **Add person to this level** = another approver at the *same* level (two people who can each approve).
- **Add approval level** = the *next* step in the chain.
- Drag a level (or use ↑/↓) to change the order; the numbers update automatically.
- Keep **“Skip this level when its approver already approved the previous level”** ticked. This reproduces the legacy duplicate skip (often needed for `2280`).
- For **Approver list (lookup)**, enter the lookup type and, when the old workflow selects one row, its exact lookup code. A blank code means all active rows. Select **Check live approver** to resolve current lookup and employee/account data before saving or publishing.
- Use **Find in Approvers** in the **Checks** card to jump straight to a field with a problem.

### 4. Rules step
1. Allowed actions: **Approve, Reject, Request information, Forward**. Keep the defaults unless the form needs more.
2. Comments are required on Reject, Return, Forward and Reassign. RFI always needs a question and answer.
3. Optional: set a due time, reminder and escalation under **Timing and escalation**. Escalation informs only — it never approves.

### 5. Emails step
Create the templates first in **Email templates → New template**, publish them, then come back here and pick one for each moment. A template marked *not published yet* sends nothing. **Send a test to me** previews the real rendered text.

Use these names and codes (codes are permanent, uppercase with underscores, maximum 80 characters):

| Event | Template **name** to type | Template **code** to type | Use the format from |
|---|---|---|---|
| Task assigned | `Personal requisition - task assigned` | `PR_TASK_ASSIGNED` | *Task assigned (`TASK_ASSIGNED`)* below |
| Approved | `Personal requisition - approved` | `PR_APPROVED` | *Request approved (`APPROVED`)* below |
| Rejected | `Personal requisition - rejected` | `PR_REJECTED` | *Rejected (`REJECTED`)* below |
| Reminder | `Personal requisition - reminder` | `PR_REMINDER` | *Reminder (`REMINDER`)* below |
| Information requested | `Personal requisition - information requested` | `PR_RFI_REQUESTED` | *Information requested (`RFI_REQUESTED`)* below |
| FYI | `Personal requisition - FYI` | `PR_FYI` | *FYI (`FYI`)* below |

The `PR_` prefix makes it obvious these templates belong to the Personal requisition workflow. If approvers need requisition-specific fields (job, department), add `{{field.jobName}}` / `{{field.department}}` with **Insert a value** to the relevant template. To reuse a template in another form later, either keep its placeholders generic and also create a shared `WF ...` template, or copy it with a new code (for example `IV_TASK_ASSIGNED` for interview) — see [Guide 11](11-EMAIL-STRATEGY-AND-REUSE.md). Codes cannot be changed after publishing, so choose the prefix before you create it.

### 6. Save, check, simulate, publish
1. **Save draft** — the checks run on every save.
2. Read the **Checks** card. Errors block publishing; notes do not. On TEST, `1190 (TEST, APPROVER)` may be reported as having no application account — that person cannot act until an account exists.
3. **Find in [step]** opens the exact input that caused a finding and focuses it.
4. **Simulate** two or three recent requests, including one from another division (Guide 6). Check that each level resolves to a real person who can act.
5. When **Checks** show **Ready**, select **Publish** in the page header, then confirm. Publishing pins the version; running requests keep the version they started with. The form still has to be switched on (*Go live*) before real requests use V2.

## Email format — ready-to-use templates

Create each as an email template for its event, publish it, then select it in the Emails step. Placeholders use double braces, e.g. `{{requester.name}}`. Insert them with **Insert a value** so the names are always valid.

### Task assigned (`TASK_ASSIGNED`)
**Subject**
```
Action needed: {{form.name}} {{request.reference}} — {{level.name}}
```
**Body**
```
Hello {{task.assignee}},

You have a {{form.name}} request waiting for your approval.

Request: {{request.reference}}
Requester: {{requester.name}} ({{requester.number}})
Submitted: {{request.submittedAt}}
Approval level: {{level.name}}
Due: {{task.dueAt}}

Open the task: {{link.task}}

Approval history

{{history}}

Blank line between paragraphs is intentional.
```

### Request approved (`APPROVED`)
**Subject**
```
Approved: {{form.name}} {{request.reference}}
```
**Body**
```
Hello {{requester.name}},

Your {{form.name}} request {{request.reference}} has been approved.

Status: {{request.status}}
Approved by: {{action.actor}}
Comment: {{action.comment}}

View the request: {{link.form}}

Approval history

{{history}}
```

### Rejected (`REJECTED`)
**Subject**
```
Rejected: {{form.name}} {{request.reference}}
```
**Body**
```
Hello {{requester.name}},

Your {{form.name}} request {{request.reference}} was rejected.

Rejected by: {{action.actor}}
Reason: {{action.comment}}

View the request: {{link.form}}
```

### Reminder (`REMINDER`)
**Subject**
```
Reminder: approval pending — {{form.name}} {{request.reference}}
```
**Body**
```
Hello {{task.assignee}},

The task at level {{level.name}} for {{form.name}} {{request.reference}} is still waiting for you.
Due: {{task.dueAt}}

Open the task: {{link.task}}
```

### Information requested (`RFI_REQUESTED`)
**Subject**
```
Information requested: {{form.name}} {{request.reference}}
```
**Body**
```
Hello,

A question was raised on {{form.name}} {{request.reference}}.

Question: {{rfi.question}}
Asked by: {{action.actor}}

Answer here: {{link.task}}
```

### FYI (`FYI`)
**Subject**
```
For information: {{form.name}} {{request.reference}}
```
**Body**
```
Hello,

You are receiving this for information only — no action is needed.

Request: {{request.reference}}
Level: {{level.name}}
Details: {{lines}}

Open the form: {{link.form}}
```

**Available placeholders:** `form.name`, `form.code`, `request.reference`, `request.status`, `request.submittedAt`, `requester.name`, `requester.number`, `level.name`, `task.assignee`, `task.dueAt`, `action.name`, `action.actor`, `action.comment`, `rfi.question`, `rfi.answer`, `link.task`, `link.form`, `lines`, `history`. Only use placeholders valid for the chosen event — the checks report unknown or out-of-context ones.

**Tables in an email:** open **Detail tables** in the template editor, add a table with up to 6 columns and 20 rows (columns separated by commas, one row per line with `|` between values), then put `{{lines}}` where you want it in the message. Put `{{history}}` in the message to show the last 5 approval actions as a table — approvers see exactly who acted and what they commented before them.

## Share the workflow with another form

Open the published workflow → **New version from this** → Form step → choose the next form → **Add**. Matching values link automatically by name or business role; fill any remaining *Not linked* value. Save, clear checks, simulate, publish. Requests already running keep their original version. To give one form different logic, use **Copy to a new workflow** instead.

## Troubleshooting

| Message | What to do |
|---|---|
| One workflow field must carry the Requester role | Give the requester's employee-number field the **Requester** role in step 1. |
| … has no published data mapping yet | Publish the form's mapping first (Guide 2). |
| Map the workflow field … | Fill the field map for that form in step 1. |
| … can never be used / … can never be chosen | A route without a condition, or a duplicate condition, hides later routes. Reorder or change conditions. |
| A quorum needs at least 2 approvals | Lower the number, add approvers, or use a role/lookup list. |
| Employee … is not a current employee | Pick a current employee; for HR use `2280` / `1190` if present on TEST. |
| Role … / approver list … does not exist | Choose an existing role or lookup type. |
| `{{name}} is not a known placeholder` | Use one of the placeholders listed above, inserted via **Insert a value**. |
