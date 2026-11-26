# Form setup sheet — Workflow Manager V2

Copy this sheet once per form. Fill it in with the form owner **before** opening the screens; each section matches a screen. Example answers for Personnel Requisition are shown in *italics*.

## A. The form (Guide 1)

| Question | Answer |
|---|---|
| Form name | *Personnel Requisition* |
| Form code (permanent, CAPITALS_AND_UNDERSCORES) | *PERSONNEL_REQUISITION* |
| Application module | *Human Resources* |
| Business owner (team deciding the approval rules) | *HR Recruitment* |
| Page of one record in the application | */hr/recruitment/requisition/:requisitionId* |
| Can a rejected request be corrected and resubmitted? | *Yes → events Submit and Resubmit* |
| Approval engine today (legacy / V1 / none) | *Legacy, hard-coded (REQF)* |

## B. The data (Guide 2)

| Question | Answer |
|---|---|
| Oracle table/view of the request | *XXZPI_PER_REQUISITIONS_ALL* |
| Column(s) identifying one request | *REQUISITION_ID* — enforced by the database? *No* — owner confirms uniqueness? *Yes* |
| Column holding the status | *REQUISITION_STATUS* |
| Stored status values: Draft / In approval / Approved / Rejected / Returned / Cancelled | *Draft / Inprocess / Approved / Rejected / — / —* |
| Requester's employee number column | *REQUESTED_BY (number)* |
| Other values approvals or emails depend on (name, column, meaning) | *DEPT_NAME department; BUDGETED_SAL amount; requester's DIVISION* |
| Detail lines (table, link column, columns to show) | *None* |
| Organization scope (which field limits who may see it) | *Division* |

## C. The route (Guide 3)

| Question | Answer |
|---|---|
| Same route as an existing workflow? Which? | *— (first form)* |
| Does the route differ by division, amount or type? How? | *No* |

| Level | Who approves (role, person, supervisor level, list) | If several people: any one / all / how many | Skip if same as previous? |
|---|---|---|---|
| 1 | *Requester's direct supervisor* | — | *Yes* |
| 2 | *Supervisor's supervisor* | — | *Yes* |
| 3 | *Employee 2280 (HR)* | — | *Yes* |
| 4 | *Employee 1190 (HR manager)* | — | *Yes* |

| Question | Answer |
|---|---|
| Who is informed (FYI), at which level | *Requester, at level 4* |
| Actions allowed (Approve, Reject, Return, Forward, Reassign, Request information) | *Approve, Reject, Request information, Forward* |
| Actions that need a comment | *Reject, Return, Forward, Reassign* |
| Due time, reminders, escalation (hours, to whom) | *— / — / —* |
| Can every approver above sign in to the application? | *1190: no account yet — to be provisioned* |

## D. Emails (Guide 4)

| Event | Send? | To / CC | Wording owner |
|---|---|---|---|
| Task assigned | *Yes* | *Current approvers* | *HR* |
| Request approved (final) | *Yes* | *Requester; CC HR* | *HR* |
| Request rejected | *Yes* | *Requester* | *HR* |
| Information requested / provided | *Yes* | *The person asked / the approver* | *HR* |
| Others (submitted, FYI, reminder, escalation, returned, cancelled) | *No* | | |
| Arabic text needed? | *No* | | |

## E. Sign-off

| | Name | Date |
|---|---|---|
| Form owner (answers above are correct) | | |
| Workflow administrator (configured) | | |
| Reviewer (simulation checked) | | |
| Form development team (integrated; E1+) | | |
