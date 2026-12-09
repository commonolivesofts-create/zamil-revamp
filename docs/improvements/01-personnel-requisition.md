# 01 — Personnel / Personal Requisition (Form 1060) — Improvement Proposal

> Proposal only. Read [`00-cross-cutting.md`](00-cross-cutting.md) first.
> Feature folder: `client/src/features/hr-recruitment/requisition/` ·
> Backend: `server/src/modules/hr/requisitions/` ·
> Table: `XXZPI_PER_REQUISITIONS_ALL` + `xxzp_all_attachments` ·
> Spec: `docs/specs/README_personal_requisition_form.md`.

---

## 1. As-is (today)

| Capability | Present? | Notes |
|---|---|---|
| Create / read / update / delete + list with filters | ✅ | Server-side pagination, HR vs supervisor scoping, allowlisted sort. |
| Attachments (upload/list/delete) | ✅ | 10 MB/file, 10 files/request, allowlisted extensions. |
| Requester/date/job/dept lookups, replacement-for, budget→`totalPackage` | ✅ | `getBudget` parity. |
| Conditional reason | ✅ | `Replacement` → `replacementFor`; `Addition` → `reason`. |
| Education/experience checkboxes, skills, other requirements, remark | ✅ | Stored as Y/N, experience bands, byte-limited text. |
| HR-only ticket status | ✅ | `ATTRIBUTE1` Open/Accepted/Close + derived accepted/closed dates (`ATTRIBUTE14/15`). |
| Workflow (submit/approve/reject, REQF) | ❌ | Explicitly out of scope; "Submit for Approval" shows a pending notice. |
| "Create interview assessment" hand-off | ✅ | `CreateInterviewAssessment.jsx`. |
| Live validation | ✅ | Byte limits (150 job, 1000 remark/reason, 2000 skills/other), salary regex, Arabic-digit normalization, repeated-space cleanup. |

**Current fields:** `requestDate`, `jobId/jobName`, `deptId/deptName`, `neededDate`, `remark`,
`reasonOfReq` (Replacement/Addition), `replacementFor`, `additionReason`, `budgeted`,
`budgetedSalary`, `totalPackage`, education checkboxes (`highSchool`, `diploma`, `higherDiploma`,
`degree`, `masterDegree`), `gccExp`, `workExp`, `skills`, `otherRequirements`, `attachments`, plus
HR `ticketStatus`. Read-only: requester name, requisition number/status.

---

## 2. Gaps / problems

1. **It is a single-row request, not a headcount plan.** No number of positions, employment type,
   job grade, level, work location, or target start with justification.
2. **No Saudization / work-authorization planning.** We cannot say "this role must be a Saudi
   national" or record the Nitaqat category — a core KSA hiring requirement.
3. **No budget band or cost centre.** One `budgetedSalary` value and a derived package is not enough
   for finance control or for checking an offer later.
4. **No sourcing plan.** Recruiter owner, channels, urgency and target date exist only in someone's head.
5. **`replacementFor` is free text**, not a link to the employee master — we lose the leaver's
   grade/location/iqama context and cannot auto-prefill.
6. **Aging and "days open" were workflow-derived and excluded**; with no workflow, the requisition
   list has no urgency signal.
7. **Hand-off loses context.** Interview creation carries `requisitionNumber`/`jobName` only — grade,
   budget band, location, Saudization flag and `hiringCaseId` do not travel with it.
8. **No job description, responsibilities, language or driving-license requirement** — so interview
   scorecards cannot be role-specific.
9. **The spec itself flags two legacy issues** to resolve, not copy: the `ATTRIBUTE14/15` date-wipe
   bug on save, and `MAX(REQUISITION_ID+20)` key generation with a concurrency caveat (an Oracle
   SEQUENCE needs G1 approval).

---

## 3. Proposed new fields

> **Storage key:** `existing ATTRIBUTE` = use an unused `ATTRIBUTE2..13` column with a documented
> convention (no DDL, but still needs owner sign-off so it cannot collide with other forms);
> `NEW` = requires G1 DDL. Derived = computed, not stored. Prefer a small child/details table (G1)
> for repeating groups.

