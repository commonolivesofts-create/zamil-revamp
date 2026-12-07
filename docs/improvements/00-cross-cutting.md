# 00 — Cross-cutting strategy, KSA baseline, connections & automation

> Proposal only. This is the shared layer for
> [`01` Personnel Requisition](01-personnel-requisition.md) →
> [`02` Interview Assessment](02-interview-assessment.md) →
> [`03` Employment Offer](03-employment-offer.md) →
> [`04` Orientation Training](04-orientation-training.md) →
> [`05` Probation Evaluation](05-probation-evaluation.md).

---

## 1. As-is (what the recruitment module already is)

| Area | Today |
|---|---|
| Forms | Five React wizards in `client/src/features/hr-recruitment/{requisition,interview,offer,orientation,probation}` with locked steps, shared `HrField` live byte/number/phone validation, dirty tracking, server-error→field mapping, autosave of unsaved input *on error* (not to storage). |
| Already-built "modern" features | Recruitment dashboard (KPIs, funnel, trends, batched counts), interview comparison, hiring suggestions, offer live preview + bilingual A4 print, insight reports, employee/periodwise reports, searchable employee pickers, attachments on requisition. **Do not re-propose these.** |
| Backend | Express 5 + Joi 18 + Oracle (`XXZP*` legacy tables), thin controllers, services, repositories, CSRF/RBAC, `countsBody` batch endpoint, Supertest tests. |
| Statuses | Two vocabularies coexist: legacy mixed-case (`Draft`/`Inprocess`/`Approved`/`Rejected`, `Incomplete`) and client uppercase labels (`COMPLETE`/`SUBMITTED`). This causes confusion. |
| Hand-offs (existing) | Requisition → "Create interview assessment"; Interview → "Create employment offer". Offer → orientation/probation is **not** connected today. |
| Workflow | Explicitly out of scope in all five specs. "Submit for Approval" shows a pending notice only. |
| Data gaps | No candidate source, no stable candidate ID, no phone/email, no offer lifecycle/expiry, no probation goals/reviews/signatures, no unified timeline. |

---

## 2. Strategic goals

1. **One Hiring Case, not five forms.** Every record carries a `hiringCaseId`/correlation key so a
   manager can open one timeline: request → interviews → offer → onboarding → probation → decision.
2. **Zero-surprise entry.** A user should never be able to submit something the server rejects:
   inline live validation, a pre-submit validity summary, and preserved unsaved input.
3. **Saudi-first by default.** Bilingual AR/EN, RTL, Hijri/Gregorian, SAR, Arabic-Indic digits,
   KSA labour-compliance guardrails.
4. **Automation before AI.** Exhaust deterministic rules first; add AI only where it removes real
   human effort, always with human approval.
5. **Evidence at every step.** Attachments, checklists, audit history and timestamps — not just
   text fields.

---

## 3. KSA localization & compliance baseline (applies to all five)

> Legal values below are **HR/legal-owner confirmations**, not assumptions. Where a limit is
> quoted (e.g. probation duration), the UI must show "confirm with HR policy" until approved.

| Capability | Why it matters in Saudi Arabia | Where it lands |
|---|---|---|
| **Bilingual AR/EN with RTL** | Official documents and candidate names are often Arabic; offers are bilingual today but other forms are EN-first. | Shared `HrField`/shell; per-field `_ar` twins where printed. |
| **Dual Hijri/Gregorian dates** | Contracts, offer start dates and HRSD correspondence use Hijri. Offer already has a Hijri helper (`CON_NUM_TO_ARABIC`, `NLS_CALENDAR='Arabic Hijrah'`). | All date fields: show both, store ISO/Gregorian + server-derived Hijri. |
| **Employee/National ID & Iqama fields** | `iqamaNumber`, `iqamaExpiry`, `workPermitStatus`, `sponsorshipTransferRequired`, `nationalAddress`, `mobile`, `email`. Validation: Iqama/National ID length + check-digit where applicable, expiry must be in the future. | Interview, Offer, Orientation, Probation (prefill from employee master where possible). |
| **Saudization / Nitaqat** | Requisitions must record whether a Saudi national is required or an expat is permitted and under which quota category; reporting needs this. | Requisition (planning), Offer/Onboarding (actual nationality), dashboard. |
| **GOSI & WPS** | Social insurance registration and Wage Protection System eligibility affect offer/onboarding data and downstream payroll. | Offer, Onboarding → future payroll/employee-services link. |
| **HRSD / Mudad e-contract** | Contract type (limited/unlimited term), duration, probation clause. Data must be captured even if the e-contract integration is a later phase. | Offer (contract fields), Probation (duration evidence). |
| **Saudi Labour Law probation limit** | Common practice caps probation (often quoted as 90 days, extendable once) — **confirm exact policy with legal/HR owner before enforcing any cap**. | Offer default, Probation validation, Extension rule. |
| **Saudi working week / Friday–Saturday weekend** | Scheduling of interviews, training sessions and review dates must skip the correct weekly holiday and public holidays. | Interview scheduling, Orientation session dates, Probation review dates. |
| **SAR currency & Arabic-Indic digits** | Salary fields already normalize Arabic-Indic digits; extend the same primitive to all numeric inputs and show `SAR` unit. | Shared numeric field. |
| **PDPL (Personal Data Protection Law)** | Candidate CVs, phone, email, interview notes and AI processing need a recorded consent + retention rule. | Interview `consentAt`/`consentVersion`; AI section below. |
| **Data residency** | Keep Oracle as system of record; any AI provider must be owner-approved and must not retain PII. | AI governance below. |

