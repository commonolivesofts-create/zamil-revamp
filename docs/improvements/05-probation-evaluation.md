# 05 — Probation Evaluation (Form 1064) — Improvement Proposal

> Proposal only. Read [`00-cross-cutting.md`](00-cross-cutting.md) first.
> Feature folder: `client/src/features/hr-recruitment/probation/` ·
> Backend: `server/src/modules/hr/probation-evaluations/` ·
> Tables: `XXZP_PAF_PROBATION_HEADER` + `XXZP_PAF_PROBATION_LINES` ·
> Spec: `docs/specs/README_probation_evaluation_form.md`.

---

## 1. As-is (today)

| Capability | Present? | Notes |
|---|---|---|
| 5 form types (Workers/Technicians, Trainee, Engineers/Staff, Department Managers, Supervisors/Foremen) | ✅ | `FORM_TYPES` lookup. |
| Employee + form date + evaluation period + 20 fixed criteria rated 1–5 | ✅ | `XXZP_PAF_PROBATION_LINES` — strong legacy parity. |
| Create draft with optional ratings; submit requires all ratings + Comments + Suggestion | ✅ | `validateForCreate` / `validateForSubmit`. |
| Read-only result bands, prepared/approved by, job grade | ✅ | Legacy rules in `probationRules.js`. |
| Live validation | ✅ | byte limits (500), ratings 1–5, period order, Arabic digits — implemented. |
| Legacy parity tests & comparison docs | ✅ | `probationLegacyParity.test.js`, `docs/testing/probation-legacy-comparison.md`. |
| **Decision (confirm / extend / terminate)** | ❌ | Only a computed "result band"; no formal outcome. |
| **Goals/KPIs, self-assessment, evidence** | ❌ | No targets agreed at start, no employee voice, no attachments. |
| **30/60/90-day reviews** | ❌ | One evaluation at one point in time. |
| **Signatures & acknowledgement** | ❌ | "Prepared and agreed by / Approved by" is display text, not captured signatures. |
| **Extension with reason & dates** | ❌ | No structured extension. |
| **Auto-creation from offer / link to orientation** | ❌ | Everything entered manually. |
| **Hand-off to appraisal / training** | ❌ | No follow-up path. |
| Status vocabulary | ⚠️ | Two vocabularies in the codebase (cross-cutting §1). |

---

## 2. Gaps / problems

1. **It is a form, not a probation process.** A single 20-criteria rating at one moment cannot support
   a fair confirm/extend/terminate decision.
2. **No agreed goals.** The employee was never shown what "passing probation" means; 20 generic
   criteria are not role-specific and are not linked to the JD.
3. **No employee self-assessment or evidence** — one-sided, and weak for dispute handling.
4. **No 30/60/90 checkpoints** — problems surface only at the end, too late to remediate.
5. **No signatures/acknowledgement** — the legacy "Prepared and agreed by / Approved by" is cosmetic;
   there is no audit of who agreed when.
6. **No extension structure** — if more time is needed, there is no reason, new end date or approval record.
7. **No KSA compliance guardrails** — probation length vs the approved labour-policy limit (commonly
   quoted as 90 days, extendable once — **confirm with legal/HR owner**), contract type, warning
   history, end-of-service implications.
8. **No connection to offer/orientation** — joining date, probation clause and orientation completion
   are re-typed or ignored.
9. **No follow-up** — low ratings do not become a training recommendation or an appraisal hand-off.
10. **Duplicate parallel models** exist in code (`probationForm.js` live vs `probationModel.js`
    demo/contract) — a maintenance risk worth resolving (not a user-facing feature, but flag it).

---

## 3. Proposed new fields

> **Status, goals, reviews, signatures and extensions need G1.** Keep the 20 criteria and their
> legacy ids/order untouched (parity tests depend on them).

