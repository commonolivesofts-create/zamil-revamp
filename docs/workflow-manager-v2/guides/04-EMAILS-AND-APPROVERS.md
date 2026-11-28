# Guide 4 — Check who approves, and set up emails

**Status:** live on TEST (slice M4).

**Permissions:**
- Approver preview: `WORKFLOWS:VIEW` plus `MAPPINGS:VIEW` (it reads business data).
- Templates: `TEMPLATES:VIEW/CREATE/UPDATE/DELETE`.
- Test emails: `TEMPLATES:RUN`.
- Publishing a workflow version: `WORKFLOWS:UPDATE` (the **Publish** button in the page header).

## Part 1 — Who would approve?

Open a workflow version, go to **Test and publish**, then **Who would approve?**:
- **A real record:** choose a bound form, pick one of the *Recent records* (or type its key), and select **Who would approve?**.
- **Values I type:** enter workflow field values, such as a requester's employee number.

The result shows the chosen route and, for every level, the real people, any FYI recipients and the problems found. Nothing is written and nobody is notified.

**Example from TEST.** Personnel Requisition with the legacy route (Guide 3), requester 2172:

| Level | Person | Note |
|---|---|---|
| Direct supervisor | MAHMOOD, MOHAMMAD (1653) | |
| Supervisor's supervisor | AlSulaim, Bader (2280) | |
| HR (fixed 2280) | AlSulaim, Bader (2280) | **Skipped**: same person as the level before, as in the legacy system |
| HR manager (fixed 1190) | AL ESSA, SAAD (1190) | **Problem**: no application account, so the request would stop here |

### How people are found

| Approver type | Rule |
|---|---|
| Supervisor chain | Follows the employee master's supervisor link, one level per step. A missing supervisor is a problem. |
| Named employee / employee in a field | Must be a current employee. A number shared by two records is a problem; nobody is guessed. |
| Role | Members with an active account. |
| Approver list | Each entry must hold an employee number, or an e-mail that belongs to exactly one employee. Names are **never** matched. Entries such as "DIRECT MGR" or "EVP GROUP" in old lists are reported as placeholders that identify nobody. |

Approvers must have an active application account; otherwise they could not act. FYI problems are shown as notes because FYI never blocks a request.

## Part 2 — Email templates

**Workflow Manager V2 → Email templates → New template.** Choose a name, a permanent code and the **event** it is for:
- Submitted
- Task assigned
- FYI
- Reminder
- Escalation
- Forwarded / reassigned
- Information requested
- Information provided
- Approved
- Rejected
- Returned
- Cancelled

The editor shows a **value palette** to the left of the message: request values, approval values, and — when you arrived from a form's email setup — the **exact columns selected in that form's published data mapping** (with the Oracle column name under each business label). **Drag a value into the message** (or click it) to insert it where you want. *Author-owned detail tables are temporarily unavailable; the server still renders mapped detail lines and `{{history}}`.* The right-hand **Live preview** is rendered by the same server renderer used for real delivery, so its branded layout, tables and history match the email that will be sent.

Then:

1. **Subject and message.** Write the English text and, optionally, Arabic. Use **Insert a value** to add placeholders such as *Form name*, *Request reference*, *Requester name*, *Approval level*, *Comment of this action*, *Information requested*, *Link to the task* or *Detail lines*.
   - Workflow fields are written as `{{field.division}}`. A workflow can only use a template whose fields it has. The left palette lists only the selected form's mapped columns; event values such as `{{form.name}}`, `{{action.actor}}` and `{{history}}` are available from the **Common values** strip above the message, or you can type them directly.
   - A mapping column named `requestedBy` is **not** a workflow field key. The workflow's requester field is always `requester` (use `{{field.requester}}` or, better, the event value `{{requester.name}}` / `{{requester.number}}`). Other mapped columns must first be added as workflow values in the workflow's **Form** step before `{{field.<key>}}` can be used in an email.
   - `{{lines}}` renders the **Detail tables** you author in the template (columns and rows) and the form's mapped detail lines.
   - `{{history}}` renders the request's **approval history** as a table (last 5 actions: when, who, action, comment). It is filled from real request actions; previews show sample rows.
   - Text is plain: a blank line starts a paragraph, and anything that looks like HTML is shown as text.
2. **Recipients (To / CC / BCC).**
   - **People of the event:** the requester, the current approvers, the FYI recipients, the person who acted, the person asked for information, and so on. Only the ones that exist for the chosen event are offered.
   - **Fixed people:** a named employee, a role or an approver list, for example a standing CC on final approval as the legacy requisition did.
3. **Save draft**, then **Preview**. You can give sample values such as `division=IPP BU`. Sample request values are clearly fictional.
4. **Send a test to me** sends the preview, marked **[TEST]**, only to **your own** address. On TEST it goes to the approved test mailbox instead. Other people are never e-mailed.
5. **Publish** the template when its preview is correct. Only published templates can be selected in a workflow.

## Part 3 — Use templates in a workflow

In the workflow designer, open **Emails** and choose a published template for each moment (or **No email**).

The checks warn when *Task assigned* or *Information requested* has no email; those people would then see their tasks only in the portal. They report an error when a chosen template:
- is not published or inactive;
- uses a `{{field.…}}` value the workflow does not have.

Requests pin the template version that was published when they started.
