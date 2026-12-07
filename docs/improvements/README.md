# HR Recruitment — Improvement & Modernization Library

> **Status: Proposal only.** Nothing in this folder is approved for implementation yet.
> Read [`00-cross-cutting.md`](00-cross-cutting.md) first, then the module you are reviewing.
> Each module file ends with **Open questions for the owner** — resolve those before coding.

---

## 1. Purpose

This library is a gap analysis and feature proposal for the **HRMS recruitment module** of
Zamil Digitalization (the five legacy forms 1060, 1061, 1062, 1101, 1064). It is written so that
you can review one module at a time, approve a scope, and hand a single file to the coding
assistant as the implementation brief.

The goal is not a cosmetic refresh. The goal is a **Saudi-industry-standard, modern hiring
platform** that gives the client capabilities the legacy PHP system never had:

- one continuous **Hiring Case** from request to probation confirmation,
- **zero-surprise data entry** (live validation everywhere, server-authoritative),
- **bilingual AR/EN + Hijri/Gregorian** by design,
- **KSA labour-compliance guardrails** (Saudization, Iqama/work permit, GOSI/WPS, probation limits),
- **rules-based automation first**, then **assistive AI with human approval**.

---

## 2. Module index (review order you requested)

| # | File | Business module | Legacy form | Current feature folder | Status |
|---|------|-----------------|-------------|------------------------|--------|
| 0 | [`00-cross-cutting.md`](00-cross-cutting.md) | Shared standards, KSA baseline, module connections, automation strategy | — | all | Read first |
| 1 | [`01-personnel-requisition.md`](01-personnel-requisition.md) | Personnel / Personal Requisition | 1060 | `client/src/features/hr-recruitment/requisition` | Proposal |
| 2 | [`02-interview-assessment.md`](02-interview-assessment.md) | Interview Assessment | 1061 | `client/src/features/hr-recruitment/interview` | Proposal |
| 3 | [`03-employment-offer.md`](03-employment-offer.md) | Employment Offer | 1062 | `client/src/features/hr-recruitment/offer` | Proposal |
| 4 | [`04-orientation-training.md`](04-orientation-training.md) | Orientation Training (New Hire Training) | 1101 | `client/src/features/hr-recruitment/orientation` | Proposal |
| 5 | [`05-probation-evaluation.md`](05-probation-evaluation.md) | Probation Evaluation | 1064 | `client/src/features/hr-recruitment/probation` | Proposal |

Backend counterparts live under `server/src/modules/hr/{requisitions,interview-assessments,
employment-offers,orientation-trainings,probation-evaluations}/`.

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
5. **No workflow / approval / email / status transitions** until the owner explicitly approves it.
   The five specs put workflow **out of scope**; several propose it as a future phase only.
6. **No invented table/column/endpoint/permission.** If the repo and the proposal disagree, stop and ask.
7. **KSA business time, SAR currency, Arabic-Indic digit normalization, byte-limited Oracle text,
   Hijri/Gregorian dual dates, RTL** are first-class requirements, not afterthoughts.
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

## 5. One-line summary of the biggest wins

| Module | The single most valuable thing to add |
|---|---|
| Requisition | Turn it into the **hub of a Hiring Case** (headcount, budget, Saudization, location, sourcing plan) with a live "days open" and a one-click interview hand-off that already exists today — but with budget/compliance context attached. |
| Interview | **`candidateSource` + stable candidate identity + contact fields + interview rounds.** We literally cannot report "where did this hire come from" today. |
| Offer | A real **offer lifecycle + expiry + acceptance link**, structured KSA contract fields, and an automatic hand-off to onboarding/probation on acceptance. |
| Orientation | A **completion checklist with new-hire acknowledgement** and per-session status, replacing "a list of dates" with a measurable onboarding plan. |
| Probation | **30/60/90-day reviews, goals, signatures and a confirm/extend/terminate decision**, auto-created from the accepted offer. |
| Cross | A single **Hiring Case timeline** connecting all five, plus one shared live-validation contract so users never see a server error they could have prevented. |

---

## 6. What is deliberately NOT in this library

- Rewriting the existing CRUD/DB layer (already implemented and tested).
- Workflow/approval engines, SMTP email, RBAC changes or new permissions (separate approved change).
- Migration of recruitment data from `XXZP*` legacy tables to `XX_ZRV_*` (possible future architecture decision — flag, do not assume).
- Redesign of unrelated HR forms (appraisal, clearance, visas, employee services).
- Any claim that a proposal is implemented. All files are planning documents only.
