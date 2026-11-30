# V2 — Architecture and Parallel Development Boundaries

## 1. Starting point
Senior developer's Workflow Manager is reportedly about 20% implemented. V2 is a separate feature starting at zero, not a rewrite of that work. The percentage is user-reported; inspect current repository before implementing. Reuse approved shared infrastructure, not V1 feature internals or tables by default. No migration from V1 is required or authorized by this document.

## 2. Proposed names (verify collisions before approval)
| Boundary | Candidate V2 identity |
|---|---|
| Feature branch | feat/workflow-manager-v2 |
| Server module | server/src/modules/workflow-manager-v2/ |
| Client feature | client/src/features/workflow-manager-v2/ |
| REST prefix | /api/v1/workflow-manager-v2 |
| UI route prefix | /workflow-manager-v2 |
| RBAC module | WORKFLOW_MANAGER_V2 |
| Docs | docs/workflow-manager-v2/ |
| Oracle namespace | XX_ZRV_WF2_* (subject to approved schema design) |

Names are proposals, not verified repo conventions. Do not rename V1 or create a second shared auth/router/mail client. Register V2 using existing extension points only; do not modify unrelated modules, global layouts or shared behavior. If shared changes are unavoidable, document impact and get the appropriate approval. Keep V2 hidden/disabled for unauthorized users and live execution disabled until approved cutover. Use existing feature enablement convention if available.

## 3. Existing architecture
Use repository-approved React/Vite frontend, Node/Express backend, Oracle ADW and existing pool conventions, API envelopes, validation, OpenAPI, shared API client, login/session/MFA/CSRF, central resource/navigation registry and RBAC. Reuse existing mail service and worker infrastructure where supported; no new message broker or external orchestration engine by default. Inspect CONTRIBUTING.md, docs and current modules first. Follow existing lint/test/CI standards. No dependency upgrades or framework substitutions without approval.

## 4. Minimal logical data model
Design from requirements, not a target number of tables. Group records sensibly while enforcing lifecycle, referential integrity, uniqueness and immutability. Suggested logical entities (not executable DDL): form registry; source/mapping versions; workflow definition/version with typed stage graph and policies; resolver and template versions; publication reviews; delegation rules; instance/cycle; stage instances; approval tasks; action/event history; RFI; FYI; durable outbox; recoverable exceptions. Reuse safe shared reference/master data. Avoid one table per minor setting or generic EAV. Separate RFI/FYI from approval votes logically even if approved physical storage differs. Prefer straightforward relational keys and validated JSON only for variable configuration. Existing V1-owned workflow data must remain untouched; any proposed reuse requires explicit ownership and compatibility approval. Do not assume existing 21 V1 tables are V2 tables.

## 5. Mandatory invariants
- One effective route per eligible form/event/scope; no ambiguous publication.
- One active cycle for canonical form/event/org/record identity; source discriminator when necessary.
- Immutable published versions and audit history; version pins for active requests.
- Exactly one open RFI per instance, enforced transactionally, with all decision races handled safely.
- Current-assignment checks and optimistic locking/transactional state transitions prevent stale or duplicate decisions.
- Atomic source-status changes where supported, otherwise durable reconciliation; no unrestricted business-table writes.
- Durable deduplicated email side effects; a retry never repeats the decision.
- Bind Oracle values and allowlist verified identifiers; no arbitrary SQL, user-authored code or broad grants.

## 6. Security simplification
Use existing RBAC to authorize configuration, review/publish, monitoring, recovery and actions. Runtime task ownership and record/organization access must also be checked server-side. An authorized workflow participant may view the relevant full form and mapped data in the portal and receive approved notification content. No field-level PUBLIC/INTERNAL/PERSONAL/SENSITIVE labels, classification UI, classification metadata or separate field-level permission matrix. Existing access restrictions must still apply. Do not make form data publicly accessible or trust email links as authorization. Approver, FYI and RFI are contextual task roles, not new identity systems.

## 7. Git and approvals
Inspect remote, status, branch, repo conventions and current V1 changes. Branch from agreed current main without resetting or stashing other work. Use small V2-only PRs, targeted staging, tests, OpenAPI and guides. Avoid direct main commits, force pushes and unreviewed merge. Coordinate shared registry edits with senior developer; resolve collisions before merge. Existing project gates apply: G1 Oracle DDL/data/RBAC catalogue writes; G2 core auth/security changes; G3 shared infrastructure behavior changes; G4 legacy CI3/form write ownership and cutover. Do not treat this requirements ZIP as approval for those actions.

## 8. Explicitly avoid overengineering
No second auth system, field privacy taxonomy, BPMN platform, generic low-code form builder, microservice split, arbitrary scripting, custom SQL UI, separate notification stack, unnecessary queues, generic plugin framework or mock dashboards. Use guided configuration, straightforward data structures and shared components. Preserve required parallel approvals, RFI, versioning, audit, concurrency and recovery: these are business correctness, not optional complexity.
