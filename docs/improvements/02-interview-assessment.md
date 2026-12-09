# 02 — Interview Assessment (Form 1061) — Improvement Proposal

> Proposal only. Read [`00-cross-cutting.md`](00-cross-cutting.md) first.
> Feature folder: `client/src/features/hr-recruitment/interview/` ·
> Backend: `server/src/modules/hr/interview-assessments/` ·
> Tables: `XXZP_INTERVW_ASSESMNT_HEADER_T` + `PERSONAL_SPEC_T` + `JOB_COMPETENCY_T` + `INTERVIEW_EVAL_T` ·
> Spec: `docs/specs/README_interview_assessment_form.md`.

---

## 1. As-is (today)

| Capability | Present? | Notes |
|---|---|---|
| 4-tab wizard (candidate info, personal spec 8 ratings, competency 6 ratings, evaluation) | ✅ | Locked steps, auto sum/bands, server recompute of totals. |
| Requisition dropdown (Approved only) + requester lookup | ✅ | `ATTRIBUTE4` = requisition number. |
| Interviewer datalists, nationalities, payroll/BU (`ATTRIBUTE3`) | ✅ | |
| Outcome `Passed`/`Hold`/`Failed` + comments + signatures | ✅ | Evaluation mirrored to header. |
| Live validation | ✅ | age 18–70, experience 0–50, salary regex, expected ≥ basic, joining ≥ pre-screen, ratings 1–5/N/A, byte limits, Arabic-digit normalization. |
| Interview comparison + hiring suggestions + insight report | ✅ | Already modern features — **do not re-propose**. |
| "Create employment offer" hand-off for Passed+Approved candidates | ✅ | `CreateEmploymentOffer.jsx`. |
| **Candidate source (how the candidate arrived)** | ❌ | The gap you identified — no field anywhere in UI/API/DB. |
| Candidate contact identity (phone/email) / stable candidate ID | ❌ | Name-only identity; duplicates undetectable. |
| Interview rounds / stages / scheduling / panel feedback status | ❌ | One flat assessment; no sense of progress. |
| Work-authorization fields (Iqama/visa/notice period) | ❌ | Critical for KSA hiring. |
| CV/certificates/references evidence | ❌ | No attachments on this form. |
| Candidate consent / PDPL | ❌ | No record. |

**Current key fields:** `requisitionNumber`, `preScreeningDate`, `divisionCode`, `expectedJoiningDate`,
`interviewTypeCode`, `interviewTime`, `candidateName`, `candidateAge`, `nationality`,
`maritalStatusCode`, `location`, `certificateCode`, `certificateCheckedCode`, `major`,
`currentEmployer`, `lastPosition`, `relevantExperienceYears`, `expectedBasic/Total`,
`currentBasic/Total`, `payroll`, 8 personal-spec + 6 competency rating/remark pairs, `specRemarks`,
`compRemarks`, `strengths`, `weakness`, `outcome`, 3 interviewers, admin manager, managing director,
HR rep, department rep, HR comment.

---

## 2. Gaps / problems

1. **You cannot answer "where did this candidate come from?"** No source/referral/agency field —
   so no source-effectiveness reporting, no cost-per-hire, no referrals program.
2. **Candidates are identified by name only.** Two "Ahmed Al-Saud" entries cannot be distinguished;
   re-applying candidates look new; no candidate 360 history.
3. **No phone/email** — recruiters cannot contact or verify a candidate from the system.
4. **No interview stages/rounds.** A 3-round process creates 3 unrelated records with no link, no
   consolidated view, no "who still owes feedback" signal.
5. **No scheduling data.** `interviewType` (Personal/Online) and `interviewTime` exist but no
   scheduled datetime, duration, location/link, reschedule count or no-show flag.
6. **KSA work-authorization blind spot.** Nationality exists but not Iqama/work-permit status,
   expiry, sponsorship transfer, visa type or notice period — these decide whether an offer is viable.
7. **Scorecards are generic.** The 8+6 ratings are fixed; no role-specific weighting from the
   requisition grade/JD, and `outcome` is a single manual radio with no threshold evidence.
8. **No evidence.** CV, certificates and reference checks are not attached; the `certificateCheckedCode`
   flag has nothing behind it.
