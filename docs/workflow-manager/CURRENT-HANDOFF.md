# Workflow Manager — Current Development Handoff

**As of 09 November 2026.** The original v3.0 requirements, the repository's `REQUIREMENTS-v3.1-LOCKED.md`, and `REQUIREMENTS-v3.2-LOCKED.md` jointly govern functional scope; v3.2 is the owner's final RFI/comments/FYI/portal clarification. Preserve all. Exactly two functional phases, with the M1–M7 and E1–E7 delivery packages in `DEVELOPMENT-ROADMAP.md`.

Owner-reported TEST ADW structural validation: 21 tables, 50 FKs, 48 valid explicitly named indexes, 16 enabled triggers, one-open-RFI unique index and all required constraints. Runtime smoke/integration of the later (M2–E7) tables is still outstanding. The locked v3.2 requirements, roadmap and standards were merged in PR #54; the M1 physical table reference is in `schema-reference/` (PR #57). Never bundle all 14 packages into one PR.

## M1 — Module foundation and form registry: COMPLETE, accepted on Oracle TEST

- **Code:** merged into `main` via [PR #56](https://github.com/commonolivesofts-create/zamil-revamp/pull/56) (squash commit `cbc121c`, 2 November 2026) — backend `/api/v1/workflow-manager` (18 operations), Overview, Form registry, Register/edit form and Data source registry screens, OpenAPI, automated tests and guides 01–04. Writes only `XX_ZRV_WF_FORMS` / `XX_ZRV_WF_DATA_SOURCES`; reads version metadata. The feature branch `feat/workflow-manager-m1-foundation` was retired (local and remote) on 7 November 2026 after verifying it held nothing beyond PR #56.
- **RBAC (G1, owner-executed on TEST):** `WORKFLOW_MANAGER` catalogue registered with the scoped registration from PR #58 — 1 module, 3 resources, 11 permissions (15 records); all 11 granted to `SUPER_ADMINISTRATOR`; scoped verification MATCH 47 / MISSING 0 / CONFLICT 0 / UNREGISTERED 0. Completed; do not rerun. Not registered on UAT or production.
- **Acceptance (7 November 2026):** **Workflow Manager M1 has passed the agreed owner-executed functional acceptance checks in Oracle TEST** — Overview counts, form registration/edit/persistence/record-version/deactivate/reactivate/search/filters/version display (`SICK_LEAVE`), data source registration/autocomplete/identity edit/deactivate/reactivate (`WF_M1_TEST_SOURCE`, `XXZP.XXZP_MDF_HEADER`), page-level denial for an account without permissions, and optimistic-locking rejection with reload across two tabs. TEST data left Active, no versions created. This is **not** a production deployment or release approval. Evidence: `docs/handoffs/FEATURE-WORKFLOW-MANAGER-M1.md` §10A.
- **Open M1 follow-ups:** the `SICK_LEAVE` registration remains active on TEST by owner decision, but its Revamp detail route and V2 setup guide have been removed; `WF_M1_TEST_SOURCE` is **not** mapped to the Sick Leave Form, and no V2 mapping or workflow was created. CI3 behavior and Oracle registration/data remain unchanged. Guides 01–04, the guide index and matrix still say live verification is pending and need a status update; optional G2 decision on security-audit codes for configuration changes.

## M2-0 — Universal mapping foundation: MERGED

Merged into `main` via [PR #74](https://github.com/commonolivesofts-create/zamil-revamp/pull/74) (squash commit `1e99898`). Backend library only, G3-approved 7 November 2026: canonical JSON and record keys, precise Oracle values, `zrv.wf.source/1` and `zrv.wf.form/1` contracts, key assurance, read-only dictionary verification and the form-owned RecordAccessProvider / SourceHandler contracts composed only in `integrations/index.js` (empty). No routes, screens, database writes or RBAC changes; form-independent. Details: `docs/handoffs/FEATURE-WORKFLOW-MANAGER-M2-0.md`.

## M2-A — Universal data source version mapping: IMPLEMENTED (feature PR), not accepted on TEST

Owner-approved for code on 9 November 2026. Branch `feat/workflow-manager-m2-a-source-mapping` (from `main` `4bb0588`): nine `SOURCE_MAPPING` endpoints (dictionary, list/detail, create, edit, re-validate, drift, clone, restricted delete) writing **DRAFT** rows of `XX_ZRV_WF_SOURCE_VERSIONS` only, the Source versions / Source version screens reached from **Manage mapping** in the Data source registry, guide 05, OpenAPI and automated tests. Fixes the first-version vs. source-identity race: M1 identity updates and every M2-A write take the same parent `SELECT … FOR UPDATE` lock. Details and evidence: `docs/handoffs/FEATURE-WORKFLOW-MANAGER-M2-A.md`.

**G1 complete (owner-executed):** `WORKFLOW_MANAGER.SOURCE_MAPPING` is registered on TEST (read-only preview of 21 November 2026: MATCH 52 / MISSING 0 / CONFLICT 0 / UNREGISTERED 0) and VIEW/CREATE/UPDATE/DELETE are granted to `SUPER_ADMINISTRATOR` (read-only check of the same day; no other role holds Workflow Manager grants). Do not re-apply. **Owner-executed TEST acceptance of M2-A is still pending** (no source version exists on TEST yet).
- The scoped TEST preview of 14 November 2026 was MATCH 47 / MISSING 5 / CONFLICT 0, but only with the follow-up fix that restores the M1 module description. As merged in #83, the registry gives CONFLICT 6 / MISSING 0.
- The read-only verification of the deployed `XX_ZRV_WF_*` dictionary passed on 14 November 2026 (M2-A handoff §7).
- Owner-executed TEST acceptance is still pending. Next after M2-A: M2-B (form mapping), M2-C (secure preview, G2), then M6 governance.

## Smart Mapping UX and relationship-graph foundation: IMPLEMENTED (feature PR), not accepted on TEST

Owner-requested 21 November 2026 per `SMART-FORM-DATA-AND-SELF-SERVICE-UX-SPEC.md`. Branch `feat/workflow-manager-smart-mapping-ux`. Details and evidence: `docs/handoffs/FEATURE-WORKFLOW-MANAGER-SMART-MAPPING-UX.md`.
- **Backend foundation (module-local, no routes):** versioned form contract `zrv.wf.form/2` (single root + bounded acyclic relationship graph: single/optional lookups, collections, nested lookups, composite joins, organization scope, typed filters, deterministic order, row limits) next to the unchanged `zrv.wf.form/1`; version dispatch; the `zrv.wf.businessRecord/1` assembler (structured header + complete lines, explicit null/ambiguity/overflow errors, redaction). Delete-dependency checks now read every `zrv.wf.form/2` source reference and fail closed on unknown versions or counts. No DDL needed (`SCHEMA_VERSION > 0`, verified read-only on TEST).
- **Readiness:** forms and data sources expose `defaultVersionNo` (published default version, or null).
- **UX:** screens 01–05 redesigned business-first; no new permissions, routes or navigation entries; guides 01–05 updated.
- **Not implemented (later packages):** form mapping writes and screens (M2-B), secure preview and related-source access rules (M2-C, G2/G3), workflow designer (M3), templates (M4), execution (E1–E7).

## M2 — Versioned form and data source mapping (remaining: M2-B, M2-C)

Deliverable per the roadmap: source version builder; verified header/line keys including composite keys; organization and employee scope; field catalogue; statuses and permitted transitions mapped to verified stored values; form-owned status-handler contract; validated preview; draft/published immutability. Primary tables `XX_ZRV_WF_SOURCE_VERSIONS` and `XX_ZRV_WF_FORM_VERSIONS` (write), with the M1 registries read. Guides 05–07 and a `forms/<verified-code>.md` for each form actually onboarded.

Before coding, M2 must design and get reviewed what the repository does not yet define — the `CONFIG_JSON` schemas, line/detail-source representation (the physical schema has only `HEADER_SOURCE_VERSION_ID`), the handler contract, API contract and any new RBAC entries (G1) — and re-verify the live TEST dictionary, respecting the JSON, hash, default-version and published-immutability constraints/triggers listed in the M1 handoff §13. No change to legacy CI3 Sick Leave behavior, the legacy workflow engine or the two-phase roadmap; no workflow instances, tasks or e-mails in Phase 1.

## Delegated Git operations

Claude Code may perform owner-delegated routine Git operations in the existing authenticated local shell. It must respect `CONTRIBUTING.md`: short-lived branch, clean worktree, precise diffs, checked and reviewed PR, no force push/main direct writes, no deletion before verified merge, no credential sharing/change and no circumventing G1–G4. GitHub PR reviews still require authorized approval.
