# Workflow Manager V2 — UAT kit and handover

Branch `feat/workflow-manager-v2`. Delivered as slices M1–M7 (configuration) and E1–E7 (execution), each committed separately with its tests and guides.

| Document | For |
|---|---|
| [ACCEPTANCE-TRACE.md](ACCEPTANCE-TRACE.md) | Every acceptance criterion mapped to the automated test, TEST-database check or UAT step that proves it |
| [UAT-PERSONNEL-REQUISITION.md](UAT-PERSONNEL-REQUISITION.md) | The step-by-step user acceptance script (Part A now; Part B after the form is integrated) |
| [GO-LIVE-AND-ROLLBACK.md](GO-LIVE-AND-ROLLBACK.md) | Platform release, the per-form go-live checklist and rollback |
| [../guides/README.md](../guides/README.md) | User guides 1–10, the form setup sheet and setup |

## What is built

- **Configuration:**
  - form registry;
  - read-only data mapping of Oracle records (keys, lookups, lines, statuses, scope);
  - guided workflow designer with conditions, levels (any / all / quorum), static and dynamic approvers, actions, comments, timing and email choices;
  - **one workflow shared by many forms**;
  - email templates (EN/AR, preview, test send);
  - delegations;
  - simulation;
  - maker/checker publication with pinned versions.
- **Execution:**
  - form-owned submission inside the form's transaction;
  - approvals portal;
  - approve / reject / return;
  - forward and reassign;
  - delegation at task activation;
  - requests for information;
  - FYI;
  - emails written with each step and sent after it, with retry;
  - reminders and escalation (button or scheduled script);
  - correction rounds;
  - cancelling;
  - monitoring and CSV export;
  - runtime problems with resolve/dismiss.
- **Isolation:** separate API (`/api/v1/workflow-v2`), screens (`/workflow-manager-v2`), permissions (`WORKFLOW_MANAGER_V2`) and tables (`XX_ZRV_WF2_*`). V1 code, tests and tables are untouched (checked automatically).

## Verification at hand-over (E7)

| Check | Result |
|---|---|
| Server `npm run check` (lint, format, tests) | Pass: 1,207 tests, 0 failures (7 pre-existing *todo* items outside V2) |
| Client `npm run lint`, `npm test`, `npm run build`, `verify-production.mjs` | Pass: 647 tests, 0 failures (3 pre-existing *todo*); build and release checks pass |
| TEST-database scenarios E1–E6, real SQL, rolled back | Re-run at E7: 63 checks passed, 0 failed; TEST left clean |
| V1 code and tests compared with `main` | Unchanged |
| OpenAPI | 89 V2 operations documented and checked against the served routes |

## Open items for the owner

1. **RBAC registration on TEST**: run `rbac-register --module=WORKFLOW_MANAGER_V2` from an interactive terminal, then grant the roles. Until then every V2 screen denies access.
2. **Data:**
   - provision an account for **1190 (TEST, APPROVER)**;
   - correct **1653's email** (it is another person's address);
   - clean placeholder entries such as "DIRECT MGR" from legacy approver lists before reusing them.
3. **Form integration:** the Personnel Requisition team integrates the form (Guide 8). Until then, UAT Part B cannot run.
4. **Browser walkthrough:** the screens are covered by tests and an accessibility audit, but nobody has used them end to end in a browser yet (UAT U-01 to U-27).
5. **Decision recorded by default:** "skip if same approver" compares the approvers named by the workflow, not delegated substitutes. Change it if the business prefers otherwise.
6. **PROD:** separate approval for both database packages and the go-live of each form.