9. **No consent / PDPL record** for storing candidate data or processing an interview transcript with AI.
10. **Server data quirks** in the spec (`rating "-"`, stray spaces, status display mapping) are documented
    but not presented cleanly to users.

---

## 3. Proposed new fields

> **Top priority: `candidateSource`.** Storage: prefer a new column on the interview header (G1),
> or an unused `ATTRIBUTE*` with owner sign-off. Repeating groups (panel feedback, rounds) need a
> child table (G1).

| Field (camelCase) | Label EN / AR | Type & values | Req. | Storage | Validation / notes |
|---|---|---|---|---|---|
| **`candidateSource`** | **Candidate source / مصدر المرشح** | enum: Referral, LinkedIn, Naukri Gulf, GulfTalent, Bayt, Indeed, Facebook/Social, Recruitment Agency, Walk-in, Campus Hiring, Internal Mobility, Ministry Portal, Job Fair, Other | ✅ | NEW `ATTRIBUTE5` or column | Required on create. Drives source-effectiveness KPI. |
| `sourceDetail` | Source detail / تفاصيل المصدر | text ≤200 bytes | conditional | NEW | e.g. agency name, job fair name, portal URL. Required when source is Agency/Other/Job Fair. |
| `referrerEmployeeId` | Referred by / تم الإحالة بواسطة | employee picker | when Referral | NEW | Link to employee master; referral bonus reporting later. |
| `sourceCampaignId` | Campaign / الحملة | lookup/string | ⚙️ | NEW | Connects sourcing plan → source outcome. |
| `sourceCapturedAt` | Source captured on / تاريخ تسجيل المصدر | ISO date (default today) | auto | NEW | Audit for source attribution. |
| `candidateId` | Candidate ID / رقم المرشح | string, generated (e.g. `CND-<seq>`) | auto | NEW | Stable across rounds; the key of Candidate 360. |
| `mobile` | Mobile / الجوال | KSA/intl phone with country code | ✅ | NEW | Phone primitive (already exists); dedupe key. |
| `email` | Email / البريد الإلكتروني | RFC email | ⚙️ | NEW | Dedupe + contact. |
| `nationalIdOrIqama` | National ID / Iqama / الهوية أو الإقامة | string + type | ⚙️ | NEW | Strong dedupe key; PDPL — mask in UI, encrypt/owner approval. |
| `evaluationStage` | Stage / المرحلة | Screening, Technical, HR, Final, Panel | ✅ (default Technical) | NEW `ATTRIBUTE6` | One of several rounds. |
| `roundNumber` | Round / الجولة | integer 1–9 | ✅ (default 1) | NEW | With `candidateId` forms a round key. |
| `previousAssessmentId` | Previous round / الجولة السابقة | id ref | ⚙️ | NEW | Link rounds into one thread. |
| `scheduledAt` | Scheduled at / موعد المقابلة | ISO datetime | ✅ | NEW `INTERVIEW_DATE`+`INTERVIEW_TIME` already exist; add minutes/tz | KSA local time; show Hijri equivalent. |
| `durationMinutes` | Duration / المدة | integer 15–240 | ⚙️ | NEW | Used for scheduling conflict check. |
| `interviewLocation` / `meetingLink` | Location / link / المكان أو الرابط | text | when mode | NEW | Required when `interviewType = Online` → link; Personal → room/site. |
| `rescheduleCount`, `noShow` | Reschedules / حجز متأخر | integer, boolean | auto/manual | NEW | KPI: candidate experience. |
| `workPermitStatus` | Work permit / تصريح العمل | `Eligible`, `Transfer Required`, `New Permit`, `Not Eligible` | ⚙️ | NEW | KSA work-authorization. |
| `iqamaNumber`, `iqamaExpiry` | Iqama no. / expiry | string, ISO date | ⚙️ | NEW | Expiry must be in the future with a 30/60-day warning. |
| `visaType` | Visa type / نوع التأشيرة | lookup | ⚙️ | NEW | Connects to visa modules later. |
| `noticePeriodDays` | Notice period / فترة الإخطار | integer 0–180 | ⚙️ | NEW | Feeds offer start date. |
| `relocationRequired` | Relocation / نقل السكن | Yes/No | ⚙️ | NEW | Feeds offer/onboarding checklist. |
| `cvAttachment`, `certificateAttachments`, `referenceChecks` | CV / شهادات / تحقق المراجع | file refs + checklist | ⚙️ | NEW (or reuse `xxzp_all_attachments` with `FORM_NAME='Interview'`) | Evidence behind `certificateCheckedCode`. |
| `consentAt`, `consentVersion` | Consent / الموافقة | timestamp + version | ✅ when PII/AI | NEW | PDPL requirement; blocks AI features if absent. |
| `panelFeedback[]` | Panel feedback / ملاحظات المقيّمين | child: `{employeeId, status: Invited/Submitted/Declined, rating, comment, submittedAt}` | ✅ (≥1) | child table (G1) | "2 of 3 submitted" indicator; outcome cannot be set until all required submitted. |
| `roleCompetencyWeights` | Role weights / أوزان الكفاءات | from requisition grade/JD (read-only snapshot) | derived | NEW | Weighted score; user sees why. |
| `weightedScore`, `scoreBand` | Weighted score / band | derived | — | derived | 0–100 + Poor/Fair/Good/Outstanding; existing bands retained as fallback. |
| `hiringManagerDecision` | Decision / قرار المدير | `Hire`, `No Hire`, `Hold`, `Escalate` | ⚙️ | NEW | Distinct from evaluator `outcome`. |
| `nextStage` / `nextInterviewDate` | Next step / الخطوة التالية | enum + date | ⚙️ | NEW | Drives stage progression. |

