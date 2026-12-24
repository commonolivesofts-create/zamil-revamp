# Phase 4: Verification on TEST

This runbook checks the merged Training Hub module against today's hub on TEST, before production. It has three parts: a database preflight, a parity run, and UAT. During the whole phase the old hub keeps running, as the rollback.

## 1. Preflight (read-only)

```
cd server
npm run db:training-hub-preflight
```

The script only runs SELECTs. It checks:
- who owns the `TH_*` tables, and the server user's grants on them;
- that every column of the module's table model exists;
- the TRAINING_HUB permissions and roles;
- the WF2 `TRAINING_REQUEST` form;
- that employees link to Zamil accounts;
- that no pending legacy approval step waits on a role nobody holds.

It exits with code 1 if anything blocks.

### TEST result (2026-12-23)

| Check | Result |
|---|---|
| Table owner | `XXZP`, the server user itself, so no grants are needed and `TRAINING_HUB_DB_SCHEMA` stays unset |
| Columns | All 24 tables match the model. `TH_USERS`, `TH_USER_ROLES` and `TH_SCHEMA_MIGRATIONS` exist outside the model, as intended |
| Permissions | 17 of 17 are registered and active |
| WF2 form | Registered, active and runtime-enabled |
| Accounts | 10 of 165 active Training Hub employees have an active Zamil account |
| Routing | 2 employees hold `REQUESTS:MANAGE` and 2 hold `POSITIONS:APPROVE`. The 2 pending legacy HR_LEAD steps can be decided |

| **WF2 workflow** | **FAIL.** Published version 41 of TRAINING_REQUEST has a ROLE step for `TRAINING_HUB_HR_LEAD`. That role does not exist on TEST (TEST has no HR role at all), so the WF2 resolver reports `ROLE_EMPTY` and every new request stops at that step. The standalone hub has the same problem |

**Applied on TEST (2026-12-23):** `00-precheck.sql`, then `01-migration.sql`. Result: 6 roles, 45 grants (1/1/4/6/17/16 as expected), and 6 assignments copied (HR_ADMIN 2, HR_LEAD 2, SYS_ADMIN 2). The preflight now reports **READY**: the WF2 role `TRAINING_HUB_HR_LEAD` has 2 approvers, and 3 employees hold REQUESTS:MANAGE and POSITIONS:APPROVE.

Before that, the run was NOT READY until the WF2 HR step had approvers. The options were:
- create the Security Administration role `TRAINING_HUB_HR_LEAD` and give it the HR approvers: `20261216_traininghub_roles/01-migration.sql` does this, copying the 2 HR_LEAD people from `TH_USER_ROLES`. This is the recommended fix, and `02-rollback.sql` undoes it; or
- point the step at another existing role, or at a LOOKUP_LIST, in the WF2 designer and publish a new version.

Workflow Manager V2 routing by Security Administration roles is the central mechanism, not a Training Hub one. It is the right place for "who approves as HR".

### Decision (2026-12-23): no Training Hub roles

Access already comes entirely from the 17 TRAINING_HUB permissions in Security Administration. The hub's role codes only decided who receives group-routed work. That routing now uses permissions:

| Work | Goes to |
|---|---|
| A pending legacy approval step routed to a hub role (HR_LEAD, FINANCE…), for requests raised before Workflow Manager V2 | Holders of `TRAINING_HUB.REQUESTS:MANAGE`, or their delegates. They decide it and receive the reminders |
| A job skill profile submitted for approval | Holders of `TRAINING_HUB.POSITIONS:APPROVE`, who are notified |

"Holds" follows the same precedence as every access check: an active DENY override wins, otherwise an active role grant or ALLOW override allows. `TH_USER_ROLES` is no longer used.

The Training Hub code no longer needs `server/database-changes/20261216_traininghub_roles`. On TEST it is still the simplest way to give the WF2 HR step its approvers (see above), and its other roles are convenient permission bundles. One behaviour changes: a person with `REQUESTS:MANAGE` can decide a legacy HR_LEAD or FINANCE step even without that specific hub role. This is acceptable because the local engine only drains old requests.

**Production:** run the preflight there first. If the `TH_*` tables belong to another schema, the DBA must grant SELECT, INSERT, UPDATE and DELETE on them, and `TRAINING_HUB_DB_SCHEMA` must be set.

## 2. Configuration on TEST

| Where | Setting |
|---|---|
| server | `TRAINING_HUB_MODULE_ENABLED=true`. Set `TRAINING_HUB_JOBS_ENABLED=false` while the standalone hub still runs its own jobs, or reminders and sync run twice. Set `ORACLE_LOW_POOL_MAX` to about 12 |
| client build | `VITE_FEATURE_TRAINING_HUB_MODULE=true`. Keep `VITE_EXTERNAL_TRAINING_HUB` set so the old hub stays reachable for side-by-side checks |

Run the preflight again after these changes. It must report READY.

## 3. Test users

Use one Zamil account per row, each linked to an active `TH_EMPLOYEES` row. Assign the roles in Security Administration.

| User | Permissions (grant through any role in Security Administration) | Used for |
|---|---|---|
| no-access | none (no HUB:VIEW) | 1 |
| employee | HUB:VIEW | 2–4, 9, 10, 18 |
| line manager | HUB:VIEW, plus direct reports in HCM | 5, 10, 11, 19 |
| trainer | HUB:VIEW, and assigned as a session's trainer | 8, 9 |
| HR | HUB:VIEW, REQUESTS:MANAGE (decides legacy role steps) | 5, 11, 16 |
| HR admin | all 17 TRAINING_HUB permissions | 6, 7, 12–17 |
| finance | HUB:VIEW, REQUESTS:VIEW, REPORTS:VIEW, REPORTS:EXPORT | 16 |

## 4. Parity run

Run each flow in the old hub and in the merged app (`/hr/training-hub`), then tick the Merged column in `PHASE-0-BASELINE.md` §7. If a result differs from the old hub, record it below. The difference is a defect unless the "Deliberate differences" list in PLAN.md (Phases 2 and 3) explains it.

The Workflow Manager V2 cycle (flow 5) is a mandatory part of the run:
1. The employee raises a request from the catalog. It appears in WF2 and in My requests, and the request detail shows "managed in Workflow Manager".
2. The approver approves it in the WF2 worklist. The request becomes APPROVED and the seat is taken.
3. Raise a second request and reject it. Raise a third and return it. Check the notifications and the audit log for each.
4. On the merged Approvals page, approve one of the 2 legacy HR_LEAD requests as a `REQUESTS:MANAGE` holder. Then check that a user without that permission cannot see it.
5. Withdraw a request, and check that the seat is freed.

| # | Difference found | Old hub | Merged | Decision |
|---|---|---|---|---|
| | | | | |

## 5. Exit criteria

- The preflight reports READY on TEST (done on 2026-12-23, after the roles migration) and has been run on production.
- All 20 parity rows pass in Merged, or each difference is accepted.
- The WF2 cycle above is complete, and no legacy steps remain stuck.
- The pool statistics (`npm run db:status` and the server logs) stay under the queue limits during UAT.
- HR signs off. Then Phase 5, cutover, can start.
