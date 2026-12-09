# HR Recruitment — Improvement & Modernization Library

> **Status: Owner-approved scopes are being implemented incrementally.** Follow the
> [review and implementation plan](HR-RECRUITMENT-PLAN.md) for completed and pending work.
> Read [`00-cross-cutting.md`](00-cross-cutting.md) first, then review one module at a time.
> Each module file ends with **Open questions for the owner** — resolve those before coding.

---

## 1. Purpose

This library is a gap analysis and feature proposal for the **HRMS recruitment module** of
Zamil Digitalization (the five legacy forms 1060, 1061, 1062, 1101, 1064). It is written so that
you can review one module at a time, approve a scope, and hand a single file to the coding
assistant as the implementation brief.

The goal is a practical, easy-to-use recruitment flow. Proposals are options for review, not
requirements. The review will prioritize:

- keeping the current request-to-interview-to-offer flow straightforward;
- fixing specific, documented user problems before adding new infrastructure;
- collecting only data needed for an approved HR process; and
- considering assistive AI only after its data and governance needs are approved.

---

## 2. Module index (review order you requested)

| # | File | Business module | Legacy form | Current feature folder | Status |
|---|------|-----------------|-------------|------------------------|--------|
| 0 | [`00-cross-cutting.md`](00-cross-cutting.md) | Shared standards, KSA baseline, module connections, automation strategy | — | all | Read first |
| 1 | [`01-personnel-requisition.md`](01-personnel-requisition.md) | Personnel / Personal Requisition | 1060 | `client/src/features/hr/recruitment/personnel-requisition` | Proposal |
| 2 | [`02-interview-assessment.md`](02-interview-assessment.md) | Interview Assessment | 1061 | `client/src/features/hr/recruitment/interview-assessment` | Proposal |
| 3 | [`03-employment-offer.md`](03-employment-offer.md) | Employment Offer | 1062 | `client/src/features/hr/recruitment/employment-offer` | Proposal |
| 4 | [`04-orientation-training.md`](04-orientation-training.md) | Orientation Training (New Hire Training) | 1101 | `client/src/features/hr/recruitment/orientation-training` | Proposal |
| 5 | [`05-probation-evaluation.md`](05-probation-evaluation.md) | Probation Evaluation | 1064 | `client/src/features/hr/recruitment/probation-evaluation` | Proposal; minimum V2 integration implemented, Go Live blocked |

Backend counterparts live under `server/src/modules/hr/recruitment/` in form-specific subfolders.
The current Probation implementation plan is [`05-probation-evaluation-implementation-plan.md`](05-probation-evaluation-implementation-plan.md).

---

## 3. Non-negotiable ground rules (inherited from repository standards)

These are **not** suggestions. They come from `docs/FORM-UX-QUALITY.md`, `docs/AI-ASSISTANT-STARTER.md`,
`docs/FEATURE-DELIVERY-WORKFLOW.md` and the locked ADRs in `server/docs/01–07`.

1. **Backend Joi/RBAC/MFA/CSRF/audit stay authoritative.** Client validation is for a better UX only;
   never trust it. Every new rule must exist in both places with the same message/field path.
2. **Reuse shared infrastructure.** `apiClient`, `useAuth`, `usePermissions`, the registry, route
   guards, `HrField`/`AdminUi`, `withConnection`/`withTransaction`/`POOLS`, `AppError`,
   `sendSuccess`/`sendPaginated`, Pino logger. No parallel helpers, no new HTTP/UI framework.
3. **No new dependencies and no shared-component redesign** without the shared-infra/dependency
   approval gate (the form specs call it **G3**).
4. **No DDL, new columns, tables, sequences or data backfill** without the database approval gate
   (the form specs call it **G1**). Where a proposal says "new field", the module file states
   whether it fits an existing `ATTRIBUTE*` column, is derived/computed, or needs DDL.
5. **No new workflow / approval / email / status transitions** until the owner explicitly approves
   the change. Requisition, interview, Production Orientation and Probation have module-specific V2
   integration code; live configuration is a separate operational gate. Future proposals must
   distinguish existing behavior from additional workflow changes.
6. **No invented table/column/endpoint/permission.** If the repo and the proposal disagree, stop and ask.
7. **Respect approved KSA-specific rules** for currency, dates, Arabic text, and work calendars where a
   form needs them. Do not invent legal policy or apply every localization field to every form.
8. **AI is assistive only.** No autonomous write to business data, no PII sent to an unapproved
   provider, every AI output needs a visible "AI suggested — review" state and a human accept/reject.

---

## 4. How to use a module file

For each module the file contains the same 11 sections:

1. **As-is** — what the code and specs actually do today (including features already built, so we
   do not re-propose them).
2. **Gaps** — concrete problems with today's behaviour.
3. **New fields** — field name, EN/AR label, type/values, requiredness, storage decision, validation.
4. **Live validation & error prevention** — the "no errors at all" contract.
5. **UI/UX upgrade** — layout, wizard, accessibility, bilingual, performance.
6. **Connections** — which module/entity it talks to, in which direction, and through what touchpoint.
7. **Automation — Phase A (no AI)** — deterministic rules and triggers.
8. **Automation — Phase B (with AI)** — assistive capabilities with human approval.
9. **Delivery plan** — P0 quick wins / P1 / P2 with dependencies and gates.
10. **Acceptance criteria** — how we prove it works.
11. **Open questions for the owner** — decide before implementation.

---

## 5. Review focus by module

These are review topics, not implementation approvals. The review will confirm current behavior and user value before accepting any change.

| Module | Initial review focus |
|---|---|
| Requisition | Check whether existing request context and report filters meet recruiter and manager needs before proposing a shared Hiring Case. |
| Interview | Assess candidate-source capture as a minimal reporting field. Review candidate identity and contact data separately because they raise privacy and storage questions. |
| Offer | The HR acceptance action already exists. Review only a demonstrated need for expiry or a candidate-facing response path. |
| Orientation | Review the current session-entry flow before proposing checklists or automatic creation. |
| Probation | Review the current evaluation form before proposing goals, recurring reviews, or automatic decisions. |
| Cross-module | Prefer existing links and supported report filters. Defer new data models, shared storage, notifications, and AI until a specific need is approved. |

## 6. What is deliberately NOT in this library

- Rewriting the existing CRUD/DB layer (already implemented and tested).
- Workflow/approval engines, SMTP email, RBAC changes or new permissions (separate approved change).
- Migration of recruitment data from `XXZP*` legacy tables to `XX_ZRV_*` (possible future architecture decision — flag, do not assume).
- Redesign of unrelated HR forms (appraisal, clearance, visas, employee services).
- Any claim that a proposal is implemented. All files are planning documents only.