| Field (camelCase) | Label EN / AR | Type & values | Req. | Storage | Validation / notes |
|---|---|---|---|---|---|
| `hiringCaseId`, `offerId`, `orientationId` | refs / مراجع | refs | auto | NEW | From hand-offs; no re-typing. |
| `probationStatus` | Status / الحالة | `Draft`, `In Progress`, `Under Review`, `Confirmed`, `Extended`, `Terminated` | ✅ (data field) | NEW `STATUS` (owner decision) | Keep legacy display mapping; no workflow engine. |
| `probationStartDate`, `probationEndDate` | Start / end / البداية والنهاية | ISO date | auto from joining + months | NEW / existing from/to | End ≤ start + approved limit (owner confirm). |
| `reviewType` | Review type / نوع المراجعة | `30-day`, `60-day`, `90-day Final`, `Extension Review` | ✅ | NEW | One record per checkpoints (child or linked records). |
| `reviews[]` | Checkpoints / مراجعات | child `{type, dueDate, conductedAt, rating, summary, evaluatorId, employeeComment, status}` | ✅ (≥1) | child table (G1) | 30/60/90 auto-created from start date. |
| `goals[]` | Goals / الأهداف | child `{titleEn/Ar, measure, target, weight, status, evidenceFileId}` | ✅ | child table (G1) | SMART goals agreed at start; sign-off required. |
| `employeeSelfAssessment` | Self-assessment / تقييم الموظف | text ≤2000 bytes + rating | ⚙️ | NEW | Employee voice; PDPL. |
| `evidence[]` | Evidence / الأدلة | files + links | ⚙️ | NEW child | Attachments on this form (none today). |
| `recommendation` | Recommendation / التوصية | `Confirm`, `Extend`, `Terminate`, `Convert to Permanent` | ✅ at final | NEW | Formal decision; distinct from computed result band. |
| `extensionReason` | Extension reason / سبب التمديد | text ≤1000 bytes | when Extend | NEW | Required. |
| `extensionDays` / `newEndDate` | Extension / تمديد | integer 1–approved max + date | when Extend | NEW | ≤ approved max; audit reason. |
| `terminationReason`, `noticeDays`, `gratuityEligible` | Termination data / بيانات الإنهاء | text + int + flag | when Terminate | NEW | KSA end-of-service implications; legal review. |
| `signatures` | Signatures / التوقيعات | `{employee:{name,date,fileId}, manager:{...}, hr:{...}}` | ✅ at final | NEW child/JSON | Replaces cosmetic "prepared/approved by" text. |
| `employeeAcknowledgement` | Employee acknowledgement / إقرار الموظف | timestamp + file | ⚙️ | NEW | If employee disputes, recorded. |
| `warningLetters[]` | Warning history / الإنذارات | refs to existing HR warning-letter module | ⚙️ | link only | Read-only link if available (module exists). |
| `contractType` | Contract type / نوع العقد | from offer | auto | NEW | Context for decision. |
| `jobGrade`, `jobTitle`, `department` | Job context / بيانات الوظيفة | from employee/offer | auto | NEW (read-only) | Prefill; not re-typed. |
| `overallScore`, `resultBand` | Score / band | derived | — | derived | Compute from 20 ratings + goal weights; keep legacy bands. |
| `developmentNeeds[]` | Development needs / احتياجات التطوير | child `{skill, recommendedCourseId, owner}` | ⚙️ | NEW child | Feeds Training Hub hand-off. |
| `finalComment`, `suggestion` | Comments / Suggestion (legacy) | text ≤500 bytes | ✅ at submit | existing | Keep legacy `comment`/`comments` mapping. |

⚙️ = P1/P2. `lines[]` (20 criteria) remain exactly as today.

---

## 4. Live validation & error prevention

| Rule | When | Client | Server | Message |
|---|---|---|---|---|
| `formType` + employee + period required; `toDate ≥ fromDate` | on create | existing | existing Joi | existing messages |
| All 20 ratings + Comments + Suggestion before final submit | on submit | existing readiness + focus first missing | existing `validateForSubmit` + Joi | "Criterion 7 needs a rating." |
| `probationEndDate ≤ startDate + approved limit` | on date change | numeric max + hint | Joi `.max()` | "Probation cannot exceed the approved limit." |
| `recommendation = Extend → extensionReason + newEndDate ≤ max` | on recommendation change | conditional | Joi `.when()` | "Give a reason and a valid new end date." |
| `recommendation = Terminate → terminationReason + noticeDays` | on change | conditional | Joi `.when()` | "Termination needs a reason and notice period." |
| Signatures present before status `Confirmed`/`Extended`/`Terminated` | on final status | block + missing list | Joi/service check | "Employee, manager and HR sign-off are required." |
| Each 30/60/90 `review` conducted before final recommendation | on final | checklist | service check | "Complete the 90-day review first." |
| Goal weights sum to 100 | on goals edit | live total + error | Joi sum check | "Goal weights must total 100%." |
| Comments/Suggestion byte limits (500) | live | existing counters | `dbText(max)` | existing messages |
| Extension does not exceed approved max total | on extension | compare | service check | "Total probation would exceed the approved limit." |
| Direct API bypass | — | n/a | `400 VALIDATION_ERROR` with field path (e.g. `reviews.1.conductedAt`) | no Oracle error shown |

**No-surprise submit:** "Decision readiness" card lists missing ratings, unsigned roles, incomplete
reviews and invalid extension; focus first invalid field on the right step. Arabic-Indic digits
normalize on all numeric fields.

