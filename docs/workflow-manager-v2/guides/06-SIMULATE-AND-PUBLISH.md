# Guide 6 — Simulate a request, then publish

**Status:** live on TEST (slice M6).

**Permissions:**
- Simulation: `WORKFLOWS:VIEW` plus `MAPPINGS:VIEW`, because it reads business data.
- Publication: `PUBLICATION:*` (see Guide 3).

## Why simulate

Before a workflow is published, check what a real request would go through, without creating one. **Simulation never saves anything, never changes the form's status and never sends an email.**

## How

Open the workflow version, go to **Test and publish**, then **Who would approve? Simulate a request**:

1. **Choose what to simulate:**
   - **A real record:** pick a bound form and one of its *Recent records*, or type its key.
   - **Values I type:** enter the workflow fields, such as the requester's employee number.
2. **Submitted at** (optional). Leave it empty for *now*, or pick a later moment, for example next Monday, to see delegations that will have started by then. Any moment between yesterday and one year ahead is accepted.
3. Select **Simulate**. *Who would approve?* still gives the short answer: the route and the people only.

## What the simulation shows

| Part | What you see |
|---|---|
| **Route** | The route whose condition matches the record, or "No route matches". |
| **People per level** | The real approvers. Levels skipped as duplicates are shown greyed. Problems are listed, such as no account or a missing supervisor. |
| **Delegations** | When an approver has an active delegation at that moment, you see **→ substitute**, the chain when the substitute is also away, and the actions the substitute may take. A rule limited to one form applies only when you simulate a real record of that form. |
| **Actions** | The actions offered at each level, and where a comment is required. |
| **Timing** | Due time, reminders and escalation, with the escalation person. The first level shows real dates and times. Later levels show durations, because they start whenever the previous level finishes. |
| **Emails** | Every email chosen in the Emails step, rendered with the record's real values, with its To/CC/BCC people. *Action* and *RFI* values do not exist before someone acts, so they show "(example)". A template that is not published or is inactive is flagged. |

**Example from TEST** (requester 2172, legacy route from Guide 3, with Manager 1653 on leave and his tasks delegated to Supervisor 2280):

| Level | Simulated |
|---|---|
| Direct supervisor | TEST, MANAGER (1653) → **Test, Supervisor** (substitute; may approve, reject, forward). Due in 2 days, reminder daily, escalation to Test, Supervisor after 3 days. |
| Supervisor's supervisor | Test, Supervisor (2280) |
| HR (2280) | Skipped, same approver as the level before |
| HR manager (1190) | TEST, APPROVER: no application account (problem) |
| Email *Task assigned* | "Personnel Requisition 105637 from TEST, EMPLOYEE". To: Test, Supervisor. CC: the requester. |

## Then publish

When the simulation and **Checks** show no errors, select **Publish**. The server checks the version again before publishing. If the data has changed since the last save, fix any new findings and try again.

Publishing pins this version. Running requests keep the version they started with, and publishing still does not switch on live approvals for any form; that is a separate, per-form step. Published versions cannot be edited; create a new version to make changes.
