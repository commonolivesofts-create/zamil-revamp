# What we have built — client explanation guide

**Audience:** project owner / client. **Scope:** the first two modules of the recruitment
modernization — **Personnel Requisition (form 1060)** and **Interview Assessment (form 1061)**.
**Status:** code complete and tested; database migrations are written but **not yet applied**.

This document explains, in plain language, what was built, how it helps the business, and why it
matters. Use §8 as a short spoken pitch and §4 when the client asks about the salary band.

---

## 1. The one-sentence summary

> We turned two isolated data-entry forms into a modern, error-proof, Saudi-aware hiring process:
> a requisition now carries the full hiring plan (headcount, grade, location, salary band and
> Saudization decision), and every interview records where the candidate came from, their contact
> and work-authorization details, consent, panel feedback and evidence — with live validation at
> every step so users cannot save bad data.

---

## 2. Module 1 — Personnel Requisition (form 1060)

### 2.1 What was added

| Feature | What it is | How it helps the user | Why it matters to the business |
|---|---|---|---|
| **Hiring case ID** | An automatic correlation key (`REQ-<id>`) on every requisition. | The request can later be followed through interviews, offer, onboarding and probation without re-typing anything. | It creates one continuous hiring record instead of five unrelated forms. This is the foundation for reporting time-to-hire and 90-day retention. |
| **Requisition type** | New Headcount / Replacement / Backfill / Temporary / Contract-to-Hire. | The reason for the request is explicit and consistent; it works alongside the legacy Replacement/Addition answer. | Management can see *why* headcount is being requested, not just that it exists. |
| **Number of positions (headcount)** | A numeric field, 1–99, default 1. | One requisition can correctly request several seats; cost calculations use the real number. | Accurate budget forecasting and dashboard counts. |
| **Employment type** | Full-time / Part-time / Contract / Seasonal / Trainee. | The recruiter records the contract shape at the start. | Feeds the KSA contract type into the offer later, avoiding re-entry and mismatch. |
| **Job grade** | Prefilled from the approved Job Master (`APPROVAL_AUTHORITY`), editable with the value kept. | The user does not have to look up the grade; the form does it when a job title is picked. | Grade drives approval authority, salary band and later offer terms — one source of truth. |
| **Work location** | Riyadh, Jeddah, Dammam, Jubail, Yanbu, Makkah, Madinah, Remote, Other. | Location is captured as a controlled choice, not free text. | Location affects allowances, sourcing channels and Saudization planning. It is now a report filter and column. |
| **Salary band (min / max, SAR)** | Two validated numbers with `min ≤ max` and a live warning when a value is outside the band. | The recruiter sees the approved range while entering the request and cannot invert it. | Gives finance a control point. In Module 3 the offer will be checked against this band (soft warning with HR override). See §4 for where the numbers come from. |
| **Saudization planning** | `Saudi national required?` = Yes / No / Prefer Saudi, plus a **mandatory justification** when the answer is No. | The form explains why an expatriate hire is needed instead of leaving it implicit. | Direct KSA compliance (Nitaqat/Saudization). HR can prove the decision and report on Saudi vs expatriate hiring. (`nitaqatCategory` was deliberately left out until the owner supplies the approved categories.) |
| **Duplicate-requisition warning** | A live lookup for another open request with the same job + department + location. | A soft warning appears while typing, with the other request number. It **never blocks** saving. | Prevents two managers opening the same headcount and wasting recruiter time. |
| **Readiness panel** | A clickable "Needs attention" list that jumps to the step and focuses the invalid field. | Users no longer hunt for a disabled Save button; the form tells them exactly what is missing. | Fewer failed saves, fewer support calls, faster onboarding of new HR staff. |
| **Legacy-record safety** | Records saved before the new columns existed are grandfathered. | Old requisitions remain editable instead of being locked by new required fields. | No data migration emergency; the rollout is safe. |
| **Detail drawer & report** | New fields appear in the record view; work location is a report filter/column. | One place to review the full request. | Better management visibility without opening each form. |

**Bug fix included:** the documented legacy issue where saving a ticket status wiped the other
accepted/closed date was already fixed in the current backend; we verified it and left it untouched.

### 2.2 What it does *not* do

It does not submit for approval or send email. The "Submit for Approval" button still shows the
existing pending notice. **Workflow belongs to your other colleague**, and we have not touched a
single workflow file.

---

## 3. Module 2 — Interview Assessment (form 1061)

### 3.1 What was added