---

## 5. UI/UX upgrade

1. **Process workspace** with a timeline header: start → 30-day → 60-day → 90-day final → decision,
   each with status and due date; current step highlighted.
2. **Goals panel** at the start: role-specific SMART goals (suggested from JD/offer) with weights,
   agreed/signed by employee and manager. Existing 20 criteria remain the scoring backbone.
3. **Checkpoint cards** for 30/60/90 days: evaluator, date, rating, summary, employee comment,
   evidence, with "overdue" highlighting and reminders.
4. **Score view** keeps the existing 20-criteria grid and result bands but adds: goal progress,
   weighted score, trend across checkpoints, and a "what changed since last review" diff.
5. **Employee voice**: self-assessment and acknowledgement sections with clear separation from
   manager scoring (PDPL notice).
6. **Decision panel**: Confirm / Extend / Terminate with conditional fields, consequence preview
   (contract end, notice, gratuity note), and a required signatures matrix (employee/manager/HR).
7. **Sign-off strip** shows captured (name, timestamp, file) instead of static text.
8. **Follow-up cards** at final: "Hand off to performance appraisal", "Recommend learning" (Training
   Hub), "Attach decision to Hiring Case".
9. **List/report**: add status, decision, score, days remaining, extension count, signature completeness;
   saved views ("Due this week", "Extensions pending", "Missing sign-offs"); bulk export.
10. **Accessibility/RTL**: bilingual labels, focus first invalid criterion, `aria-live` readiness,
    keyboard-only grid navigation.

---

## 6. Connections to other modules

| Connect to | Direction & data | Trigger | Touchpoint | Notes |
|---|---|---|---|---|
| **Employment Offer (1062)** | IN employee no., joining date, `probationMonths`, grade, contract type, `hiringCaseId` | "Create probation evaluation" after acceptance (new hand-off) | **none today** | Draft with start/end + review dates pre-filled. |
| **Orientation (1101)** | IN completion %, mandatory sessions, acknowledgement, certificate | On orientation completion / "Start probation" | **none today** | Evidence attached; no re-typing. |
| **Employee master** | IN name, grade, title, department, joining date, supervisor | picker/prefill | existing employee-details lookup | Read-only context. |
| **Warning letters (HR module)** | IN warning history during probation | read-only link | existing HR module | Confirm mapping with owner. |
| **Performance appraisal (HR module)** | OUT final decision, score, development needs | "Hand off to appraisal" | **none today** | New hand-off (draft/record per policy). |
| **Training Hub / Talent** | OUT skill gaps → recommended courses | "Recommend learning" | `traininghub/`, `hr-talent-management` | Advisory; no auto-enrol. |
| **Dashboard / reports** | OUT status, decision mix, average score, extension rate, time-to-decision | batched counts | `dashboardModel.js` | New KPI: 90-day retention / confirmation rate. |
| **Notifications** | Review due, overdue, sign-off missing, decision recorded | rules / time | in-app centre | No email until approved. |
| **Document store** | Evidence, self-assessment, signatures | upload | `xxzp_all_attachments` convention or new table (G1) | Virus scan + versioning. |

---

## 7. Automation — Phase A (without AI)

1. **Offer → probation draft:** on acceptance, create a draft with employee, joining date, grade,
   contract type, `probationStartDate/EndDate` and the 20 criteria; never auto-commit the decision.
2. **Checkpoint generation:** auto-create 30/60/90 review rows from the start date with KSA weekend
   adjustment; mark overdue by rule.
3. **Goal suggestion:** seed SMART goals from the JD/offer (read-only suggestions the manager edits).
4. **Score & band:** compute from the 20 ratings (legacy parity) and goal weights; show trend across
   checkpoints; server authoritative.
5. **Compliance guard:** block when probation exceeds the approved limit, extension exceeds max total,
   or extension lacks reason/new end date; HR override with recorded reason (G1 for history).
6. **Decision readiness:** block final status until all required checkpoints, ratings, comments and
   signatures exist; show a precise missing-items list.
7. **Reminder rules:** review due in 7/3/0 days, sign-off missing, decision overdue → in-app notifications
   to manager, HR and employee where appropriate.
8. **Follow-up drafts:** on final decision create (draft) appraisal hand-off and learning recommendations,
   idempotent by `{evaluationId, action, version}`.
9. **Idempotency & audit:** key all auto-created reviews/goals so retries cannot duplicate; keep a
   change log (G1) for who changed ratings or decision.

---

## 8. Automation — Phase B (with AI, assistive)

