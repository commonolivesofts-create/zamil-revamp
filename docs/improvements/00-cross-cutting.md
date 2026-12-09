# 00 — Cross-cutting strategy, KSA baseline, connections & automation

> Proposal only. This is the shared layer for
> [`01` Personnel Requisition](01-personnel-requisition.md) →
> [`02` Interview Assessment](02-interview-assessment.md) →
> [`03` Employment Offer](03-employment-offer.md) →
> [`04` Orientation Training](04-orientation-training.md) →
> [`05` Probation Evaluation](05-probation-evaluation.md).

---

## Review status (2026-12-07)

The owner approved documentation corrections and the documentation-first plan. No product-feature
implementation is approved by that decision. See [`HR-RECRUITMENT-PLAN.md`](HR-RECRUITMENT-PLAN.md).

- **Deferred:** Hiring Case storage/timeline, candidate identity profile, broad KSA fields, downstream
  offer automation, durable notifications, and AI features.
- **Declined for the current scope:** browser `localStorage` drafts, shared document storage, and bulk actions.
- **Next review:** candidate-source capture as a focused item in file 02. No field values or storage
  choice are approved yet.

## 1. Verified current state

| Area | Today |
|---|---|
| Forms | Five recruitment forms use the authenticated backend APIs. Their current routes and behavior are documented in docs/client/features/hr-recruitment.md. |
| Existing capabilities | A recruitment dashboard and reports, searchable pickers, requisition attachments, and bilingual offer preview and print are present. Do not re-propose these without identifying a specific remaining gap. |
| Backend | Express, Joi, and Oracle use the existing recruitment routes and repositories with RBAC, CSRF, and audit behavior. The current implementation is authoritative over this proposal. |
| Statuses | Statuses are form-specific and preserve legacy values. Offer saves use Complete (shown as Completed in the client). HR acceptance changes the offer to Accepted and updates the linked requisition. Do not introduce a global stored status vocabulary without a separate decision. |
| Hand-offs | Requisition to interview and interview to offer exist. HR can record offer acceptance, which updates the linked requisition. Offer to orientation or probation is not connected. |
| Workflow | Requisition and interview have Workflow Manager V2 submit/resubmit and approval-timeline integrations. Their services check whether each form is live at runtime; the live configuration was not checked for this review. Orientation and probation remain separate forms, and their V2 setup guidance does not prove form integration is live. |
| Data gaps | No candidate-source or stable candidate ID field, shared Hiring Case timeline, browser-persisted draft, offer expiry or candidate-token acceptance flow, or offer-to-orientation/probation hand-off was found in current recruitment source. |

The recruitment audit says report dialogs do not pass supported filters and sort options. Current requisition-report source contradicts that finding: it configures search, status, reason, and date filters plus sortable columns through the shared report component. Treat the audit finding as stale for requisitions and verify each remaining report before proposing a fix.

Historical status notes in a removed summary are not implementation evidence. Use the current feature guide, audit, and source to verify status.

## 2. Direction for future reviews (not an approved feature scope)

1. Keep the existing forms and hand-offs easy to follow; add a shared case model only if existing links cannot answer a confirmed user need.
2. Prevent predictable field errors in the client while keeping server validation and authorization authoritative.
3. Add localization, identity, and compliance data only where a specific form needs it and HR/legal owners approve the source and rules.
4. Automate repeated steps only after the trigger, owner, downstream record, and legacy-data effects are clear. Consider AI later, with human review and an approved data boundary.
5. Capture documents and audit evidence only where the current process requires them.

## 3. Localization and compliance topics for review

These are questions to resolve for a specific form, not requirements to apply across all five forms. Do not add a field or enforce a rule until HR/legal owners confirm the need, allowed data, source, and policy.

| Topic | Decision needed before implementation |
|---|---|
| Arabic labels and RTL | Which users and screens need Arabic UI, and who owns reviewed translations? |
| Hijri and Gregorian dates | Which dates need both calendars, and which calendar is authoritative for storage? |
| Candidate identity and work authorization | Which exact fields may be stored, at which recruitment stage, and under what retention rule? |
| Saudization categories | Which approved HR policy and category list applies to each form? Do not assume quota rules or overrides. |
| GOSI, WPS, and contract terms | Which data is required in recruitment, and which downstream system owns it? |
| Probation duration and extension | Use an owner-approved HR/legal rule; do not set a default legal cap in this proposal. |
| Work calendar and holidays | Use the organization's approved calendar; do not hardcode a weekend or public-holiday schedule here. |
| Currency and digit handling | Keep existing numeric behavior unless a specific form has a demonstrated localization gap. |
| Candidate consent and retention | Confirm the approved consent text, purpose, retention period, and deletion process before adding candidate data or AI processing. |
| AI data boundary | No provider or candidate-data processing is approved by this proposal. |

