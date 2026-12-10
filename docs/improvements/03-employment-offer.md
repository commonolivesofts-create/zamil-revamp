# 03 — Employment Offer (Form 1062) — Improvement Proposal

> Proposal only. Read [`00-cross-cutting.md`](00-cross-cutting.md) first.
> Feature folder: `client/src/features/hr/recruitment/employment-offer/` ·
> Backend: `server/src/modules/hr/recruitment/employment-offer/` ·
> Tables: `XXZP_EMPLOYMENT_OFFER_HEADER_T` + `XXZP_EMPLOYMENT_OFFER_LINES_T` ·
> Spec: `docs/specs/README_employment_offer_form.md`.

> **Owner-approved exclusions:** Do not implement structured contract type/duration/probation/GOSI/WPS/gratuity/leave/address fields; any AI features; or the candidate panel, status header/countdown, revision-diff screen, collapsible contract section, salary gauge, hand-off cards, or general accessibility redesign.
> **TEST schema evidence (2026-12-08):** The supplied metadata export for owner `XXZP` shows
> 27 header columns and 41 line columns. `HEADER_ID` and `OFFER_LINE_ID` are `NUMBER NOT NULL`
> with sequence defaults; `UUID` and `STATUS` are nullable. The supplied index query returned no
> rows; earlier screenshots showed two `C` constraints and no triggers or inbound foreign keys.
> This is metadata evidence only: both TEST aliases still time out, no data query or write was run,
> and no DDL was approved.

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
| `offerNumber` | Offer no. / رقم العرض | string, e.g. `OFF-<yy>-<seq>` | auto | new lifecycle root (not `ATTRIBUTE12`, which is NUMBER) | Business-facing number; stable across versions. |
| `offerStatus` | Status / الحالة | `Sent`, `Viewed`, candidate `Accepted`/`Declined`, HR `Withdrawn`; expiry derived | owner-defined transitions | separate lifecycle/version record; preserve shared `STATUS` meanings for CI3 | Keep legacy `'Incomplete'` rows readable; `Complete` means saved, not sent. No generic workflow engine. |
| `version` | Version / الإصدار | integer 1..n | auto | new immutable version record (not `ATTRIBUTE13`, which is NUMBER) | Each "send" increments; old version read-only. |
| `acceptByDate` | Accept by / الموعد النهائي للقبول | ISO date | ⚙️ | version record | HR supplies on send; require ≥ `offerDate`; no default SLA assumed. |
| `sentAt`, `viewedAt` | Sent / viewed timestamps | ISO datetime | auto | version record | Needed for funnel KPI. |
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
| `acceptanceToken` / `acceptanceLink` | Acceptance link / رابط القبول | token + URL | only after G2 approval | version record | Copyable only after G2 approval; token digest, single-use and tied to immutable version; no email. |
| `acceptanceEvidence[]` | Acceptance evidence / إثبات القبول | files | ⚙️ | deferred | No upload until storage, scanning, access and retention are approved. |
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
| **Phase 1** | Offer number/version history, accept-by date, immutable sent snapshots and lifecycle events; no new shared `STATUS` values. | G1 + G4 approval before DDL or gated code. |
| **Phase 2** | Copyable candidate response link; no email, uploads or onboarding drafts. | G1 + G2 + G4 approval; approved privacy notice required. |
| **Excluded by owner** | Structured KSA contract fields and all AI drafting, recommendations, checks, Q&A, and reply extraction. | Do not implement under this plan. |

---

## 9.1 Phase 1/2 design and gate review (proposed; not approved to implement)

- Keep legacy `Incomplete`, revamp draft `Complete`, and existing HR-controlled `Accepted` in the
  shared header `STATUS`. Store `Sent`, `Viewed`, `Declined`, `Withdrawn`, candidate response and
  computed expiry in separate lifecycle/version records, so CI3 does not receive new status values.
- HR explicitly marks a draft sent after transmitting it outside the app. HR supplies the
  accept-by date on send (`>= offerDate`); no 7/14-day SLA is inferred. HR may extend it before
  expiry with an audit event. Expiry is computed when read/response is attempted; no background
  status writer is included.
