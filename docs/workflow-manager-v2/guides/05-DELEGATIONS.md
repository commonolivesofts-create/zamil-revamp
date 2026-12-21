# Guide 5 — Delegations (a substitute while you are away)

**Status:** live on TEST. Delegations apply to every new approval task.

**Delegations are never part of a workflow.** Whoever designs a workflow only says *who* approves (for example "the requester's supervisor"). Absences are handled by the people themselves: before going on leave, the approver sets a delegation under **My delegations**, and from then on their new tasks — and the task e-mails — go to the substitute.

**Permissions:**
- **My delegations:** `MY_DELEGATIONS:VIEW`. Creating and changing rules needs `MY_DELEGATIONS:CREATE`; revoking needs `MY_DELEGATIONS:REVOKE`.
- **All delegations** (administrators, HR): the same three actions on `DELEGATION_ADMIN`.

## What a delegation does

While you are away, your **new** approval tasks go to a substitute you choose:
- **The substitute acts in their own name, on your behalf.** The request history shows both names. The substitute gets no other permissions.
- **Tasks you already have stay with you.** To move one of those, use *Forward* or *Reassign* on the task itself (slice E3).
- **E-mails go to the substitute.** The "task waiting for you" e-mail, reminders and escalations are sent to the person who holds the task now, not to the person who is away.
- **Chains are followed.** If your substitute is also away and has a substitute, the task goes on to that person, for at most 5 steps.

## Set up your own

**Workflow Manager V2 → My delegations → New delegation.**

1. **Substitute.** Search by name or employee number. Only people with an active application account are offered, because others could not act on a task.
2. **Which tasks:**
   - **All forms**;
   - **One form**, for example *Personnel Requisition*;
   - **One workflow**, which covers every form that uses it.
3. **From / Until.** These are in your local time. The start cannot be in the past, and a delegation lasts at most 366 days.
4. **The substitute may:** tick the actions the substitute may take. *Approve* is required, otherwise the task would be stuck. On a task, the substitute is offered only the actions that are both ticked here and allowed by that workflow level.
5. **Reason** is optional, for example "Annual leave".

The **I am covering** tab lists the people who chose you as their substitute.

## What is refused, and why

| Problem | Example | Why |
|---|---|---|
| Delegating to yourself | — | It would change nothing. |
| Overlapping rules | Two rules for *Personnel Requisition* in the same week to different people. | Nobody could tell which one applies. "All forms" overlaps every other rule. A form overlaps a workflow when that workflow is bound to the form. |
| A circle | You → Ben while Ben → you in the same period, or you → Ben → Carol → you. | The task would go round forever. |
| Past or reversed dates, more than 366 days | — | — |

To fix an overlap, change the dates or the scope, or revoke the other rule first.

## Change or end a delegation

- **Upcoming:** everything can change.
- **Started:**
  - you can change only the end, the allowed actions and the reason;
  - the substitute, scope and start stay as they are, because tasks may already have gone to that person;
  - to change the substitute, revoke the rule and create a new one.
- **Revoke** ends a rule at once. New tasks go to you again, and tasks the substitute already received stay with them. Revoked and ended rules remain in the list as history, with who revoked them, when and why.

## For administrators: All delegations

**Workflow Manager V2 → All delegations** shows everyone's rules. You can search by either person and filter by status.
- **New delegation** has an extra field, **Whose tasks**. Use it when someone cannot do it themselves, such as for sudden sick leave.
- **A reason is required** whenever you create, change or revoke another person's rule.
- The list shows **Set up by** when the rule was made by someone other than the person away.

## Example (TEST)

On TEST, Test Supervisor (2280) delegated *All forms* to Test Delegate for two days. The delegate then tried to delegate back to the supervisor in the same period, and the save was refused as a circle. The check ran on real TEST data, which was rolled back afterwards.
