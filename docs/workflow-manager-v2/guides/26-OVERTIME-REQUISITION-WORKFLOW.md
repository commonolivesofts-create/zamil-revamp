# 26 — Overtime Requisition Slip workflow

Revamp of the legacy CI3 OTR approval (`pmform` `OTR.php` / `OTRFlow.php` / `OTR_model.php`,
legacy form code `1019`). Analysis:
[docs/old_forms/overtime_requisition_slip.md](../../old_forms/overtime_requisition_slip.md).

## CI3 source

| Step | CI3 code | Recipient |
| --- | --- | --- |
| 1 | `OTR::submitForWorkflow()` | A fixed person chosen by the requester's department (`XX_DIGI_EMP_MASTER.ORGANIZATION_NAME`, read by `USER_ID`); any other department → the requester's direct manager |
| 2 | `OTRFlow::workflow()` → `getNextUser()` `APP_2` | The requester's supervisor's supervisor |
| 3 | `OTRFlow::workflow()` → `getNextUser()` `APP_3` | A literal employee in the SQL (employee 1190) |

`APP_1` (the direct supervisor) from `getNextUser()` is never used after step 1.

## Set-up on TEST (2026-12-25)

| Item | Value |
| --- | --- |
| Form | id 110, code `OVERTIME_REQUISITION`, module `PRODUCTION_PLANNING` (RBAC `PRODUCTION_PLANNING.OVERTIME_REQUISITION`) |
| Page route | `/production-planning/overtime-requisition/:headerId` |
| Trigger events | `SUBMIT` only (rejection closes the request; no resubmit) |
| Data mapping | id 111 v1 published — main `XXPZ_OT_REQ_HEADER`, key `HEADER_ID` (attested); lookup `requesterEmployee` = `XX_DIGI_EMP_MASTER` on `ATTRIBUTE4` → `USER_ID` (optional) |
| Workflow | id 70 `OVERTIME_REQUISITION_APPROVAL` v1 published (ADVANCED), six routes |
| Emails | `OTR_SUBMITTED`, `OTR_TASK_ASSIGNED`, `OTR_REJECTED`, `OTR_APPROVED` (template ids 109–112) + shared RFI/FYI/reminder |
| Go live | **On** (TEST, 2026-12-25) after the RBAC resource was registered; rolled-back trial submit of draft 3404 started the approval |

### Mapped fields

| Field | Column | Role |
| --- | --- | --- |
| Request ID | `HEADER_ID` | `RECORD_REFERENCE` (the table has no reference-number column; mappings map columns only) |
| Requested by | `ATTRIBUTE4` (legacy Oracle user id written by the revamp) | `REQUESTER` |
| Requested from | `REQUEST_FROM` | |
| Requested to (direct manager) | `REQUSTED_TO` | |
| Division | `DIVISION` | `DIVISION` |
| Created on | `CREATION_ON` | `REQUEST_DATE` |
| Requester department | `requesterEmployee.ORGANIZATION_NAME` | `DEPARTMENT` (drives the route) |

### Status mapping (`STATUS`)

| Outcome | Stored |
| --- | --- |
| Draft | blank (NULL) |
| In process | `Inprocess` |
| Approved | `Accepted` |
| Rejected | `Rejected` |
| Returned / cancelled | `Returned` / `Cancelled` (not offered by this workflow; required by go live) |

### Routes

The first matching route wins. Every route ends with **manager's manager** (supervisor depth 2
of the requester) → **HR and Administration manager (1190)**.

| Route | Requester department IN | Level 1 |
| --- | --- | --- |
| Warehouse | `Supply Chain Warehouse Section`, `Warehouse & Logistics Department` | Warehouse approver (1557) |
| Quality | `Quality Control Management Section`, `Quality Control Section`, `Quality Assurance Section`, `Quality Control Department`, `Quality Assurance Department` | Quality approver (2457) |
| Production management | `Production Management Section` | Production management approver (2513) |
| Production | `Production Injection Section`, `Production Assembly Section`, `Production Planning Section`, `Injection Department`, `Assembly Department`, `Planning Department` | Production approver (2331) |
| Maintenance | `Maintenance Section`, `Maintenance Department` | Maintenance approver (2122) |
| Other departments | (no condition) | Direct manager (supervisor depth 1 of the requester) |

Every level allows Approve, Reject, RFI, Forward and Reassign; "skip when the same as the
previous level" is on, so a level-2 manager who already approved level 1 is skipped.
Delegations come from approvers' own *My delegations* (replaces `WF_DIGI_ROUTING_RULES`).

### Preview results (TEST)

- Legacy keys 3383 and 268: fields resolve (name, manager, division, date) but `ATTRIBUTE4` is
  NULL on every legacy row, so requester and department are empty → `REQUESTER_EMPTY`. Expected:
  only revamp-created drafts carry the requester id.
- Typed values (requester employee + department): Injection/Assembly → 2331 → 2427 → 1190;
  Planning → 2331 → 2280 → 1190; Maintenance → 2122 → (2122 skipped) → 1190;
  Warehouse → 1557 → 2223 → 1190; Quality → 2457 → 2515 → 1190; IT → 1653 → 2280 → 1190;
  Tool Room → 2244 → 2122 → 1190.

## Approver assumptions (confirm with the business owner)

1. **Department names changed.** No TEST employee has the legacy `... Section` organization names;
   TEST uses `... Department`. Each route keeps the legacy names and adds the current department
   in which the legacy approver now works. `Production Management Section` has no clear current
   equivalent, so that route matches only the legacy name. `QHSE Management Department` and
   `Supply Chain Management Department` are not mapped (they go to the direct manager).
2. Legacy step-1 approvers were names/e-mails in the controller; they were matched to TEST
   employee numbers by name (TEST e-mails are not unique). 2457 (quality) is the closest match
   (current Quality Assurance section head) — confirm.
3. 1557 (warehouse), 2457 (quality) — and, on sample previews, second-level managers 2223,
   2515 and 2244 — have **no application account** and could not act until provisioned.
4. Step 3 is the literal employee 1190 from `getNextUser()`.

## CI3 bugs fixed by design

- **Last-step reject:** CI3 marked the request `Accepted` when the step-3 approver rejected.
  V2 rejection policy is first-rejection at every level, so reject always ends in `Rejected`.
- **Step-1 e-mail override:** CI3 sent every step-1 e-mail to one hard-coded test address; V2
  notifies the resolved approver.
- **Requester by name:** CI3 found the requester by matching `CREATION_BY` to `FULL_NAME`; V2
  uses the stored user id (`ATTRIBUTE4`).
- Legacy per-step columns (`PRODUCTION_MANAGER`, `OPERATION_MANAGER`, `ADMIN_MANAGER`, …) and
  `XXPHP_WORKFLOW` are not written (CI3 did not write the columns either); only `STATUS` is.

## Before go live

1. Register and grant `PRODUCTION_PLANNING.OVERTIME_REQUISITION` `VIEW`, `CREATE` and `UPDATE`
   (`npm run rbac-register -- --apply`, run by the owner); grant VIEW to approvers.
2. Business owner confirms the department → approver table above (current department names,
   the production-management route and approver 2457).
3. Provision application accounts for 1557 and 2457 (and any second-level manager without one).
4. G4: confirm the CI3 OTR submit is retired for revamp-created drafts, so one runtime owns approval.
5. Simulate with a revamp-created draft (with `ATTRIBUTE4`), then press **Go live** on form 110.
