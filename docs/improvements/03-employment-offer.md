# 03 — Employment Offer (Form 1062) — Improvement Proposal

> Proposal only. Read [`00-cross-cutting.md`](00-cross-cutting.md) first.
> Feature folder: `client/src/features/hr/recruitment/employment-offer/` ·
> Backend: `server/src/modules/hr/recruitment/employment-offer/` ·
> Tables: `XXZP_EMPLOYMENT_OFFER_HEADER_T` + `XXZP_EMPLOYMENT_OFFER_LINES_T` ·
> Spec: `docs/specs/README_employment_offer_form.md`.

> **Owner-approved exclusions:** Do not implement structured contract type/duration/probation/GOSI/WPS/gratuity/leave/address fields; any AI features; or the candidate panel, status header/countdown, revision-diff screen, collapsible contract section, salary gauge, hand-off cards, or general accessibility redesign.

---

## 1. As-is (today)

| Capability | Present? | Notes |
|---|---|---|
| Header + single bilingual benefits line (basic, housing, transport, vacation, ticket, medical, contract, start date, probation) | ✅ | AR/EN twins, salary→Arabic words, Hijri date helpers, A4 print. |
| Candidate lookup (Approved + Passed interviews), titles, allowance lookups | ✅ | The form uses the existing `excludeOffered` query to warn when any prior offer exists; the warning does not hide candidates or block reoffers. The legacy BU labels conflict; confirm the IDs before changing labels. |
| Offer report filters | ✅ | Search/date filters and a status filter for legacy `Incomplete` plus revamp `Complete` and `Accepted`; lifecycle-specific filters remain pending. |
| Live bilingual preview + print | ✅ | `OfferLivePreview`, `OfferPrintPage`, `printOfferLetter.js` — already modern. |
| Acceptance action (`acceptedDate`, `reason`) | ✅ | `POST /:id/accept`. |
| Live validation | ✅ | required header/start date, salary regex, digits-only `reqNo`, byte limits, requisition-number hint. |
| Offer status | ⚠️ | A saved offer is `Complete`; HR acceptance changes it to `Accepted`. No sent, viewed, declined, withdrawn, or expired states are implemented. Legacy `Incomplete` rows may still exist. |
| Offer number / version / expiry / accept-by deadline | ❌ | No business number, no version history, no deadline. |
| Structured KSA contract data (contract type, GOSI/WPS, national address, ID) | ❌ | Only free-text benefit lines. |
| Budget-band check against requisition | ❌ | No validation that offer salary matches approved band. |
| Hand-off to onboarding / probation on acceptance | ❌ | Biggest missing connection. |
| Secure acceptance (candidate-facing token/link) | ❌ | Acceptance is a back-office action only. |
| Requisition status update on acceptance | ✅ | HR acceptance sets the linked requisition to `Accepted` and records the accepted date in the same transaction. |

**Current fields:** `position`, `offerDate`, `division` (2 BU ids), salutation EN/AR, candidate name
EN/AR, `intNo`, `reqNo`, applicant signature, comments, and 9 bilingual benefit rows. Acceptance
date is stored on the linked requisition; the optional reason is recorded in the audit event.

---

## 2. Gaps / problems

1. **No candidate-facing lifecycle.** HR can distinguish saved (`Complete`) and accepted offers,
   but the system does not record whether an offer was sent, viewed, declined, withdrawn, or expired.
2. **No expiry / accept-by date.** Offers can sit open forever; no automatic reminder or expiry.
3. **No business offer number or version.** `HEADER_ID` is the only key; revised offers overwrite
   history with no audit trail of what was sent to the candidate.
4. **Save does not mean sent.** The existing `Complete` status means the offer was saved; it is not
   evidence that the offer was sent to the candidate. A richer lifecycle needs agreed states and
   transition ownership, while keeping the existing HR acceptance action.
