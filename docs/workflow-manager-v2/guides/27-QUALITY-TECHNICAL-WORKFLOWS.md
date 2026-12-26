# Guide 27 — Quality & Technical workflows in V2

This guide configures the three Quality & Technical approvals: **New Tool Trial Request**, **Trial Request Form** and **Validation Request Form**. The setup flow is the usual one: **Register → Map data → Emails → Workflow → Go live** (Guides [1](01-REGISTER-A-FORM.md), [2](02-MAP-FORM-DATA.md), [4](04-EMAILS-AND-APPROVERS.md), [3](03-DESIGN-A-WORKFLOW.md), [6](06-SIMULATE-AND-PUBLISH.md), [8](08-FORM-INTEGRATION.md)).

Employee names and numbers are not written here. Take them from the old system or the form owner.

## 1. Before you start

- [ ] The tables exist: `server/database-changes/20261224_quality_technical`.
- [ ] The module `QUALITY_TECHNICAL` is registered in the permission catalogue. V2 refuses to register a form of an unknown module.
- [ ] Every approver has an **active application account**. Publishing only warns about a missing account, but every submission is refused while any level, even the last, has nobody who can sign in.
- [ ] Every approver has a role with `WORKFLOW_MANAGER_V2.WORKLIST:VIEW`. Without it they receive tasks but cannot open *My approvals* or decide.
- [ ] Every approver has the form's `VIEW` and `UPDATE` permissions, so they can open the request and fill in their section.

## 2. Register the forms

| Name | Code (permanent) | Form page |
|---|---|---|
| New Tool Trial Request | `TOOL_TRIAL_REQUESTS` | `/quality-technical/tool-trial/:recordId` |
| Trial Request Form | `TRIAL_REQUESTS` | `/quality-technical/trial/:recordId` |
| Validation Request Form | `VALIDATION_REQUESTS` | `/quality-technical/validation/:recordId` |

Module: Quality & Technical. Events: **Submit** and **Resubmit**.

## 3. Map the data

Record key: `HEADER_ID` for all three. Requester: `CREATED_BY`. Status column: `STATUS`.

| | Tool trial | Trial | Validation |
|---|---|---|---|
| Table | `XX_EXIST_TR_NEW` | `XX_EXIST_TR` | `XX_VAL` |
| Key enforced by the database | Yes | No: tick *confirmed by the form owner* | No: tick *confirmed by the form owner* |
| Record reference | `SEQUENCE_NO` | `SEQUENCE1` | `REQUEST_NO` |
| Request date | `CREATED_AT` | `CREATION_DATE` | `DATE_CREATED` |
| Field that chooses the path | `DIVISION` | `DIVISION` | `VAL_EQUIP` |

| Outcome | Draft | In process | Approved | Rejected |
|---|---|---|---|---|
| Stored value | `DRAFT` | `INPROCESS` | `APPROVED` | `REJECTED` |

Leave *Returned* and *Cancelled* empty: two outcomes cannot share one stored value. The module's own handler sets both to `DRAFT`.

## 4. Design the workflows

Use **Paths** (Advanced). The last path has no condition, so it takes everything else. In every level switch **off** *Skip when the same as the previous level*, because the old flow kept every step.

### 4.1 New Tool Trial Request — five levels

Path **AAP**: business unit equals `AAP`. Default path: everything else. The paths differ only in level 2.

| Level | Approver | FYI |
|---|---|---|
| 1 Planning | Named employee | — |
| 2 Production | Named employee, one per path | Five named employees |
| 3 Quality | Named employee | One named employee |
| 4 Requestor | **Requester** | — |
| 5 Final approval | Named employee | — |

Level 2 can approve only when the request has material lines and each one has an actual KG and a comment. The form checks this through `beforeDecision` (Guide 8), by **level number**. If you add or remove a level before Production, the developers must change `consumptionLevel` in `quality.forms.js`.

### 4.2 Trial Request Form — four levels

| Path | Approver list | Codes |
|---|---|---|
| AAP | `XXZP_ETR` | 1 to 4, one per level |
| Default (PKG) | `XXZP_ETR_Z3P` | 1 to 4, one per level |

### 4.3 Validation Request Form — nine levels

| Path | Approver list | Codes | Levels with Reject |
|---|---|---|---|
| Equipment equals `Mold` | `XX_VALIDATION_MOLD` | 1 to 8 | 8, 9 |
| Default (Machine, Robot) | `XX_VALIDATION` | 1 to 8 | 1, 8, 9 |

Level 9 is a **named employee**. Code 9 of both lists holds an address that matches no current employee, so using the list would refuse every submission. Correct the list entry first if you want to use it.

### 4.4 Actions

Allow Approve, Reject, Forward, Reassign and Request information on every level, except where the table above leaves out Reject. Require a comment for Reject, Forward and Reassign.

## 5. Differences from the old system

| Old system | V2 |
|---|---|
| Final e-mail of Trial and Validation is copied to a group mailbox | Same. Set the mailbox in the server setting `QUALITY_FINAL_COPY_EMAIL`; without it, only the requester gets the e-mail. Tool trials are not copied, as before |
| Decisions through links in the e-mail | Decisions in *My approvals*, after signing in |
| Rejecting, forwarding or reassigning without a reason | A comment is required |
| Delegation kept per form code | Delegations of Workflow Manager V2 (Guide 5). Old delegations are not copied |
| An approver without an account could still act by e-mail | Every approver needs an account and a role |
| Requests started in the old system | Stay there. Their records are read-only in the new pages |

## 6. Check, publish and go live

1. **Simulate** one request per path: AAP and PKG for the trials; Mold and Machine for Validation.
2. Expected warnings: *The requester approves their own request* (tool trial, level 4), *confirmed by the form owner* (Trial, Validation), and *no active application account* for FYI people. FYI people without an account cannot open the request, but this does not stop it.
3. Publish the mapping, then the workflow.
4. Before **Go live**, confirm that nobody still submits these forms in the old system.
5. After Go live, submit one request per form and check the first approver's *My approvals*.