---

## 4. The "Hiring Case" — the connection model that ties everything together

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

**Storage decision (needs G1 approval):** a small `XX_ZRV_*` (or `XXZP`) "hiring case" header +
a mapping table `case ↔ requisition / interview / offer / orientation / probation` is the clean
solution. A lower-DDL interim option is a shared correlation key stored in the existing
`ATTRIBUTE*` columns of each header (e.g. `ATTRIBUTE12`) with a documented convention — but that
is fragile and must be agreed, not assumed.

---

## 5. Cross-module connection matrix

| From → To | Data passed | Trigger | Touchpoint today | New capability proposed |
|---|---|---|---|---|
| Requisition → Interview | `requisitionNumber`, `jobName`, grade, budget, location, Saudization flag | HR clicks "Create interview assessment" (exists) | `CreateInterviewAssessment.jsx`, `ATTRIBUTE4`/`ATTRIBUTE4` of interview header | Prefill location/BU/grade/budget band; carry `hiringCaseId`. |
| Interview → Offer | `intNo`, candidate, position, `reqNo`, outcome `Passed` + status `Approved` | "Create employment offer" (exists) | `CreateEmploymentOffer.jsx`, `candidates` lookup §8.5 | Carry source, CV, scores, salary expectation and consent into offer. |
| Offer → Requisition | `ticketStatus` `Accepted` (HR-only data field) | Offer acceptance | Existing `POST /:id/recruitment-status` + `ATTRIBUTE1/14/15` | Auto-set with full audit + "Offer accepted" event on the timeline. |
| Offer → Orientation | employee no., joining date, BU, grade, contract/probation clause | Offer accepted + employee exists | **None today** | Auto-create a role-based orientation plan draft (not auto-save). |
| Offer → Probation | joining date + probation period from line | Offer accepted | **None today** | Auto-create probation draft with 30/60/90 review dates. |
| Orientation → Probation | completion %, mandatory sessions, sign-off | Manager confirms orientation | **None today** | Attach completion evidence to the probation record. |
| Probation → Appraisal / Employee Services | final decision, rating, development needs | Probation confirmed | **None today** | Hand-off to existing performance appraisal / training hub. |
| Any → Dashboard | counts, funnel, aging, time-to-fill, source effectiveness | Batched `countsBody` | `dashboardModel.js` | New KPIs: sourcing ROI, offer acceptance rate, 90-day retention, Saudization mix. |
| Any → Document store | CV, JD, certificates, signed offer, checklist evidence | Per form | Requisition attachments only | Shared document drawer on the Hiring Case with versioning + virus scan. |
| Any → Notifications | "action needed", "overdue", "hand-off ready" | Rule triggers | In-app toast component exists | Notification centre (in-app only; no email until approved). |
| Training Hub (`traininghub/`, `hr-talent-management`) | recommended courses from skill gaps | Probation final review / low rating | Separate root folder | "Recommend learning" action with explicit user trigger. |

---

## 6. Shared live-validation contract ("no errors at all")

One rule set, two implementations (client `HrField` + server Joi), one error message.

| Primitive | Client behaviour | Server behaviour |
|---|---|---|
| `required` |Inline "Required" on blur; submit button disabled with a summary of missing fields. | Joi `.required()`, `400 VALIDATION_ERROR` with `details[{field,message}]`. |
| `utf8Bytes(max)` | Counter shows bytes used, turns amber at 90%, red at max; Arabic counts ~2 bytes (already implemented). | `dbText(max)` byte check; never let Oracle raise. |
| `number(min,max,decimals)` | Strip commas/Arabic-Indic digits, reject `e`/`+`/negative before submit (already implemented). | Joi number with same bounds; store NVL defaults. |
| `isoDate` | Date picker + manual ISO entry validated as a real calendar date; Hijri preview. | `isoDate` custom regex + real-date check. |
| `dateOrder(a,b)` | "To must be on/after From" shown immediately on either change. | Cross-field Joi `.min()` / custom compare. |
| `conditional(requiredWhen)` | Show/hide with focus management and clear the hidden value (e.g. Replacement → `replacementFor`). | Joi `.when()`; reject contradictory payloads. |
| `enum` | Autocomplete/select only allowed values; free text rejected with allowed-values hint. | Joi `.valid(...)`. |
| `identity` (Iqama/National ID/mobile) | Format mask + check-digit/length hint; no error until complete. | Joi pattern + optional check-digit helper. |
| `duplicate` | Debounced lookup while typing (name+mobile or national ID); "Possible existing candidate" soft warning, never a hard block. | Server duplicate query; returns candidates for review, does not reject. |
| `pair/overlap` (orientation times) | Inline per-row error, focus the row (already implemented). | Same rules in Joi; reject even if browser bypassed (already implemented). |