5. **KSA contract essentials are missing:** contract type (limited/unlimited term), duration,
   probation clause length, GOSI registration, WPS eligibility, end-of-service gratuity, leave
   entitlement, national address, National ID/Iqama, mobile/email. The printed letter is bilingual
   but not structured for HRSD/Mudad or downstream payroll.
6. **No budget control.** The requisition has a budget band (proposed) but the offer never checks it.
7. **No hand-off to onboarding.** Acceptance does not create orientation or probation drafts — the
   next two modules start manually, so data is re-typed and dates drift.
8. **Acceptance is not candidate-verifiable.** No signed token, no acceptance evidence file, no
   timestamp visible to the candidate.
9. **BU labels are contradictory** in the legacy views (FPP/IPP swapped) — the spec says expose raw
   IDs and ask the owner; until resolved, users may pick the wrong division.

---

## 3. Proposed new fields

> **Additional status transitions need an owner decision** (the current `STATUS` column stores
> `Complete` or `Accepted`; a save is not evidence that an offer was sent). New repeating groups
> (approval/acceptance evidence, version history) need G1 tables.

| Field (camelCase) | Label EN / AR | Type & values | Req. | Storage | Validation / notes |
|---|---|---|---|---|---|
| `offerNumber` | Offer no. / رقم العرض | string, e.g. `OFF-<yy>-<seq>` | auto | NEW / `ATTRIBUTE12` | Business-facing number; stable across versions. |
| `offerStatus` | Status / الحالة | `Complete`, `Sent`, `Viewed`, `Accepted`, `Declined`, `Expired`, `Withdrawn` | owner-defined transitions | Existing `STATUS` column; verify values and CI3 consumers before extending | Keep legacy `'Incomplete'` rows readable; `Complete` means saved, not sent. No generic workflow engine. |
| `version` | Version / الإصدار | integer 1..n | auto | NEW child/table or `ATTRIBUTE13` | Each "send" increments; old version read-only. |
| `acceptByDate` | Accept by / الموعد النهائي للقبول | ISO date | ⚙️ | NEW | ≥ `offerDate`; default +7/14 days by policy. |
| `sentAt`, `viewedAt` | Sent / viewed timestamps | ISO datetime | auto | NEW | Needed for funnel KPI. |
| `candidateId` | Candidate ID / رقم المرشح | ref to Candidate 360 | auto | NEW | From interview hand-off; avoid re-typing identity. |
| `nationalIdOrIqama`, `iqamaExpiry` | ID / Iqama & expiry | string + date | ⚙️ | NEW | From Candidate 360; expiry warning. |
| `nationalAddress` | National address / العنوان الوطني | structured text | ⚙️ | NEW | KSA address fields (region, city, street, building, postcode, additional no.). |
| `mobile`, `email` | Mobile / email | phone + email | ✅ | NEW | From candidate; used for acceptance link. |
| `contractType` | Contract type / نوع العقد | `Limited Term`, `Unlimited Term`, `Seasonal`, `Trainee` | ✅ | NEW | KSA HRSD/Mudad contract types. |
| `contractDurationMonths` | Duration / المدة | integer 1–120 | when Limited | NEW | Feeds end date; record contract end. |
| `probationMonths` | Probation / فترة التجربة | integer 0–approved limit | ✅ (default from legacy line) | existing `PROBATIONARY_PERIOD` + numeric twin | Enforce approved KSA limit; store version + reason. |
| `gosiEligible`, `wpsEligible` | GOSI / WPS | Yes/No | ⚙️ | NEW | Downstream payroll/GOSI/WPS readiness. |
| `endOfServiceGratuity` | End-of-service / مكافأة نهاية الخدمة | text/amount | ⚙️ | NEW | KSA statutory entitlement; from policy. |
| `leaveEntitlementDays` | Annual leave / الإجازة السنوية | integer | ⚙️ | NEW | Legacy line has `annualVacation` free text; structure it. |
| `costCenter` | Cost centre / مركز التكلفة | lookup | ⚙️ | NEW | From requisition; finance. |
| `jobGrade` | Grade / الدرجة | from requisition | auto | NEW | Drives band check + orientation/probation plan. |
| `salaryCurrency` | Currency / العملة | `SAR` (fixed) | auto | NEW | Show unit on all salary fields. |
| `salaryBandMin/Max` (snapshot) | Approved band / النطاق المعتمد | numbers | derived | NEW | Copied from requisition at hand-off for comparison. |
| `acceptanceToken` / `acceptanceLink` | Acceptance link / رابط القبول | token + URL | auto when Sent | NEW | Signed, expiring, single-use; candidate-facing (host URL approved). |
| `acceptanceEvidence[]` | Acceptance evidence / إثبات القبول | files | ⚙️ | NEW child (G1) | Signed offer, ID copy. |
| `declineReason` | Decline reason / سبب الرفض | text ≤1000 bytes | when Declined | NEW | KPI by reason. |
| `withdrawReason` | Withdraw reason / سبب السحب | text ≤1000 bytes | when Withdrawn | NEW | Audit. |
| `hiringCaseId` | Hiring case / مسار التوظيف | ref | auto | NEW | From requisition/interview. |
| `bulkBenefitRows` | Structured benefits / البدلات | child rows `{code, labelEn, labelAr, amount, linked}` | ⚙️ | NEW child (G1) | Keep the 9 legacy line columns for print parity; structured rows feed payroll. |