| Field (camelCase) | Label EN / AR | Type & values | Req. | Storage | Validation / notes |
|---|---|---|---|---|---|
| `hiringCaseId` | Hiring case / رقم مسار التوظيف | string | auto | `ATTRIBUTE12` or NEW | Stable correlation for the timeline (see cross-cutting §4). |
| `requisitionType` | Type / النوع | `New Headcount`, `Replacement`, `Backfill`, `Temporary`, `Contract-to-Hire` | ✅ | `ATTRIBUTE2` | Must align with `reasonOfReq` (Replacement/Addition) — show one canonical control, not two contradictory ones. |
| `headcount` | No. of positions / عدد الوظائف | integer 1–99 | ✅ (default 1) | `ATTRIBUTE3` | Drives cost estimates and dashboard counts. |
| `employmentType` | Employment type / نوع التوظيف | `Full-time`, `Part-time`, `Contract`, `Seasonal`, `Trainee` | ✅ | `ATTRIBUTE4` | KSA contract types; feeds offer contract type. |
| `jobGrade` / `jobLevel` | Grade / الدرجة | from job master (`APPROVAL_AUTHORITY`) | ✅ | `ATTRIBUTE5` | Prefill from `XX_DIGI_JOB_MASTER` when job selected; user may adjust with reason. |
| `workLocation` | Work location / موقع العمل | `Riyadh`, `Jeddah`, `Dammam`, `Jubail`, `Yanbu`, `Makkah`, `Madinah`, `Remote`, `Other` | ✅ | `ATTRIBUTE6` | Drives BU, allowance policy, and interview mode. |
| `saudizationRequired` | Saudi national required / مطلوب سعودي | `Yes`/`No`/`Prefer Saudi` | ✅ | `ATTRIBUTE7` | KSA Nitaqat planning; `Yes` needs `saudizationJustification` unless policy says otherwise. |
| `nitaqatCategory` | Nitaqat category / فئة النطاق | lookup (owner-provided) | when expat | `ATTRIBUTE8` | Only when `saudizationRequired = No`. |
| `saudizationJustification` | Justification / المبرر | text ≤1000 bytes | conditional | `ATTRIBUTE9` | Required when `saudizationRequired = No` or `Prefer Saudi`. |
| `salaryMin` / `salaryMax` | Salary band / نطاق الراتب | number, SAR, 2dp | ✅ | `ATTRIBUTE10`, `ATTRIBUTE11` | `min ≤ max`; band checked against offer later. Keep legacy `budgetedSalary`/`totalPackage` for parity. |
| `costCenter` | Cost centre / مركز التكلفة | lookup/string | ⚙️ | `ATTRIBUTE13` | Owner to confirm source system; finance approval. |
| `urgency` | Urgency / الأولوية | `Normal`, `Urgent`, `Critical` | ✅ (default Normal) | NEW or `ATTRIBUTE14*` | `Critical` needs `urgencyReason`. |
| `targetStartDate` | Target start / تاريخ المباشرة المستهدف | ISO date | ⚙️ | NEW | ≥ `neededDate`; drives offer start-date guidance. |
| `recruiterOwner` | Recruiter / مسؤول التوظيف | employee picker | ⚙️ | NEW | Employee master lookup; notifications target. |
| `sourcingChannels` | Sourcing channels / قنوات البحث | multi-select: Referral, LinkedIn, Naukri Gulf, GulfTalent, Bayt, Indeed, Agency, Walk-in, Campus, Internal mobility, Ministry portal, Other | ⚙️ | child table (G1) or comma text | Feeds interview `candidateSource` and source-effectiveness KPI. |
| `jobDescription` | Job description / الوصف الوظيفي | rich text ≤4000 bytes | ⚙️ | NEW / attachment | Or upload JD as attachment (already supported). |
| `responsibilities`, `qualifications` | Responsibilities / المهام · Qualifications / المؤهلات | text ≤2000 bytes each | ⚙️ | NEW | Seed for role-specific interview scorecard + AI drafting. |
| `languageRequirement` | Language / اللغة | `Arabic`, `English`, `Arabic+English`, `Any` | ⚙️ | NEW | Matches existing interview `LANGUAGE_FLUENCY` rating. |
| `driverLicenseRequired` | Driving licence / رخصة قيادة | `Yes`/`No` + `licenseType` | ⚙️ | NEW | Common KSA requirement for site/field roles. |
| `travelRequiredPct` | Travel % / نسبة السفر | 0–100 | ⚙️ | NEW | Context for candidate. |
| `replacementForEmployeeId` | Replaced employee / الموظف المستبدل | employee picker (id + name) | when Replacement | NEW / `ATTRIBUTE*` | Replaces free text; prefill grade/location/leaver date. |
| `attachmentChecklist` | Required docs / المستندات المطلوبة | checklist: JD, approval, org chart, budget approval | ⚙️ | NEW child (G1) | Each item `{type, required, receivedAt, fileId}`. |
| `daysOpen` | Days open / أيام مفتوحة | derived | — | derived | `SYSDATE - requestDate`; replaces excluded workflow column. |
| `estimatedAnnualCost` | Estimated annual cost / التكلفة السنوية | derived = `headcount × (salaryMax + allowances)` | — | derived | Shown read-only with breakdown tooltip. |

