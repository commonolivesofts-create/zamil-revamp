# Guide 23 — Expense Claim mapping and approval workflow

Form `EXPENSE_CLAIM` (module `EXPENSE_HUB`) is the only approval of Expense Hub claims. Expense Hub
has no approval settings of its own. Background:
[WORKFLOW-AND-ACCESS.md](../../expensehub/merge/WORKFLOW-AND-ACCESS.md).

## Set it up

From `server/`, on TEST:

```
node --env-file-if-exists=.env scripts/expense-hub-workflow-setup.js --target=TEST --ceo=<number>
```

shows what is missing. `--apply` registers the form and publishes the data mapping and the workflow;
`--apply --go-live` also switches the form live. The script goes through the same checks as the
pages and never changes a mapping or workflow that is already published. After that, change the
approval in **Workflow Manager V2 → Workflows → Expense Claim approval** (new version → publish).

Until the form is live, submitting a claim is refused with "approval is not live"; the claim stays a
draft.

## The approval

| Level | Approver | Notes |
|---|---|---|
| Line manager | Direct supervisor of the claimant | Must exist and have an active account |
| Line manager, level 2–5 | The next supervisors up | *Skip when there is no such manager*: the chain ends at the top |
| Finance Manager | Role `EXPENSE_HUB_FIN_APPROVER` | |
| Accountant | Role `EXPENSE_HUB_ACCOUNTANT` | Must stay the **last** level: the audit runs here |

- The claim of the CEO starts at the Finance Manager.
- Every level has *The requester cannot approve*: when the claimant would approve, their direct
  supervisor does instead.
- A role assignment limited to business units (Security Administration → User roles) approves only
  claims of those units, because the mapping's organization scope is the claim's business unit.
- Actions: approve, reject, return, request information, forward. Reject, return and forward need a
  comment.
- Supervisors come from the employee master (`XX_DIGI_EMP_MASTER`), as for every other form, not
  from Expense Hub's own copy of the employees.

To add a CEO step above an amount: new version → add a route before *Standard claim* with the
condition *Total (SAR) is greater than …*, copy the levels, and add the CEO's level before the
Accountant.

## What the claim does

| Workflow | Claim |
|---|---|
| Submitted | Pending approval |
| The Accountant's level starts and an audit rule selects the claim | Pending audit. The Accountant verifies receipts and adjusts lines in **Expense audit**, then releases or rejects there, which decides the workflow task |
| Approved | Ready for payment |
| Rejected | Rejected; the claimant corrects it and submits again |
| Returned, withdrawn, cancelled | Draft |

Audit needs an approver of the last level who holds `EXPENSE_HUB.AUDIT:MANAGE` for the business unit.
If the last level is given to somebody without it, claims are approved without an audit.

## Checks before Go live

1. Simulate a claim of an ordinary employee, of a Finance Manager's report and of the CEO.
2. Every approver has an active account, `WORKFLOW_MANAGER_V2.WORKLIST:VIEW` and `EXPENSE_HUB.HUB:VIEW`.
3. Both roles have active members for every business unit.