## 4. Hiring Case concept (deferred)

> **Concept only, not current workflow:** The diagram below shows the unapproved target-state idea.


```
                          ┌───────────────────────────────────────────────┐
                          │              HIRING CASE (thread)             │
                          │  hiringCaseId · requisitionNo · candidateId   │
                          └───────────────────────────────────────────────┘
                                             │
   ┌───────────────┐   hand-off    ┌─────────▼──────────┐   hand-off   ┌────────────────┐
   │ 1 REQUISITION │ ────────────▶ │ 2 INTERVIEW(S)     │ ───────────▶ │ 3 OFFER        │
   │ 1060          │               │ 1061 (many rounds) │              │ 1062           │
   └───────┬───────┘               └─────────┬──────────┘              └────────┬───────┘
           │ budget / grade / Saudization      │ source / scores / CV            │ accepted
           │                                   │                                 │
           │                          ┌────────▼─────────┐                        │
           │                          │ CANDIDATE 360    │◀───────────────────────┘
           │                          │ identity + docs  │
           │                          └────────┬─────────┘
           │                                   │ becomes employee
           │                                   ▼
           │                          ┌────────────────────┐   completion   ┌─────────────────┐
           └─────────────────────────▶│ 4 ORIENTATION 1101 │ ─────────────▶ │ 5 PROBATION 1064│
                     new-hire context │ checklist / signoff│   start date   │ 30/60/90 review │
                                      └────────────────────┘                └────────┬────────┘
                                                                                     │
                                                     ┌───────────────────────────────▼────────┐
                                                     │ Employee master · Appraisal · Training  │
                                                     │ Hub · Payroll/GOSI/WPS (future)         │
                                                     └──────────────────────────────────────────┘
```

**Decision: deferred.** No Hiring Case header, mapping table, or ATTRIBUTE correlation convention
is approved. The existing requisition, interview, offer, and requisition-acceptance links remain the
current flow. If users later need a combined view, first assess whether a read-only timeline can use
those links; any new storage needs a separate G1 decision.

---

## 5. Cross-module connections and decisions

| From to | Current behavior | Recommendation |
|---|---|---|
| Requisition to Interview | Existing create-interview action. | Keep. Add context only where review shows users re-enter data today. |
| Interview to Offer | Existing create-offer action for eligible assessments. | Keep. Review candidate-source data separately in file 02. |
| Offer acceptance to Requisition | HR acceptance action updates the linked requisition and records the acceptance event. | Already implemented; do not re-propose as new work. |
| Offer to Orientation | No direct hand-off. Orientation uses existing employee data. | Defer until the employee mapping and CI3 impact are defined (G1/G4). |
| Offer to Probation | No direct hand-off. Probation remains a separate form. | Defer until the accepted-offer and employee-record lifecycle is defined (G1/G4). |
| Orientation to Probation | No direct hand-off is documented. | Defer; no confirmed user need or evidence contract yet. |
| Probation to Appraisal or Training Hub | No direct hand-off is documented. | Defer until HR defines a concrete action and recipient. |
| Dashboard measures | Dashboard and reports exist. | Define source data and metric rules before adding sourcing ROI, acceptance, retention, or Saudization measures. |
| Shared document store | Requisition attachments exist; a shared versioned store is not present. | Declined for the current scope. Keep evidence with its form unless a cross-form requirement is demonstrated. |
| Durable notifications | Toast feedback exists; a notification center and deadline jobs are not established. | Defer pending approved triggers, owners, timing rules, and workflow integration. |
| Training Hub recommendations | No recruitment hand-off is documented. | Defer; do not auto-enroll or add a new integration now. |

## 6. Validation and draft safety

Keep the existing client validation and server Joi validation. Client feedback should prevent predictable input mistakes; the server remains authoritative for validation, authorization, and business-state changes. Do not promise that a user can never receive a server rejection.

For any future approved field, verify its exact field path, accepted values, length limits, and date/number rules against the backend contract. Map known validation failures to the relevant field and keep database details out of client messages.

**Browser draft storage is declined for the current scope.** The recruitment audit found no local or session storage use. Do not persist candidate data in browser storage. If durable draft recovery is later required, define access, retention, and deletion rules before considering a server-side draft.

## 7. UX proposals and priority