- Sending snapshots the exact existing header and line as an immutable version. A revision appends
  a version under the same offer number and revokes the old response token. The snapshot, not the
  mutable CI3 source rows, is authoritative for the candidate link.
- Keep the repeat-offer warning advisory; do not create a second active lifecycle chain for the
  same interview. Revisions stay in the chain. Keep the current one-accepted-offer-per-requisition
  behavior. Reoffers after decline/withdrawal and multi-position acceptance remain owner decisions.
- Phase 2 is response only: copyable link, no email, no contact/ID/Iqama fields, no upload. Store a
  high-entropy token digest, bind it to one immutable version, omit PII from the URL, expire it at
  the accept-by deadline, and consume it once. Candidate acceptance is a response event; HR still
  uses the existing authorized operation to mark the offer `Accepted`. Record `Viewed` only after
  explicit candidate interaction, never on GET. Evidence files remain deferred.

**Gate review**

- **G1 — design remains open:** TEST columns are verified from supplied metadata, but there are no
  indexes in the supplied result. Before proposing DDL, preflight null/duplicate IDs, UUID
  duplicates and header/line cardinality; then approve lifecycle/version storage and required key
  constraints/indexes. No DDL, backfill or TEST write was approved or run.
- **G2 — public-route review required:** follow the existing random 256-bit token, SHA-256 digest,
  expiry and atomic single-use pattern without reusing its purpose-bound account-recovery table.
  Review host, Origin/CSRF protection, rate limits, token revocation, privacy notice, audit and
  retention. No auth/session changes, email or upload are in scope.
- **G4 — partial:** legacy creates `Incomplete`, leaves status unchanged on update, and does not
  filter its report by status. Keeping new lifecycle values outside shared `STATUS` and using
  immutable sent snapshots avoids changing those meanings. CI3 edits/deletes after send and their
  effect on snapshot retention and link revocation still need a write-path decision. No CI3 change
  is included.


**Owner-confirmed defaults (2026-12-08)**

- Number format: `OFF-{HEADER_ID}`. HR explicitly marks Sent and enters an accept-by date at or
  after the offer date; there is no default SLA. Expiry is derived. HR may extend before expiry.
- A candidate link is copyable only; no email or uploads. Candidate accept/decline is a response,
  and HR continues to confirm system acceptance through the existing action. Decline reason is
  optional (maximum 1,000 UTF-8 bytes). A declined or withdrawn offer can be reissued as the next
  version in the same chain.
- Preserve immutable snapshots if CI3 edits the source. If terms drift, HR acceptance returns a
  conflict until a new version is sent or the source is reconciled. Deleting the source removes
  lifecycle history and invalidates links, matching source-offer retention. Do not create
  orientation/probation drafts.

**Proposed G1 schema package (approval required before writing SQL)**

- Preflight only: confirm header IDs are unique; line rows have at most one non-null `HEADER_ID`
  per offer and no non-null orphan header IDs. Report aggregate counts only. The prior status
  screenshot shows 244 header rows; line-table volume is unknown. No backfill is planned.
- Add a unique key on existing header `HEADER_ID` so lifecycle rows can reference it. Add a unique
  key and cascading FK on line `HEADER_ID` after preflight; G4 review confirms CI3 inserts one line
  and updates that line in place. Change header insertion to Oracle `RETURNING HEADER_ID` so new
  inserts do not rely on unindexed UUID lookup.
- Proposed `XXZP_EMPLOYMENT_OFFER_TRACKING_T`: `HEADER_ID NUMBER` primary/foreign key to the
  existing header with `ON DELETE CASCADE`; `OFFER_NUMBER VARCHAR2(40 BYTE)` unique; creator and
  creation timestamp.