| Feature | What it is | How it helps the user | Why it matters to the business |
|---|---|---|---|
| **Candidate source** *(the feature you asked for)* | A required dropdown: Referral, LinkedIn, Naukri Gulf, GulfTalent, Bayt, Indeed, Social, Recruitment Agency, Walk-in, Campus Hiring, Internal Mobility, Ministry Portal, Job Fair, Other. Conditional fields ask for the referrer or the agency/campaign detail. | For the first time the system records **where a candidate came from**. | Source-effectiveness reporting, cost-per-hire and referral-program measurement become possible. This was a genuine gap — nothing in the old system captured it. |
| **Mobile & email + duplicate lookup** | Validated contact fields; a soft "possible existing candidate" warning by mobile. | Recruiters can contact candidates and immediately see if they already exist. | One candidate identity instead of duplicate records; better candidate experience. |
| **Stable candidate ID** | `CND-...` generated on the first assessment and carried forward. | Round 2 reuses the same candidate instead of creating a new person. | Candidate 360 history, repeat-applicant detection, accurate funnel metrics. |
| **Interview stage & round** | Screening / Technical / HR / Final / Panel, plus round number and link to the previous assessment. | A multi-round process is visible as one thread. | Managers can see how far a candidate progressed and where drop-off happens. |
| **Scheduling** | Scheduled date, duration, room/link; online interviews require a meeting link. | Fewer incomplete invitations and no-shows. | Better interviewer utilisation and candidate experience. |
| **KSA work authorization** | Work-permit status, Iqama number and expiry (with future-date and 30/60-day warnings), visa type, notice period, relocation. | An offer is not prepared for someone who cannot legally start. | Avoids wasted offers and immigration delays; supports Saudization and sponsorship checks. |
| **PDPL consent** | Consent date and policy version (`PDPL-v1`). | The system records that the candidate allowed their data to be stored before a CV is uploaded. | Saudi Personal Data Protection Law compliance. A CV upload is blocked until consent exists. |
| **Panel feedback status** | Per-interviewer Invited / Submitted / Declined. A **Passed** result is blocked until required feedback is submitted. | No more decisions made with missing opinions. | Fair, auditable hiring decisions. |
| **Evidence upload** | CV, certificate and other files, with a styled drag-and-drop control. Files picked on a new assessment are queued and uploaded automatically after save. | Evidence is attached where the decision is made; users are never told to "save first". | Reference/certificate checks have proof behind them. |
| **Live validation & legacy safety** | Required source, conditional referrer/detail, future Iqama expiry, whole-number rounding/duration/notice, byte limits; pre-migration records remain editable. | Errors are shown beside the field before saving, and old records are not locked. | "No errors the user faces" — the standard you set. |
| **Report & detail drawer** | Source and stage columns/filter and identity/work-authorization facts. | Recruiters can review and filter the whole funnel. | Management reporting on sourcing and compliance. |

### 3.2 AI

**No AI features were enabled**, as instructed. The design reserves a place for assistive AI later
(CV parsing, interview summaries, matching) but every AI output would be labelled and require human
approval. Nothing in this release sends candidate data to any AI provider.

---

## 4. Salary band (minimum / maximum) — where it comes from

This is the part most likely to be questioned, so here is the complete answer.

### 4.1 Where it is today

- The two fields are **entered manually by the requester** on the Personnel Requisition form.
- They are validated live: non-negative, up to two decimals, SAR, and `maximum ≥ minimum`.
- They are stored in new database columns `SALARY_MIN` and `SALARY_MAX` on the requisition table.
- They are shown in the review step, the detail drawer and the saved record.
- Today they are **advisory**: there is no automatic source and no hard budget block. A soft warning
  compares an offered salary to the band once Module 3 is built.

The legacy `getBudget` lookup still exists and returns the **requester's basic salary** — that is old
parity behaviour and is **not** a salary band. Do not present it as one.

### 4.2 How it will be filled when the rest is approved

There are three realistic sources, in order of preference:

1. **Approved budget / cost centre (finance)** — the strongest source. A lookup would return the
   approved range for a job + grade + department + location, and the form prefills it. Requires the
   owner to name the authoritative finance table/API and to approve read access.
2. **Job-grade pay matrix (HR)** — if HR maintains grade-to-salary bands, the grade we already
   prefill from `XX_DIGI_JOB_MASTER.APPROVAL_AUTHORITY` can drive the band automatically.
3. **Historical offers (derived)** — once offers exist, a server-side suggestion can show
   "typical range for this grade and location" as an advisory badge, never an automatic value.