⚙️ = recommended but prioritise after P0; confirm before adding DDL. `ATTRIBUTE14*` placeholder means
"next free attribute if owner approves the convention" — **do not silently reuse** `ATTRIBUTE14/15`
(ticket dates).

---

## 4. Live validation & error prevention

| Rule | When | Client (inline) | Server (Joi, authoritative) | Message |
|---|---|---|---|---|
| `dateNeeded ≥ requestDate` + minimum lead time (e.g. 7 days, owner-set) | on either date change | date picker min; inline error | cross-field compare | "Needed date must be at least 7 days after the request date." |
| `reasonOfReq = Replacement → replacementForEmployeeId required`; `Addition → reason required` | on radio change | conditional reveal, focus new field, clear hidden value | Joi `.when()` | "Select the employee being replaced." / "Explain the addition." |
| `salaryMin ≤ salaryMax`, both ≥0, ≤2 decimals | on blur | numeric primitive + compare | Joi + compare | "Maximum salary must be greater than or equal to minimum." |
| `budgeted = Y → budgetedSalary > 0` | on blur | conditional | Joi `.when()` | "Enter the approved budgeted salary." |
| `saudizationRequired = No → nitaqatCategory + justification` | on change | conditional + byte counter | Joi `.when()` | "Expatriate hires need a Nitaqat category and justification." |
| `headcount × salaryMax` vs approved budget | before submit | soft warning banner (not hard block) | soft-check endpoint/flag | "Estimated annual cost exceeds the approved band — HR review required." |
| `Critical urgency → urgencyReason` | on change | conditional | Joi `.when()` | "Explain why this request is critical." |
| Text byte limits | live | existing counters (150/1000/2000) | `dbText(max)` | existing messages |
| Duplicate open requisition (same job + dept + location within N days) | debounced while typing | soft warning with link to the existing request | query returns matches | "A similar requisition is already open: #100040." |
| `ATTRIBUTE14/15` date-wipe bug | on save | n/a | fix: preserve the non-active date instead of blanking it | (no user message; correctness fix) |

**No-surprise submit:** show a "Readiness" panel (steps complete / fields needing attention) instead
of relying on users to find a disabled button. On server rejection, existing
`recruitmentFieldErrors.js` maps `details[]` back to the exact step/field — keep that contract for
every new field.

---

## 5. UI/UX upgrade

1. **Three clear sections** instead of one long form: *Request* (requester, dates, job/dept,
   location, urgency) → *Hiring plan* (headcount, type, grade, Saudization, salary band, cost
   centre) → *Requirements & evidence* (education, experience, skills, JD, attachments).
2. **Job/dept autocomplete with ID binding** already exists — extend to show grade, location and
   BU as prefill chips the user can override with a reason.
