# 23 — Material Disposal Form workflow

Revamp of the legacy CI3 MDF approval (`pmform` `MDF.php` / `MDFFlow.php`, legacy form code `1018`).
Analysis: [docs/old_forms/material_disposal_form.md](../../old_forms/material_disposal_form.md).

## Set-up on TEST (2026-12-25)

| Item | Value |
| --- | --- |
| Form | id 107, code `MATERIAL_DISPOSAL`, module `PRODUCTION_PLANNING` (RBAC `PRODUCTION_PLANNING.MATERIAL_DISPOSAL`) |
| Page route | `/production-planning/material-disposal/:headerId` |
| Trigger events | `SUBMIT` only (legacy rejection closes the request; no resubmit) |
| Data mapping | id 109 v2 published — main `XXZP_MDF_HEADER`, key `HEADER_ID` (attested) |
| Workflow | id 67 `MATERIAL_DISPOSAL_APPROVAL` v1 published (ADVANCED) |
| Emails | `MDF_SUBMITTED`, `MDF_TASK_ASSIGNED`, `MDF_REJECTED`, `MDF_APPROVED` + shared RFI/FYI/reminder |
| Go live | **On** (TEST, 2026-12-25) — dry-run submit of draft 1290 verified and rolled back |

### Status mapping (`REQUEST_STATUS`)

| Outcome | Stored |
| --- | --- |
| Draft | blank (NULL) |
| In process | `Inprocess` |
| Approved | `Accepted` |
| Rejected | `Rejected` |
| Returned / cancelled | `Returned` / `Cancelled` (not offered by this workflow; required by go live) |

### Routes (from `MDFFlow.php`)

| Route | Condition | Levels |
| --- | --- | --- |
| Sell or dispose | `disposalType` IN `sell`, `dispose` | Direct manager → DGM/Operations (1770) → Senior accountant (2502) → Finance manager (1653) → General manager (2280) |
| Quality / QA | all other disposal types | Direct manager → **QHSE manager (2515)** → DGM/Operations (1770) → Senior accountant (2502) → Finance manager (1653) → General manager (2280) |

Direct manager = supervisor of `REQUESTED_BY` (Oracle user id written by the revamp draft).
Every level allows Approve, Reject, RFI, Forward and Reassign. Delegations come from approvers'
own *My delegations*, as for every V2 form.

## Approver mapping assumptions (confirm with the business owner)

Legacy steps 2–6 used hard-coded e-mail addresses; they were matched to TEST employee numbers
(names are kept in the workflow configuration, not in this public document):

| Legacy recipient | Employee | Note |
| --- | --- | --- |
| QHSE manager | 2515 | **No application account** — the QHSE route cannot start until provisioned |
| DGM / Operations | 1770 | Assumed: no TEST employee has the legacy e-mail |
| Senior accountant | 2502 | |
| Finance manager | 1653 | Matched by the legacy e-mail |
| General manager | 2280 | |

Legacy final-approval CCs to Finance are not configured; add an FYI on the last level if wanted.

## Application behaviour

- The draft editor opens at the record route; **Submit for approval** appears once the draft is
  saved and unchanged. Non-draft requests open read-only with the approval timeline.
- Subinventory is optional, as in CI3; when chosen, the quantity is checked against its stock
  (CI3 stored the placeholder text when none was chosen; the revamp stores it empty).
- **Print** (saved request) prints the CI3 paper layout with the control number
  (`ZPI.LWH.FM.10` disposal, `ZPI.LWH.FM.11` recycle), version 1.1 and revision date 15 Apr 2019.
- Workflow participants (requester, task holders, original approvers) can read the request even
  when they are not its requester; costs stay masked.
- The generic connection writes only `REQUEST_STATUS`. Legacy per-step columns
  (`DIRECT_MANAGER_STATUS` … `GENERAL_MANAGER_STATUS`) and `XXPHP_WORKFLOW` are not written, so
  CI3's "Pending at" column stays empty for revamp-submitted requests.

## Before production go live

1. Register and grant `PRODUCTION_PLANNING.MATERIAL_DISPOSAL` `CREATE` and `UPDATE` in Oracle
   (`npm run rbac-register -- --apply`, run by the owner) — the generic connection needs VIEW and UPDATE.
2. Grant VIEW to approvers so they can open the request page from their task.
3. Provision an application account for 2515 (QHSE) and confirm the DGM mapping (1770).
4. G4: confirm the CI3 MDF submit is retired for revamp-created drafts, so one runtime owns approval.
5. Simulate in the V2 designer, then press **Go live** on the production form.