- Proposed `XXZP_EMPLOYMENT_OFFER_VERSION_T`: `(HEADER_ID, VERSION_NO NUMBER)` primary key and
  cascading FK to tracking; `VERSION_STATUS VARCHAR2(24 BYTE)`; immutable `SNAPSHOT_JSON CLOB`;
  `SOURCE_HASH RAW(32)`; `ACCEPT_BY_DATE DATE`; sent/viewed/response timestamps and actor IDs;
  optional `DECLINE_REASON VARCHAR2(1000 BYTE)`; `TOKEN_DIGEST RAW(32)` unique, expiry and
  consumed timestamps. `Expired` is derived, not stored. Snapshot contains only current offer
  header/line fields plus salary bounds when those requisition columns are live.
- Proposed `XXZP_EMPLOYMENT_OFFER_EVENT_T`: UUID `EVENT_ID VARCHAR2(36 BYTE)` primary key,
  `(HEADER_ID, VERSION_NO)` cascading FK to version, event type, actor type/ID, timestamp and
  bounded event details. Index `(HEADER_ID, VERSION_NO, EVENT_AT)` for history reads.
- Existing `STATUS` meanings remain unchanged. No old offer is backfilled or assigned invented
  history. Roll back new objects only before they contain live history; after use, use a forward
  fix. The actual G1 request must also identify the app principal grants and its recovery steps.

**G2/G4 implementation review**

- Candidate UI route: `/offer-response#<token>` outside the protected HR route tree. API: POST
  `/api/v1/public/employment-offer-responses/lookup`, `/viewed`, and `/respond`, with the token in
  JSON bodies so it is not in request paths or query logs. Generate 32 random bytes, store only the
  SHA-256 digest, consume the response atomically, reject expired/replayed/revoked tokens, return
  no offer data before token validation, set `no-store`/`no-referrer`, require an allowed browser
  Origin on public writes, and apply the configured anonymous rate limiter. No session or shared
  CSRF/auth behavior changes.
- HR API: POST `/:headerId/send` (`{acceptByDate}`), GET `/:headerId/versions` and
  `/:headerId/versions/:versionNo`, POST `/:headerId/versions/:versionNo/link` (rotate token),
  POST `/:headerId/withdraw` (`{versionNo, reason?}`). Existing `/:headerId/accept` remains the
  system acceptance action. All HR writes use the current UPDATE permission, session CSRF and
  transaction pattern.
- G2 remains gated on security review and owner/legal-supplied privacy notice text. G4 review of the
  CI3 offer controller/model/views confirms create writes `Incomplete`, inserts one line, update
  changes header/line without changing status, report reads all statuses, and no offer delete path
  exists. The planned constraints/cascades preserve those writes and the selected retention rule.
  Object names/types are proposed, not approved; TEST connection still fails, so no preflight, DDL,
  DML or application code has been run.

## 10. Acceptance criteria

1. An offer has a stable number and immutable sent versions; sending requires an accept-by
   date. A revision is version N+1; the excluded revision-diff screen is not part of this scope.
2. After the requisition bounds are live and verified, an out-of-band salary shows an advisory warning and still saves; missing bounds show no warning.
3. `acceptByDate < offerDate` is rejected by both client validation and the server.
4. Revisions and reoffers after decline/withdrawal use the same offer number and append a new version; the existing prior-offer warning remains advisory.
5. Candidate response is bound to one immutable version; HR confirms system acceptance through the existing action, which updates the requisition atomically. No onboarding records are created.
6. The copyable response link uses a single-use random token stored only as a digest, expires at the accept-by date, and contains no PII.
7. HR can inspect and print a chosen immutable version with the existing bilingual print layout; no revision-diff UI is added.

---

## 11. Remaining approvals and dependencies

- Obtain G1 approval for the exact database objects, constraints, app grants, recovery plan and TEST execution after read-only key/cardinality preflight results are available.
- Obtain G2 security approval and owner/legal-supplied privacy notice text before enabling the public response route.
- G4 review is complete for the inspected CI3 paths; test line cardinality and cascades after approved DDL.
- Apply and verify the separate requisition salary-range migration before enabling the Phase 3 warning.
- Business-unit labels remain unresolved but are not changed or relabeled by this work.