⚙️ = P1/P2; decide scope before DDL. Avoid overloading legacy typos (`SAFTY`, `NATION_CONFIRT`,
`WEAKNESSES_SUMMARY`) — keep DB columns unchanged but map clean UI labels.

---

## 4. Live validation & error prevention

| Rule | When | Client | Server | Message |
|---|---|---|---|---|
| **`candidateSource` required**; `sourceDetail` when Agency/Other/Job Fair; `referrerEmployeeId` when Referral | on step 1 blur / save | required marker + conditional reveal, focus new field | Joi `.valid()` + `.when()` | "Select how this candidate reached us." / "Choose the referring employee." |
| `mobile` format + country code; `email` format | on blur | phone/email primitives | Joi pattern | "Enter a valid mobile number including country code." |
| Duplicate candidate (mobile or national ID) | debounced on input | soft banner "Possible existing candidate — open profile" with reason | query returns matches, never hard-block | "This candidate may already exist: <name> (round 2)." |
| `iqamaExpiry` in future + warn at 30/60 days | on date change | date min = today; amber warning | Joi date `.min(today)` | "Iqama expires soon — confirm renewal before an offer." |
| `scheduledAt ≥ preScreeningDate`; `duration` 15–240 | on change | date/time pair validation | cross-field Joi | "Interview must be on or after the pre-screening date." |
| Online → `meetingLink`; Personal → `interviewLocation` | on mode change | conditional, clear hidden value | Joi `.when()` | "Add the meeting link for an online interview." |
| All required ratings present before `outcome` set | on outcome change | step readiness blocks outcome if incomplete | Joi checks ratings when status submitted | "Complete all 14 ratings before recording the outcome." |
| `weightedScore` consistent with ratings | live | recompute on every rating change, read-only | server recomputes, ignores client value | — (no user error; correction is silent + visible) |
| `outcome = Passed` requires all panel feedback submitted and HR comment | on submit | panel status chips + readiness | Joi condition | "2 of 3 interviewers have not submitted feedback." |
| Text byte limits (remarks 200, evaluator fields 50) | live | existing counters | `dbText(max)` | existing messages |
| Age/experience/salary/joining rules | live | existing primitives | existing Joi | existing messages |

**Anti-error extras:** stable candidate identity avoids name collisions; scheduling conflict check
(same interviewer, overlapping `scheduledAt + duration`) shows a soft warning; Arabic-Indic digit
normalization on all numeric fields; direct-API bypass returns field-path errors that map back to the
correct tab via `recruitmentFieldErrors.js`.

---

## 5. UI/UX upgrade

1. **New "Candidate & Source" step first.** Source is now a required, prominent control with icons
   (Referral, LinkedIn, Agency, Walk-in…), a conditional `sourceDetail`/referrer picker, and a
   "source captured at" timestamp. This is the feature you explicitly asked for.