Until one of these is approved and built, the band stays a controlled manual input with validation —
which is already better than the old single free-text "budgeted salary" field.

### 4.3 What we need from the owner to automate it

- Confirm the **source of truth** for the band (finance budget table or HR grade matrix).
- Confirm **who may override** it and whether an override needs a reason (we recommend: yes).
- Confirm whether an out-of-band offer should be a **warning + HR reason** (our proposal, approved for
  the band check) or a hard block.

No database change for this automation has been made — it is a future, separately approved step.

---

## 4b. Module 3 — Employment Offer (just completed)

Final scope after owner review (commits `620b62e`, `179cc9b`, `b15e8b9`, `ca6f651`, `dc4be3d`):

**What the user sees:**
- **Accept by** (the expiry date) on **Candidate & offer details**, auto-filled as offer date + 7 days.
- **Approved band from / to** on **Compensation & terms**, shown in a highlighted strip above the
  salary fields so the recruiter sees the range when entering the basic salary. Both values are
  **auto-filled from the requisition's approved band** whenever a candidate/assessment is selected;
  a value the user already typed is never overwritten.
- The wizard has three tabs: Candidate & offer details → Compensation & terms → Review.
- On Review: offer number, status and version, sent/declined/expired timestamps, the version-action
  history, status buttons (send / decline / withdraw / expire with an optional reason), a
  single-use acceptance link generator, and a "prepare onboarding drafts" action.
- A soft duplicate-offer warning on Candidate & offer details.
- A public, token-authorized candidate page at `/offer-acceptance/:token` for Accept / Decline.
No workflow engine, no email, no AI.

**Removed from this module entirely:** the structured KSA contract fields (contract type/duration,
probation months, GOSI/WPS, annual leave, gratuity, national address, National ID/Iqama, mobile,
email) and the band-compliance extras (cost centre, job grade, override/decline/withdraw reasons).
The legacy bilingual letter lines still carry the contract and probation text.

All three G1 migrations (requisition, interview and offer) were **applied to the configured Oracle
TEST database** and verified: the new columns exist and the one-time backfills ran. The backend
process must be restarted once so its runtime compatibility probe re-detects the columns and starts
persisting the new fields.

Verification: backend check clean; frontend 599 tests / 596 pass / 0 fail, lint/format/build clean.

---

## 5. Module connections built vs planned

| Connection | Status |
|---|---|
| Requisition → Interview assessment | **Already existed**; now also carries grade, location, band and Saudization context. |
| Interview → Employment offer | **Already existed**; source/CV/consent will travel once Module 3 is built. |
| Requisition ↔ Interview hiring case IDs | **Built** (`REQ-…` and `IA-…`). |
| Offer → Orientation / Probation / Requisition ticket | **Planned** — Module 3, awaiting your approval. |
| Hiring Case timeline (one shared view) | **Planned** — the IDs are in place; the visual timeline is not built yet. |

We deliberately did **not** build workflow, approvals, email or any autonomous action.

---

## 6. The error you saw and how it was fixed

**Symptom:** `INTERNAL_ERROR` when opening the job-title dropdown.

**Root cause:** we added an optional "job grade" prefill that queries `XX_DIGI_JOB_MASTER`.
On a database where that table/column is not available to the application user, the whole
`GET /hr/requisitions/lookups/job-titles` request failed with a 500, so the dropdown never loaded.

**Fix:** the grade lookup is now **best-effort**. Job titles are fetched first; grades are fetched
separately inside a guarded block. If grades fail, the dropdown still returns all job titles with no
grade prefill — the form keeps working. A regression test now simulates that failure and asserts the
dropdown still returns 200.

**General rule applied across this work:** an enhancement must never be able to break an existing
screen. Optional lookups degrade gracefully; required validation stays authoritative on the server.

### 6.1 Important follow-up: the columns may not exist yet

You reported the error again after the first fix. The remaining cause was deeper: the new database
columns from the two G1 migrations **had not been applied**, so every query or write that mentioned
them failed with `ORA-00904: invalid identifier` and surfaced as `INTERNAL_ERROR`.

We added a **runtime compatibility layer** to both repositories:

- On first use, the backend probes whether the new columns exist.
- If they do **not**, it automatically uses the original legacy SQL projection/INSERT/UPDATE.
- If they do, it uses the modern SQL with all the new fields.
- The probe runs once per process, so there is no performance cost per request.
- Optional lookups (job grade) are independently guarded, so even a partial schema cannot break a
  dropdown.

