# V2 — Implementation and Acceptance

## Delivery approach
Exactly two functional phases; milestones below are work slices, not additional phases. For each slice inspect existing conventions, define API/RBAC/transaction contract, implement tested backend, connect real UI, document actual screen and submit scoped PR. Do not build all backend first or ship mocked working controls. Obtain applicable approvals before database, shared security/infrastructure or legacy ownership changes.

| Slice | Deliverable |
|---|---|
| M1 | V2 isolated foundation, registry and permissions |
| M2 | Source and form mapping, preview, status/event contract |
| M3 | Guided designer, routing, levels, actions, FYI and SLA policy |
| M4 | Approved resolvers and email templates, preview/test-send |
| M5 | My Delegations and scoped administration |
| M6 | Simulation, independent review, version publication |
| M7 | Real configuration onboarding, accessibility, guides and regression |
| E1 | Form-owned submission, routing, instance/task creation and status sync |
| E2 | Unified worklist, approve/reject/return and history |
| E3 | Delegation activation, forward/reassign |
| E4 | RFI, FYI, comments and related notifications |
| E5 | Durable mail, reminders, escalation and recovery |
| E6 | Linked cycles, history, monitoring and exports |
| E7 | End-to-end UAT and controlled cutover |

## Acceptance matrix
| ID | Scenario | Expected result |
|---|---|---|
| ISO-01 | V1 and V2 installed | Separate routes, resources, feature data; existing V1 behavior unchanged |
| ISO-02 | Both engines requested for same form/event | Activation prevented; one approved owner only |
| CFG-01 | Register ordinary form | One identity, verified route and events |
| CFG-02 | Multiple source/line/lookup mapping | Correct record and data; missing/ambiguous link handled explicitly |
| CFG-03 | Source metadata changes | Validation fails safely until corrected |
| CFG-04 | Configuration UI inspection | No field privacy classification or second permission model |
| CFG-05 | Conditional routing including no match | One deterministic path or explicit exception |
| CFG-06 | ALL/ANY/QUORUM | Valid threshold and appropriate stage outcome |
| CFG-07 | Missing/inactive approver | Exception, never silent approval |
| CFG-08 | Template preview | Correct business data, recipient and safe placeholders |
| CFG-09 | Delegation overlap/cycle | Rejected; eligible future task resolves correctly |
| CFG-10 | Simulation | No business writes, live tasks or runtime email |
| CFG-11 | Maker attempts own independent review | Denied |
| CFG-12 | Edit published version | Denied; create new version; active request stays pinned |
| RUN-01 | Submit twice/concurrently | One active instance, no duplicate tasks/mail |
| RUN-02 | Sequential decisions | Correct next level and final form status |
| RUN-03 | Parallel decisions/race | Correct threshold, no double completion |
| RUN-04 | Forward/reassign | Same level; former holder denied; original hierarchy retained |
| RUN-05 | Delegation starts/expires | Applied at task activation only; real actor audited |
| RUN-06 | RFI opened | Same stage, question recorded; answer-only task and email |
| RUN-07 | Second RFI or parallel approve/reject while open | Backend blocks atomically |
| RUN-08 | RFI answer repeated | One answer and response notice; same approval resumes |
| RUN-09 | RFI transfer/escalation/cancel/inactive recipient | No orphan; audited controlled handling; no auto-approval |
| RUN-10 | FYI on active/inactive branch | Active recipients notified read-only; no votes/blockers; inactive branch no mail |
| RUN-11 | Reject, return, cancellation | Configured outcome and source status; reason rules enforced |
| RUN-12 | Rejected resubmission | New linked cycle; previous history unchanged |
| RUN-13 | Action comment | Correct actor, timestamp, requiredness and relevant authorized email |
| RUN-14 | Mail failure and retry | Decision remains committed; deduplication and failure visible |
| RUN-15 | Source status sync failure | Recoverable exception; no false success or repeat decision |
| RUN-16 | SLA overdue / RFI waiting | Explicit policy; no silent time reset/auto-approval |
| SEC-01 | Unauthorized configuration/API | Denied by existing RBAC |
| SEC-02 | Cross-org access, forwarded URL or stale task | Denied according to current record access/assignment |
| SEC-03 | FYI or RFI respondent attempts approval | Denied for that item |
| SEC-04 | Authorized participant accesses form | Existing access rules honored; no extra field taxonomy |
| SEC-05 | Unsafe source/template input | Rejected/escaped; no arbitrary SQL or code |
| AUD-01 | History and exports | Per-cycle original hierarchy, actual actors, comments, RFI/FYI, email and outcomes accurate |
| UX-01 | Desktop/tablet/mobile and failure states | Responsive real controls, clear errors, accessible navigation |
| CUT-01 | Existing form regression and legacy ownership | No disruption; verified integration, approved cutover and rollback |

## Completion criteria
Phase 1: authorized configurator can map a real form, configure every required policy, simulate, review and publish without developer-written approval logic; no live execution. Phase 2: approved form completes real end-to-end submission, approvals, exceptions, notifications and status updates with verified security, history and monitoring. No third functional phase.

## Documentation per PR
Update verified route/screen guides, API/OpenAPI, tests and release/rollback instructions. Each integrated form needs actual Oracle key/relationships/statuses, owner, scope, example path, action and email behavior, permissions and end-to-end evidence. Do not mark planned features as live. Keep all V2 docs separate from V1 docs.