**Error-state rules:** every error is linked with `aria-describedby`, focus moves to the first invalid
field on the relevant step, the invalid value is **never saved**, and the message explains how to fix
it (not "invalid input"). Use an `aria-live` summary: "3 fields need attention" with links.

**Draft safety:** extend today's "preserve on error" into real **local autosave** (debounced to
`localStorage` keyed by form+id, cleared on successful save) plus a "Recover unsaved draft?" banner.
No PII in the browser beyond the session; clear on logout.

---

## 7. UX system upgrades (shared, benefit all five)

| Upgrade | User value | Build note |
|---|---|---|
| **Hiring Case timeline** | One place to see every step, owner, timestamp, attachment and next action. | New shared component; reads counts/detail endpoints — no new API unless case header approved. |
| **Command palette / quick actions** (`Ctrl/Cmd+K`) | Create requisition, jump to record, "Create interview" without hunting menus. | Reuse registry actions; no new dependency. |
| **Saved views & filters** | Per-user "My urgent requisitions", "Offers expiring this week". | Store filter JSON in user preference/localStorage; server keeps authoritative filters. |
| **Table density + column chooser** | Handle 100s of rows on small screens. | Extend existing report pager/drawer. |
| **Bulk actions** | Export CSV/XLSX, assign owner, change ticket status (HR only) with confirm + undo where possible. | Server-side export endpoint; never retry uncertain POST/PUT automatically. |
| **In-app notification centre** | Overdue interviews, expiring offers, unsigned probation reviews. | Rules engine + toast component; no SMTP yet. |
| **RTL + bilingual switch** | Arabic labels/layout without losing field semantics; keep EN for printed legal docs. | `dir="rtl"` on shell; per-field `_ar`. |
| **Accessibility** | Keyboard-only wizard, visible focus, live regions, contrast, 44px targets. | Extend `HrField`; verify with the manual guide in `docs/HR-RECRUITMENT-FORM-VALIDATION-TESTING.md`. |
| **Empty/loading/permission/timeout states** | No blank screens or "undefined". | Standard components already exist (`RecruitmentLoader`, `RecruitmentPending`, `RecruitmentToast`). |
| **Performance** | Virtualize/ paginate long lists (pageSize ≤100 already), debounce lookups, batch counts (already), memoize derived scores. | Measure with representative KSA data volumes before optimizing. |

---

## 8. Automation strategy — Layer 0 → Layer 3

```
Layer 3  AUTONOMOUS AI            ❌ Not recommended now (legal/PDPL/explainability)
Layer 2  ASSISTIVE AI             ✅ Drafts, summaries, extraction, predictions — human accepts/rejects
Layer 1  RULES / NO AI            ✅ Do this first: triggers, validation, routing, reminders, defaults
Layer 0  MANUAL (today)           ⚠️ Current state
```

### 8.1 Phase A — automation **without AI** (deterministic, build first)

| Pattern | Example across modules | Guardrail |
|---|---|---|
| **Trigger → action hand-off** | Requisition saved → interview draft; Passed+Approved → offer draft; Offer accepted → orientation + probation drafts. | Create **drafts**, never auto-commit business facts. Existing hand-offs already do this for the first two. |
| **Derived fields** | ID/INT_NO/reference, totals, scores/bands, Hijri & Arabic words, orientation days/hours, aging "days open", due dates (30/60/90). | Server computes; client displays. No user override of derived values. |
| **Eligibility & compliance checks** | Requisition needs Saudization justification; Iqama expiry in future; offer within requisition budget band; probation ≤ approved limit. | Hard block only for legal/compliance; soft warning otherwise. HR override recorded with reason. |
| **Duplicate detection (exact)** | Candidate by mobile/national ID; open requisition by job+dept; offer by `intNo`. | Warning + reviewer decision, not silent block. |
| **Checklist generation** | Role-based orientation sessions (already static), onboarding/docs checklist, probation review schedule. | Template version stored on the record so old records stay reproducible. |
| **Deadline jobs** | Overdue interview, offer `acceptBy` expires, orientation session incomplete, probation review due. | Time-based job runner needed → **approval gate**; prefer Workflow Manager if owner approves these forms. |
| **Routing** | Assign to HR owner by BU/location; notify hiring manager on new hand-off. | In-app only; no email until workflow/email scope approved. |
| **Idempotency** | Every automated action keyed by `{form, recordId, action, version}` so retries cannot double-create. | Required for all triggers. |