⚙️ = P1/P2. Do **not** change the printed letter layout without HR approval — extend it, don't replace it.

---

## 4. Live validation & error prevention

| Rule | When | Client | Server | Message |
|---|---|---|---|---|
| Required header (candidate, position, `intNo`, `division`, `offerDate`, start date) | on step/blur | existing required + readiness panel | existing Joi | existing messages |
| `acceptByDate ≥ offerDate`; cannot Accept after expiry | on date change/accept | date min + expiry badge | Joi + service check | "Accept-by date must be on or after the offer date." / "This offer has expired." |
| `basicSalary` within requisition band `[min,max]` | on salary change | soft warning with band shown; HR override with reason | service warning flag (not hard block until owner decides) | "SAR 9,500 is above the approved band (SAR 8,000–9,000)." |
| `Limited Term → contractDurationMonths required`; end date ≤ policy max | on contract change | conditional | Joi `.when()` | "Enter the contract duration." |
| `probationMonths ≤ approved limit` (KSA policy) | on change | numeric max + hint | Joi `.max()` | "Probation cannot exceed the approved limit." |
| Expiring Iqama at expected start | on date/ID change | amber warning | soft check | "Iqama expires before the start date." |
| Online acceptance link not sent / token expired | on Accept | disable + explain | service check | "Resend the acceptance link before accepting." |
| `reqNo` digits only; Arabic benefit byte limits; Arabic words/Hijri helpers | live | existing primitives | existing Joi | existing messages |
| Duplicate offer for same `intNo` (unless explicitly superseded) | debounced | "Candidate already has offer #… — create version?" | query returns matches | "This candidate already has an active offer." |
| Arabic name/address byte limits | live | `utf8Bytes(max)` counters | `dbText(max)` | field-specific message |
| BU division raw IDs (labels unresolved) | on select | show raw ID + "Confirm label with HR" until owner resolves | Joi `.valid(ids)` | "Confirm BU label with HR before sending." |

**No-surprise submit:** a "Send readiness" card lists missing fields, band warnings, and unresolved
BU label. On server rejection, reuse `recruitmentFieldErrors.js` mapping for all new fields.

---

## 5. UI/UX upgrade

1. **Offer workspace with status header**: offer number + version + status pill + accept-by countdown,
   with actions *Save draft → Send → Mark accepted/declined/withdrawn* (status change after owner approval).
2. **Candidate panel** pre-filled from hand-off: name AR/EN, ID/Iqama, mobile/email, source,
   interview score summary, CV link — read-only, no re-typing.
3. **Bilingual editorial layout** keeps the existing live preview and print; add a **side-by-side
   diff between version N and N-1** before sending a revision.