3. **Conditional panels animate but keep focus**; hidden fields are cleared so stale values are
   never saved (the spec's `reason`/`replacementFor` parity already does this).
4. **Budget panel**: salary band with a live SAR total and a mini breakdown; Arabic-Indic digits
   normalize on blur; currency unit always visible.
5. **Compliance badge**: green/amber "Saudization plan complete" / "Justification required".
6. **List page**: add columns `headcount`, `location`, `Saudization`, `daysOpen`, `urgency`,
   `estimatedAnnualCost`; saved views ("My urgent requests", "Expat roles pending justification");
   density toggle; bulk export.
7. **Requisition detail**: new **Hiring Case timeline** tab showing hand-offs, offer status,
   onboarding and probation — this is where "connected to any module" becomes visible.
8. **Accessibility/RTL**: bilingual labels, `aria-live` readiness summary, keyboard-only wizard,
   focus first invalid field; preserve the existing unsaved-input-on-error behaviour and add draft autosave.

---

## 6. Connections to other modules

| Connect to | Direction & data | Trigger | Touchpoint | Notes |
|---|---|---|---|---|
| **Employee master** (`XX_DIGI_EMP_MASTER`) | IN requester/email/employee no.; IN replaced employee (grade, location, joining/leaver); IN job grade from `XX_DIGI_JOB_MASTER` | On user/job pick | existing lookups §8.2, §8.4, §8.1 | Replace free-text `replacementFor` with id-bound picker; keep name for display. |
| **Department / BU master** | IN division, cost centre, location→BU | On dept/location pick | `departments` lookup + new `cost-centre` lookup | Cost centre source needs owner confirmation. |
| **Interview Assessment (1061)** | OUT `requisitionNumber`, `jobName`, **new** grade, band, location, Saudization flag, `hiringCaseId` | HR clicks "Create interview assessment" (exists) | `CreateInterviewAssessment.jsx`; interview `ATTRIBUTE4` = req no | Prefill only; do not bypass Joi. |
| **Employment Offer (1062)** | OUT budget band + grade used for offer salary check; OUT `reqNo` | Offer creation reads `ATTRIBUTE11` (req no) | Existing `reqNo` link + new band check | "Offer outside approved band" warning. |
| **Dashboard / reports** | OUT counts, aging, headcount, Saudization mix, source plan | Batched `countsBody` | `dashboardModel.js` | New KPIs: open headcount, aging buckets, Saudi vs expat plan. |
| **Document store / attachments** | JD, approval, org chart | On upload | existing `xxzp_all_attachments` | Add checklist metadata (new child table, G1). |
| **Notifications** | "Urgent request", "justification missing", "days open > SLA" | Rules | in-app toast centre | No email until approved. |
| **Workflow Manager** | Approvals/successors | Future only | none today | Out of scope — flag, do not implement. |

---

## 7. Automation — Phase A (without AI)

1. **Auto-fill on job pick:** grade, BU, location default and expected approval authority from job master (user may override with reason).
2. **Auto-correlate:** generate `hiringCaseId` on create (format e.g. `REQ-<requisitionId>` until a dedicated key exists); pass it to the interview draft.
3. **Auto-key & number:** keep `NVL(MAX(ID+20),100000)` for parity, but propose an Oracle SEQUENCE (G1) to remove the race; `REQUISITION_NUMBER = ID`.
4. **Auto-aging:** compute `daysOpen` and bucket it (0–7 / 8–30 / 31–60 / 60+) for the list and dashboard; no workflow columns needed.
5. **Compliance gate:** block save when expat hire lacks Nitaqat category/justification; soft-warn on budget overrun; record any HR override with user + timestamp + reason (audit table needs G1).
6. **Duplicate watch:** exact duplicate (job+dept+location+open status) shows a warning with a link, never a silent block.
7. **Hand-off enrichment:** "Create interview assessment" prefills requisition context and opens the new draft with step 1 focused (existing hand-off + new fields).
8. **Sourcing plan → interview:** copy `sourcingChannels` into the interview source picklist so the recruiter chooses from the plan.
9. **Deadline rule:** "needed date approaching" and "days open > SLA" raise in-app notifications to recruiter owner and hiring manager.
10. **Idempotency:** key every automated action by `{requisitionId, action, version}` so a retry cannot create two interview drafts.

---

## 8. Automation — Phase B (with AI, assistive)

| Capability | Input | Output | Human approval | Guardrail |
|---|---|---|---|---|
| JD → requisition draft | Uploaded JD (already an attachment type) | title, grade, skills, qualifications, experience bands, language, licence requirement | User reviews each field before save | Never auto-save; version the extracted model; PDPL/retention for uploaded doc. |
| Salary band suggestion | Historical requisitions + offers + grade/location | min/max with confidence + comparators | Advisory only | Show sample size and sources; never set a value silently. |
| Time-to-fill & risk prediction | Grade, location, sourcing plan, urgency | "Likely 45 days; high risk due to Jubail + expat-only" | Read-only badge | Explainable factors; no decision automation. |
| Sourcing-channel recommendation | Role, grade, location, past channel outcomes | ranked channels with expected reach | Recruiter accepts | Requires `candidateSource` (interview module) to measure outcomes. |
| Duplicate/similar request detection | Text of title + requirements | "Similar to #100040 (85% match)" | User decides | Fuzzy match is a warning, not a block. |
| Bilingual JD drafting | EN bullets → AR, or AR → EN | polished bilingual description | HR/legal review | Template versioning; legal wording under HR control. |
| Interview kit generator | JD + grade + competencies | role-specific scorecard weights and suggested questions | Interview panel accepts | No AI-generated rating, only questions/weights. |

---

## 9. Delivery plan & priorities

| Priority | Items | Dependencies / gates |
|---|---|---|
| **P0 (do first)** | `hiringCaseId`; canonical `requisitionType` vs `reasonOfReq`; `headcount`, `employmentType`, `grade`, `workLocation`; salary min/max; Saudization fields + validation; fix `ATTRIBUTE14/15` date-wipe; duplicate warning; readiness panel. | G1 for new columns/correlation key; shared-infra gate for `HrField` additions. |
| **P1** | Urgency/target date/recruiter owner; sourcing plan; JD/responsibilities/qualifications; language/licence; cost centre; timeline tab; enriched interview hand-off; saved views; listing columns; notifications. | G1 if child tables; no workflow. |
| **P2** | AI JD parsing, band/time prediction, channel recommendation, bilingual drafting, interview-kit generation. | PDPL/legal + provider approval; bias/quality review. |
| **P3** | Workflow integration, Oracle SEQUENCE, schema migration to `XX_ZRV_*`. | Separate approvals. |

---

## 10. Acceptance criteria

1. A requisition can be created with headcount, grade, location, salary band and Saudization plan;
   every field round-trips through API and list filters.
2. Attempting an expat hire without Nitaqat category/justification fails inline **and** with
   `400 VALIDATION_ERROR` on direct API call.
3. `dateNeeded < requestDate`, inverted salary band, and over-1000-byte Arabic justification are each
   caught inline with the correct field focused; direct API rejects with the same message.
4. "Create interview assessment" prefills grade, band, location, Saudization flag and `hiringCaseId`
   into the new draft; source channel list matches the requisition's sourcing plan.
5. Editing a ticket status to `Accepted`/`Close` no longer wipes the other derived date.
6. Similar-open-requisition warning appears while typing and links to the existing record.
7. All new fields have EN/AR labels; Arabic-Indic digits normalize; keyboard-only flow works.

---

## 11. Open questions for the owner

1. Keep both `reasonOfReq` and new `requisitionType`, or collapse into one canonical field?
2. Is an Oracle SEQUENCE approved for ID generation (fixes the `MAX+20` race)?
3. Confirm the **minimum lead time** rule for `dateNeeded` and which roles may override it.
4. What are the approved **Saudization/Nitaqat categories** and who may justify an expat hire?
5. Which `ATTRIBUTE*` columns (if any) are free for this form, or is new DDL preferred?
6. Source of truth for **cost centre** and approval budget band?
7. May we store and display `daysOpen`/aging now that workflow columns are excluded?
8. Should `Critical` urgency and budget overruns block save or only notify?