2. **Candidate header card**: candidate ID, name (AR/EN), mobile, email, source badge, stage badge,
   current round, photo placeholder — visible on every tab.
3. **Rounds rail**: vertical timeline of screening → technical → HR → final with dates, panel
   status ("2/3 submitted"), and links to previous assessments; new round pre-fills identity/source
   from the previous one (only identity, never scores).
4. **Role-based scorecard**: weights from the requisition shown as chips; live weighted score and band
   with an evidence tooltip; existing 8+6 ratings unchanged in storage.
5. **Panel feedback widget**: per-interviewer status and inline "nudge" action (in-app notification);
   outcome gated on completion — no more deciding with missing feedback.
6. **Work-authorization strip** near candidate info: nationality, Iqama status/expiry, work permit,
   notice period, relocation — with expiry warning colours.
7. **Evidence drawer**: CV/certificates/reference checks with preview and versioning; the existing
   `certificateCheckedCode` becomes a checkbox backed by an actual file.
8. **Consent + AI badge**: a small PDPL consent toggle; AI suggestions (Phase B) appear as clearly
   labelled, editable cards that must be accepted.
9. **Comparison & suggestions screens** (already built) gain source and weighted-score columns for
   true "best candidate by channel" analysis.
10. **Accessibility/RTL**: bilingual labels, focus first invalid field on the right tab, `aria-live`
    summary, keyboard-only round navigation.

---

## 6. Connections to other modules

| Connect to | Direction & data | Trigger | Touchpoint | Notes |
|---|---|---|---|---|
| **Requisition (1060)** | IN number, job, grade, band, location, Saudization flag, sourcing channels, `hiringCaseId` | "Create interview assessment" (exists) | `CreateInterviewAssessment.jsx`, header `ATTRIBUTE4` | Prefill only; source list comes from requisition sourcing plan. |
| **Candidate 360 / identity** | OUT `candidateId`, contact, source, consent; IN previous rounds' identity | On new round / dedupe | New candidate entity (G1) or shared correlation key | Candidate is the stable entity across rounds and offers. |
| **Employee master** | IN referrer, interviewers, admin manager, HR rep, dept rep | Picker / panel feedback | existing employee lookups | Referral bonus reporting later. |
| **Employment Offer (1062)** | OUT candidate, position, `intNo`, `reqNo`, **new** source, CV, scores, salary expectation, consent | "Create employment offer" (exists) | `CreateEmploymentOffer.jsx`, `candidates` lookup §8.5 | Outcome Passed + status Approved remains the eligibility contract. |
| **Document store** | CV, certificates, references | On upload | `xxzp_all_attachments` with `FORM_NAME='Interview'` (G1 convention) | Reuse requisition storage helper. |
| **Notifications / calendar** | Interview scheduled, rescheduled, feedback overdue, no-show | Rules / time | in-app notifications; optional calendar export (no dependency) | Calendar integration needs approval. |
| **Dashboard / insights** | OUT source counts, stage conversion, score bands, panel SLA, time-in-stage | `countsBody` + new source group-by | `dashboardModel.js`, `InterviewComparison` | New KPI: **source effectiveness** and **candidate drop-off by stage**. |
| **Visa modules** (business/tourist visa requests exist in HR) | OUT nationality/Iqama/visa type | When offer/relocation needed | future link | Flag only, no implementation. |
| **Training Hub** | IN recommended questions/competency framework | optional | `traininghub/` | Advisory; not auto-enrol. |

---

## 7. Automation — Phase A (without AI)

1. **Source captured automatically** (timestamp + default "Direct" only if explicitly allowed) and
   validated as required; every candidate record becomes reportable from day one.
2. **Stable candidate ID + dedupe** on create: exact match on mobile/national ID → warn and offer
   "Open existing candidate / Start new round". Never merge automatically.
3. **Round prefill:** new round copies identity, source, work-authorization and requisition context;
   scores and comments are deliberately **not** copied.
4. **Score computation:** existing totals stay; add weighted score/band computed server-side from
   requisition weights, shown read-only.
5. **Panel SLA:** invited interviewers get in-app reminders at 24h/48h; "outcome" stays disabled until
   required feedback is in (configurable by policy).