4. **KSA contract section**: contract type/duration, probation clause with policy hint, GOSI/WPS,
   leave, gratuity, national address — grouped and collapsible, with AR/EN labels.
5. **Salary band gauge**: band from requisition, proposed salary marker, over/under warning,
   SAR unit, Arabic-words preview, Hijri start-date preview.
6. **Acceptance flow**: generate a signed, expiring link; show "sent/viewed/accepted" timeline;
   candidate-facing accept/decline page (minimal, bilingual, PDPL notice) — **needs an owner decision
   on public route exposure and CSRF/token design**.
7. **Hand-off cards on acceptance** (create drafts, never auto-commit): "Create orientation plan",
   "Create probation evaluation", "Update requisition ticket to Accepted", with one click each and
   pre-filled dates (start + probation end).
8. **List/report**: columns for status, accept-by, version, band variance, source; saved views
   ("Expiring this week", "Accepted pending onboarding"); bulk export.
9. **Accessibility/RTL**: bilingual labels, focus first invalid field, `aria-live` readiness, keyboard
   navigation of preview tabs.

---

## 6. Connections to other modules

| Connect to | Direction & data | Trigger | Touchpoint | Notes |
|---|---|---|---|---|
| **Interview (1061)** | IN candidate, position, `intNo`, `reqNo`, score, **source**, CV, salary expectation, consent | "Create employment offer" (exists) | `CreateEmploymentOffer.jsx`, candidates lookup §8.5 | Passed + Approved eligibility unchanged. |
| **Requisition (1060)** | IN band/grade/location/Saudization (`reqNo`); OUT `ticketStatus = Accepted` + accepted date | On hand-off and on acceptance | `ATTRIBUTE11`, requisition ticket-status endpoint (`ATTRIBUTE1/14/15`) | Ticket status is HR-only data; backend RBAC enforced. |
| **Employee master** | OUT candidate identity on acceptance → new employee number | After acceptance + HR confirms | future employee-creation flow | Needs owner scope; no auto-creation without approval. |
| **Orientation (1101)** | OUT employee no., start date, BU, grade, contract/probation clause | Acceptance → "Create orientation plan" | **none today** | New hand-off (draft). |
| **Probation (1064)** | OUT joining date + `probationMonths` → review dates | Acceptance → "Create probation evaluation" | **none today** | New hand-off (draft). |
| **Dashboard / reports** | OUT status funnel, acceptance rate, band variance, time-to-accept, source→offer conversion | batched counts + new group by status | `dashboardModel.js` | New KPIs. |
| **Notifications** | Offer expiring, accepted, declined, link viewed | rules / token events | in-app centre | No email until approved. |
| **Document store** | Signed offer, acceptance evidence, ID copy | on upload/sign | `xxzp_all_attachments` convention or new table (G1) | Virus scan + versioning. |
| **Payroll / GOSI / WPS (future)** | OUT structured salary/benefits/GOSI/WPS flags | after onboarding | future link | Flag only, not implemented. |

---

## 7. Automation — Phase A (without AI)

1. **Auto-number & version** on create/send; immutable sent versions; new version on revise.
2. **Auto bilingual helpers** (already implemented): Arabic words for basic salary, Hijri start date — keep and surface as previews.
3. **Band guard:** pull requisition band at hand-off; warn on variance; require an HR reason for out-of-band (recorded, G1 for history).
4. **Auto accept-by date** from policy; countdown and expiry warning; expiry flips status to `Expired` only after owner approves the status field.
5. **Duplicate offer guard** by `intNo`/candidate; offer a **new version** instead of a second offer.
6. **Acceptance token:** generate signed single-use expiring token when status → Sent; record sent/viewed/accepted timestamps; no PII in the URL.
7. **Hand-off drafts on acceptance** (one click, idempotent by `{offerId, action, version}`): orientation plan, probation evaluation, requisition ticket update.
8. **Reminder rules:** accept-by in 3 days, offer viewed not accepted, Iqama expiring before start — in-app notifications to recruiter/hiring manager.
9. **Letter generation:** keep existing print; add version watermark and "sent on" footer automatically.