Practical effect: **the forms now work both before and after the migration is applied**. Before the
migration, the new fields are accepted by the UI but are not persisted; after the migration and a
server restart, they are persisted automatically. No client change or redeploy is needed for that
switch.

A second defect was found by running a **read-only diagnostic against the configured TEST database**:
the duplicate-requisition lookup (called when a job title is typed) used a SQL placeholder twice
while supplying one bind value, which Oracle rejects with `NJS-098 bind placeholders used but bind
values not provided` — surfacing as the same generic `INTERNAL_ERROR`. Both duplicate-check queries
(requisition and interview) were rewritten to use each placeholder once. The diagnostic now runs
every lookup and list query used by these forms successfully against the live TEST schema.

### 6.2 Job-grade prefill and draft save — final fixes

Two more issues were found with live diagnostics after that:

1. **Job grade did not autofill.** Our lookup joined `XX_DIGI_JOB_MASTER` on `JOB_ID`, but the job IDs
   in the employee master and the job master are different systems. The shared key is the job
   **NAME** (the same one the interview module already uses for approval authority). We now match on
   normalised job name. The live result changed from **0 of 63** jobs with a grade to **47 of 63**.
   Jobs with no grade in the job master correctly stay blank — we do not invent values.

2. **Draft save failed.** The React form always submits every key, so the new enum fields arrived as
   empty strings (`""`). Joi rejected them because `.valid(...)` does not allow `""`. Those fields
   now accept `""`, and the service converts empty values to `NULL` (or the documented default) so
   the database stays clean.

3. A related bind mismatch on INSERT/UPDATE (legacy SQL received the new binds) was fixed by building
   the bind object from an explicit allowlist that matches the SQL actually used.

All three were verified against the TEST database: a draft was created, read back and deleted, and
an interview header was inserted, updated and deleted successfully in legacy-schema mode.

For accuracy during testing, remember: until the migration is applied, new values such as source,
salary band and consent will not survive a reload — that is expected, not a UI bug.

If you see another `INTERNAL_ERROR`, send me the `requestId` from the response — it is in the logs and
lets me trace the exact request.

---

## 7. Status, gates and what is still pending

| Item | Status |
|---|---|
| Module 1 + Module 2 code | Complete, committed, tested. |
| Database migrations (2 folders) | **Written, not applied** — G1 approval required. |
| Job-title error fix | Complete, tested. |
| Module 3 (Employment Offer) | **Not started** — awaiting feature approval. |
| Workflow / approval / email | Out of scope — owned by your colleague. |
| AI features | Excluded by instruction. |
| Nitaqat category values | Excluded until the owner supplies the approved list. |

Applying the migrations is essential before using the new fields against a real Oracle database;
otherwise the new columns do not exist and the API will report an invalid-identifier error.

---

## 8. A one-minute pitch you can give the client

> "We modernised the first two hiring forms. A requisition now captures the complete hiring plan —
> how many people, what grade, where, the approved salary band and the Saudization decision — and it
> warns you if a similar request is already open. The interview form now finally tells us **where
> every candidate came from**, stores their contact and Iqama details, records PDPL consent, tracks
> panel feedback so nobody decides with missing opinions, and attaches CVs and certificates. All of
> it is bilingual-ready, validated live so users cannot save mistakes, and built so older records
> keep working. We also made the job-title dropdown fault-tolerant so an optional lookup can never
> break the form again. The next step is the Employment Offer, which will connect these records into
> one hiring case. No workflow or AI was added — those remain separate, approved changes."

---

## 9. Verification evidence (for your confidence)

- Backend `npm run check`: lint, formatting and the full test suite pass (no failures).
- Frontend: lint clean, formatting clean, **597 tests, 594 passing, 0 failing**, production build succeeds.
- Regression tests added for: option shapes, source validation, duplicate lookup, consent-gated CV
  upload, panel-feedback gating, and the job-title degradation fix.
- Branch: `feat/hr-recruitment-modernization` (all work committed; no workflow files changed).

---

## 10. Questions the client should answer before Module 3

1. Approve the two pending G1 migrations and schedule their application.
2. Confirm the source of truth for the salary band (§4.3).
3. Confirm the offer status lifecycle and whether a candidate-facing acceptance link is allowed.
4. Confirm the KSA contract defaults (contract type, probation clause, GOSI/WPS, leave, gratuity).
5. Confirm the BU label mapping (the legacy views have FPP/IPP swapped).