6. **Scheduling guard:** same interviewer overlapping `scheduledAt + duration` → warning; offline
   interview without link → block; expiry warnings for Iqama.
7. **Hand-off enrichment:** Passed + Approved → offer draft pre-filled with source, CV, salary
   expectation and consent status (existing hand-off, more context).
8. **Idempotency:** `{candidateId, roundNumber, action}` keys prevent duplicate round/offer creation.

---

## 8. Automation — Phase B (with AI, assistive)

| Capability | Input | Output | Human approval | Guardrail |
|---|---|---|---|---|
| CV → candidate profile | CV attachment + consent | name, contact, nationality, Iqama status, experience, education, skills | Interviewer confirms each field | No PII to unapproved provider; mask/redact logs; retention rule. |
| **Source attribution from email/LinkedIn text** | Recruiter-pasted text | suggested `candidateSource` + `sourceDetail` | Recruiter accepts | Never infer silently; source is still a required user decision. |
| Interview copilot | JD + weighted scorecard + (optional) transcript with consent | suggested ratings + evidence quotes + AR/EN summary | Interviewer accepts/edits each rating | **Bias monitor**; AI never sets `outcome`; prompt/model/version logged. |
| Duplicate detection (fuzzy) | name + mobile + school/employer history | "Possible duplicate: <profile>, 90% match" | Recruiter decides | Warning only; no auto-merge. |
| Candidate–job fit | CV + JD + weights | fit score with reasons + missing skills | Advisory badge | Explainable; no auto-reject. |
| Best-next-question | Role + scorecard + prior answers | 3–5 suggested questions | Interviewer picks | No recorded scoring by AI. |
| Bilingual summary | Interview notes | polished AR/EN evaluation narrative | HR reviews | Legal/HR-owned wording for outcome text. |
| Matching to other roles | Candidate skills + open requisitions | "Also consider req #100052" | Recruiter decides | Requires candidateId + source data. |

---

## 9. Delivery plan & priorities

| Priority | Items | Gates |
|---|---|---|
| **P0 (do first)** | `candidateSource` + `sourceDetail`/referrer + validation/reporting; `mobile`/`email`; `candidateId`; consent; source in list/report/hand-off; fix any missing server validation for source. | G1 for columns/candidate entity. |
| **P1** | Rounds/stages + `roundNumber`/`previousAssessmentId`; scheduling fields + conflict warning; work-authorization fields; evidence attachments; panel feedback + gating; weighted score. | G1 for child tables; no workflow. |
| **P2** | AI CV parsing, source attribution, interview copilot, duplicate/fit, bilingual summary, matching. | PDPL/legal + provider approval; bias review. |

---

## 10. Acceptance criteria

1. Creating an assessment **requires** a source; Referral requires a referrer; Agency/Other requires
   source detail; the chosen source appears in the list, report and handed-off offer.
2. Direct API POST without `candidateSource` returns `400 VALIDATION_ERROR` with that field path.
3. Two candidates with the same name but different mobiles are distinct; same mobile triggers a
   "possible duplicate" warning that does not block creation.
4. A 2nd round pre-fills identity/source/work authorization from round 1 but no ratings; the rounds
   appear in one timeline.
5. Outcome cannot be recorded until required panel feedback is submitted; weighted score matches the
   server-computed value after reload.
6. Online interview without a meeting link and expiring Iqama both show inline errors before save and
   identical server errors on bypass.
7. Consent is recorded before any AI feature is enabled; AI suggestions are labelled and need explicit accept.

---

## 11. Open questions for the owner

1. Exact **source list** to standardize (include which local portals/agencies?), and is "Other" allowed with free text?
2. Is referral tracking tied to a **referral bonus** policy (needs employee/ payroll link)?
3. Are we allowed to store `nationalIdOrIqama` and `mobile` (PDPL), and what masking/encryption is required?
4. How many **interview rounds/stages** are standard, and which stage may set `outcome`?
5. Should panel feedback be mandatory before outcome, or only advisory?
6. What is the approved **weighted-score model** per grade/JD, and who maintains the weights?
7. Are CV/certificates stored in `xxzp_all_attachments` with a new `FORM_NAME`, or a new document table?
8. Which AI provider is approved, and may transcripts be processed (with consent)?