---

## 8. Automation — Phase B (with AI, assistive)

| Capability | Input | Output | Human approval | Guardrail |
|---|---|---|---|---|
| Bilingual offer drafting | Interview notes + grade + approved templates | suggested benefit wording, probation/clause text in AR/EN | HR/legal reviews before send | Template versioning; legal wording under HR control. |
| Salary recommendation | Grade, band, location, candidate expectation, market data (if approved) | suggested package with rationale | Advisory only | Never auto-set; show data sources/confidence. |
| Compliance pre-check | Contract fields, probation length, Iqama, GOSI/WPS | "Probation exceeds approved limit", "Iqama expires before start" | HR decides | Rules engine is authority; AI explains only. |
| Anomaly detection | Offer vs band, vs similar grade/location | "12% above band — rare for this grade" | Advisory | Explainable comparators; no auto-block. |
| Candidate Q&A assistant | Sent offer letter + policy docs | answers to candidate questions (AR/EN) | Escalate to HR for legal questions | PDPL; no PII in logs; labelled as AI. |
| Accept/decline intent extraction | Candidate email reply | suggested status change + reason | Human must confirm | Never change status automatically. |
| Hand-off prep | Accepted offer | orientation plan + probation goals draft | HR confirms | Drafts only; no auto-commit. |

---

## 9. Delivery plan & priorities

| Priority | Items | Gates |
|---|---|---|
| **P0 (do first)** | Owner decision on additional **status transitions**; offer number/version; accept-by + expiry; candidate identity from interview; band snapshot + warning; duplicate-offer guard; acceptance evidence. | G1 for columns/tables; G4 review for new status values and legacy consumers; no generic workflow engine. |
| **P1 (pending policy and gates)** | Candidate acceptance link; possible orientation/probation draft creation; saved views; expiry reminders. | G1/G2 and owner decisions; no email unless separately approved. Requisition acceptance update already exists. |
| **Excluded by owner** | Structured KSA contract fields and all AI drafting, recommendations, checks, Q&A, and reply extraction. | Do not implement under this plan. |

---

## 10. Acceptance criteria

1. An offer has a number, version and status; sending creates an immutable version and an accept-by
   date; a revised offer is version N+1 with a visible diff.
2. A salary outside the requisition band shows a warning with the band and requires an HR reason;
   direct API save still succeeds/fails according to the agreed policy and returns field-path errors.
3. `acceptByDate < offerDate`, `probationMonths > approved limit`, and limited-term without duration
   are each caught inline and by Joi.
4. A second offer for the same `intNo` offers "create version" rather than creating a duplicate.
5. Accepting generates timestamps and, after approval, creates **draft** orientation and probation
   records pre-filled from the offer and sets the requisition ticket status (HR permission enforced).
6. The signed acceptance link is single-use, expires, contains no PII, and is labelled/consented.
7. Printed letter still renders both languages correctly with the new fields included; HR signs off on wording.

---

## 11. Open questions for the owner

1. Which additional `STATUS` values and transitions should follow the existing `Complete` and
   `Accepted` states? Who may record sent, viewed, declined, withdrawn, or expired, and what legacy
   compatibility checks are required?
2. What is the standard **accept-by SLA** (7/14 days) and who may extend it?
3. Resolve the **BU label swap** in the legacy views — which id is FPP and which is IPP?
4. Is a **candidate-facing acceptance link** allowed (public route, token, PDPL notice), or should
   acceptance remain back-office only?
5. Exact **KSA contract defaults**: type, duration, probation clause, GOSI/WPS flags, leave, gratuity.
6. **Resolved:** the existing HR acceptance action sets the linked requisition status to `Accepted`
   and records its acceptance date atomically. Do not add a duplicate ticket-status action.
7. Are revised offers **new versions** or edits in place, and how long must history be retained?
8. Should out-of-band salary be a hard block, an HR-override-with-reason, or advisory only?
