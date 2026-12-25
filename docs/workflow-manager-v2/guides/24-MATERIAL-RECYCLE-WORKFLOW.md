# 24 — Material Recycle (Re-grind) Form workflow

Revamp of the legacy CI3 recycling path (`pmform` `MDF.php` `sof`, shared with the Material
Disposal Form; legacy form code `1018`). Analysis:
[docs/old_forms/recycling_request_form.md](../../old_forms/recycling_request_form.md).
The disposal form is described in [guide 23](23-MATERIAL-DISPOSAL-WORKFLOW.md).

## How it relates to the disposal form

Both forms use the same tables (`XXZP_MDF_HEADER`, `XXZP_MDF_LINES`, `XXZP_ALL_ATTACHMENTS`) and
the same revamp code (`server/src/modules/production-planning/material-disposal/`, client
`features/production-planning/`). A request belongs to a form by its `FORM_TYPE`:

| | Disposal | Recycle |
| --- | --- | --- |
| Request types | `sell`, `dispose`, `quality dispose`, `qa-hold`, `qa-return` | `crf-return`, `reject-material`, `npi`, `expired` |
| `TYPE_OF_FORM` written | `mdf` | `sof` |
| RBAC resource | `PRODUCTION_PLANNING.MATERIAL_DISPOSAL` | `PRODUCTION_PLANNING.MATERIAL_RECYCLE` |
| API | `/api/v1/production-planning/material-disposal` | `/api/v1/production-planning/material-recycle` |
| Page | `/production-planning/material-disposal` | `/production-planning/material-recycle` |
| QHSE step | Skipped for `sell` and `dispose` | Always included |

Unlike the CI3 recycle report (which listed every `FORM_TYPE` outside the disposal list), the
revamp lists only the four recycle types.

## Set-up on TEST (2026-12-25)

| Item | Value |
| --- | --- |
| Form | id 109, code `MATERIAL_RECYCLE`, module `PRODUCTION_PLANNING` |
| Page route | `/production-planning/material-recycle/:headerId` |
| Trigger events | `SUBMIT` only (rejection closes the request) |
| Data mapping | id 110 v1 published — main `XXZP_MDF_HEADER`, key `HEADER_ID` (attested) |
| Status (`REQUEST_STATUS`) | Draft NULL, In process `Inprocess`, Approved `Accepted`, Rejected `Rejected`, Returned/Cancelled `Returned`/`Cancelled` (not offered) |
| Workflow | id 69 `MATERIAL_RECYCLE_APPROVAL` v1 published (ADVANCED), one route |
| Emails | `MRC_SUBMITTED`, `MRC_TASK_ASSIGNED`, `MRC_REJECTED`, `MRC_APPROVED` + shared RFI/FYI/reminder |
| Go live | **Off** — blocker `NO_FORM_PERMISSION` until the RBAC resource is registered |

### Route

Direct manager (supervisor of `REQUESTED_BY`) → QHSE manager (2515) → DGM / Operations (1770) →
Senior accountant (2502) → Finance manager (1653) → General manager (2280). The approver
assumptions are the same as in guide 23; employee 2515 still needs an application account.

## Before go live

1. Register and grant `PRODUCTION_PLANNING.MATERIAL_RECYCLE` `VIEW`, `CREATE` and `UPDATE`
   (`npm run rbac-register -- --apply`, run by the owner); grant VIEW to approvers.
2. Provision an application account for 2515 (QHSE) — every recycle request passes QHSE.
3. G4: confirm the CI3 recycle submit is retired for revamp-created drafts.
4. Simulate in the V2 designer, then press **Go live** on form 109.