### 8.2 Phase B — automation **with AI** (assistive, human-in-the-loop)

| Capability | Input | Output | Human approval | Risk / guardrail |
|---|---|---|---|---|
| JD → structured requisition | Uploaded JD (PDF/DOCX) | title, grade, skills, qualifications, experience bands, location | User reviews every field before it enters the form | Store extracted text; never auto-save; PDPL/consent for uploaded docs. |
| Salary & effort guidance | Historical requisitions/offers, grade, location | suggested salary band, time-to-fill risk, sourcing mix | Advisory badge only | No automatic decision; show data sources and confidence. |
| CV → candidate profile | CV + consent | name, contact, nationality, Iqama status, experience, education, skills | User confirms/corrects | No PII to unapproved provider; redact before logging; retention rule. |
| Interview copilot | JD + scorecard + (optionally) transcript with consent | suggested ratings, evidence quotes, bilingual summary | Interviewer accepts/edits each rating | **Bias monitor**; never let AI set `outcome`; log prompt/model/version. |
| Source attribution & funnel insight | `candidateSource` + outcomes | channel effectiveness, cost-per-hire, drop-off | Read-only report | Requires the new source field first. |
| Bilingual drafting | English/Arabic source text | offer clauses, orientation plan, probation narrative | User edits/accepts | Keep legal wording under HR control; template versioning. |
| Compliance pre-check | Captured KSA fields | "Possible issue: probation > approved limit", "Iqama expires in 30 days" | HR decides | Rules engine remains the authority; AI explains, never overrides. |
| Gap → learning recommendation | Probation ratings, JD skills | courses from Training Hub | Employee/manager accepts | Explainable recommendation; no auto-enrolment. |

**AI governance (mandatory):** owner-approved provider and data boundary; no candidate PII in
logs/prompts without consent; explicit "AI suggested" UI state; accept/reject audit trail;
confidence threshold below which no suggestion is shown; prompt/model version stored with the
record; bias/fairness review before any AI output influences a decision.

---

## 9. Phased roadmap (high level)

| Phase | Scope | Gates |
|---|---|---|
| **P0 — data & validation** | New source/contact/identity fields, shared validation contract, draft autosave, status label normalization, Hiring Case correlation key. | G1 for columns/correlation table; shared-infra gate for `HrField` changes. |
| **P1 — connections & rules automation** | Offer→onboarding/probation drafts, timeline, saved views, notifications, derived compliance checks, bulk export. | G1 if new tables; workflow approval if any status transition/email is added. |
| **P2 — AI assist** | CV parsing, interview copilot, bilingual drafting, insights, learning recommendations. | PDPL/legal review, provider approval, bias review. |
| **P3 — not now** | Autonomous decisions, email workflow integration, schema migration to `XX_ZRV_*`. | Separate architecture decision. |

---

## 10. Acceptance criteria for the cross-cutting layer

1. A user can follow one `hiringCaseId` from requisition to probation decision without re-typing
   candidate/job data; each hand-off creates a **draft**, never a committed downstream record.
2. Every rule in §5 exists in client and server with the same field path and message; a direct API
   bypass returns `400 VALIDATION_ERROR` with no Oracle error text.
3. A browser refresh after 10 minutes of typing restores the unsaved draft; logout clears it.
4. All date/identity fields show AR/EN and Hijri/Gregorian where applicable; Arabic-Indic digits
   normalize to ASCII before save.
5. No PII appears in logs or unapproved AI prompts; every AI suggestion is visibly labelled and
   requires an explicit accept.

---

## 11. Open questions for the owner

1. Is a **Hiring Case** header + mapping table approved (G1), or should we use an `ATTRIBUTE*` correlation convention?
2. What is the **approved Saudization/Nitaqat policy** and who may override it?
3. Exact **Saudi Labour Law probation limit and extension rule** to enforce in validation?
4. Which **identity fields** (Iqama, National ID, National Address) are we allowed to store, and are there check-digit rules?
5. Is the **Workflow Manager** approved for these five forms, or must automation stay in-app/rule-only for now?
6. Which **AI provider** is approved for KSA/PDPL, and may candidate CVs/transcripts be processed?
7. Are **HR-only overrides** (ticket status, budget band, compliance) to be recorded in an audit/history table (G1)?