| Upgrade | User value | Recommendation |
|---|---|---|
| Hiring Case timeline | One view of records and next actions. | Defer until the existing record links and a real cross-form user need are verified. |
| Command palette | Faster navigation for frequent users. | Defer; no documented navigation problem requires it. |
| Saved views and filters | Requisition already has report filters and sortable columns. | Defer saved-view storage. Verify current filter behavior per report before proposing further work. |
| Table density and column chooser | Fit large reports to user needs. | Defer until users report a density or column problem. |
| Bulk actions | Apply changes to many records. | Declined for the current scope; mass status and ownership changes need separate permission, audit, and recovery design. |
| In-app notification center | Keep durable action reminders. | Defer; a toast is not a notification service, and triggers and ownership are not approved. |
| RTL and bilingual switch | Support Arabic-speaking users. | Per-screen decision after language needs and translations are defined; no global RTL switch now. |
| Accessibility | Support keyboard, assistive technology, focus, and contrast needs. | Keep as a quality requirement for each approved screen change, not a separate shared-framework project. |
| Empty, loading, permission, and timeout states | Avoid blank or confusing screens. | Existing recruitment state components are documented; fix a specific missing state if one is found. |
| Performance | Keep large lists responsive. | Measure representative use before adding virtualization or other optimization. |

## 8. Automation strategy — rules first, only when approved

No new rules engine, background job runner, routing service, or AI integration is approved in this review. The first two manual hand-offs already exist. Additional automation must identify the trigger, owner, target record, retry behavior, and effect on CI3 before implementation.

### 8.1 Deterministic automation candidates

| Pattern | Current status and recommendation |
|---|---|
| Triggered hand-offs | Requisition to interview and interview to offer already exist. Offer to orientation/probation is deferred. |
| Derived fields | Use the existing server-side calculations. Add new derived values only with a module-specific need and acceptance rule. |
| Eligibility and compliance checks | Defer until HR/legal owners provide approved rules. Do not enforce guessed legal limits. |
| Candidate duplicate detection | Defer until candidate identity fields, permitted data, and retention are decided. |
| Checklist generation | Orientation has existing session behavior. Defer new role-based templates and template version storage. |
| Deadline jobs | Defer; no recruitment job runner or approved due-date policy is established. |
| Routing and reminders | Defer until ownership rules and notification behavior are approved. |
| Idempotency | Require safe retry behavior for any future approved automated action; do not build a general automation framework now. |

### 8.2 Assistive AI candidates

No AI features are enabled or approved. CV extraction, interview summaries, matching, salary suggestions, bilingual drafting, compliance explanations, and learning recommendations remain future options, not commitments. AI must not set hiring outcomes or write business data autonomously.

If an AI feature is reviewed later, first approve the provider and data boundary, candidate consent and retention, human accept/reject behavior, logging, and fairness review. Never send candidate PII to an unapproved provider.

## 9. Phased roadmap

| Phase | Scope | Approval |
|---|---|---|
| **P0 — Documentation correction** | Correct this cross-cutting file and link the review plan. | Approved; documentation only. |
| **P1 — One-file review** | Review files 01–05 in order, recording implemented, approved, deferred, and declined items. | Owner decision per proposal. |
| **P2 — Scoped implementation** | Implement only a concrete module change the owner explicitly approves. | Apply G1–G4 gates where relevant. |
| **P3 — Future architecture** | Workflow integration, shared data models, durable notifications, and AI. | Separate business and architecture decisions. |

## 10. Acceptance criteria for this review

1. The current-state description matches the feature guide, audit, and recruitment source.
2. Existing hand-offs and workflow limits are distinguished from future proposals.
3. Each proposal has a recorded state: implemented, approved pending, deferred, or declined.
4. No product feature, database change, workflow, shared component, or AI integration is implemented from proposal text alone.
5. Any later approved feature has its own measurable, module-specific acceptance criteria and respects G1–G4.

## 11. Open questions for the owner

Resolve a question only if its related proposal is selected for further review; none of these questions blocks the documentation correction.


1. Is a **Hiring Case** header + mapping table approved (G1), or should we use an `ATTRIBUTE*` correlation convention?
2. What is the **approved Saudization/Nitaqat policy** and who may override it?
3. Exact **Saudi Labour Law probation limit and extension rule** to enforce in validation?
4. Which **identity fields** (Iqama, National ID, National Address) are we allowed to store, and are there check-digit rules?
5. Is the **Workflow Manager** approved for these five forms, or must automation stay in-app/rule-only for now?
6. Which **AI provider** is approved for KSA/PDPL, and may candidate CVs/transcripts be processed?
7. Are **HR-only overrides** (ticket status, budget band, compliance) to be recorded in an audit/history table (G1)?