| Capability | Input | Output | Human approval | Guardrail |
|---|---|---|---|---|
| Goal drafting | JD + offer + role | SMART goals with weights and measures | Manager + employee agree | No auto-agreement; version stored. |
| Review summarizer | Checkpoint notes + ratings | AR/EN concise summary and trend | Manager reviews | No automatic rating; labelled as AI. |
| Risk signal | Checkpoint ratings, attendance, warning history | "Low confidence — consider 60-day intervention" | Advisory only | Explainable factors; **never** auto-recommend termination. |
| Rating consistency check | 20 ratings + comments + goals | "Rating 14 conflicts with your comment" | Manager decides | Bias/fairness review before enablement. |
| Decision narrative | Scores + reviews + evidence | draft recommendation text in AR/EN | HR/legal reviews | Human owns final decision; no autonomous write. |
| Skill-gap → learning | Low ratings + JD | recommended courses from Training Hub | Employee/manager accepts | Explainable; no auto-enrol. |
| Retention insight | Aggregated decisions + source + orientation | "Candidates from source X are 20% more likely to confirm" | Read-only report | Requires candidate source + hiring case data. |

---

## 9. Delivery plan & priorities

| Priority | Items | Gates |
|---|---|---|
| **P0 (do first)** | Owner decision on **data status lifecycle**; start/end from offer; `reviewType` + checkpoint child; `goals`; `recommendation` + conditional extension/termination; signatures; compliance limit guard; offer/orientation hand-offs. | G1 for status/columns/child tables; legal confirmation of probation limit. |
| **P1** | Employee self-assessment, evidence, acknowledgement, development needs, follow-up hand-offs, saved views, notifications. | G1; PDPL for employee data. |
| **P2** | AI goal drafting, summarizers, consistency/risk advisory, decision narrative, learning recommendations, retention insight. | PDPL/legal + provider approval; bias/fairness review. |

---

## 10. Acceptance criteria

1. A probation draft created from an accepted offer carries employee, joining date, grade, contract
   type, correct start/end and 30/60/90 review dates — no re-typing.
2. Goals with weights total 100% and are agreed/signed; the 20 legacy criteria still produce the same
   result bands as the legacy parity tests.
3. Submitting without all ratings/comments, or with unsigned roles, fails inline and returns a
   field-path `VALIDATION_ERROR` on direct API call.
4. Extension requires reason + valid new end date; total probation never exceeds the approved limit;
   termination requires reason + notice; direct API bypass is rejected.
5. Checkpoint reviews are auto-created once and flagged overdue by rule; final decision is blocked
   until the 90-day review is complete.
6. Signatures show name/timestamp/file (not static text); acknowledgement is captured if the employee
   comments.
7. Final decision offers draft hand-offs to appraisal and Training Hub; all new labels are bilingual
   and keyboard/RTL accessible; no PII in logs.

---

## 11. Open questions for the owner

1. May we add a data `probationStatus` field, and who may move it to Confirmed/Extended/Terminated?
2. **Exact KSA probation limit and extension rule** to enforce (confirm with legal/HR), including
   whether extension needs employee consent and HRSD notification.
3. Are 30/60/90 reviews mandatory in policy, and who is the evaluator at each checkpoint?
4. Are goals mandatory at the start, who signs them, and can they change mid-probation?
5. Is employee self-assessment/acknowledgement required or optional, and how is a dispute recorded?
6. What are the accepted **termination reasons**, notice periods, and gratuity rules for KSA?
7. Is the signature a checkbox, uploaded file, or approved e-signature provider?
8. Should a "Convert to Permanent / Confirmed" status automatically trigger an appraisal record, or
   only offer a draft hand-off?
9. May we resolve the duplicate `probationForm.js` / `probationModel.js` models as part of this work?

## 12. Implemented minimum — 2026-12-08

The approved first phase adds Probation's own Workflow Manager V2 submit/resubmit integration and
approval history. It retains the current evaluation form, score bands, four stored status values,
record access rules, and existing `HR.PROBATION_EVALUATIONS` permissions. V2 outcomes update the
existing `REQUEST_STATUS`; Returned and Cancelled map to `DRAFT`. No business-table columns,
permissions, employment decisions, checkpoint reviews, or cross-module hand-offs were added.

The module uses `PROBATION_EVALUATION`, the code suggested in Guide 14. The Oracle TEST catalog
could not be reached on 2026-12-08, so the code, published mapping, workflow and level-two approver
remain unverified. The current repository has a shared standard-PAF criteria fallback when a type
has no stored full set; the older TEST comparison reports only Department Managers had a set.
HR must confirm the fallback for all five types, and the owner must confirm the legacy `EPRBF`
bypass and single-engine behavior, before Workflow Manager V2 is switched on. This implementation
does not activate the workflow or write to Oracle.
