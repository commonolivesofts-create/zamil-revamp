# 04 — Orientation Training / New Hire Training (Form 1101) — Improvement Proposal

> Proposal only. Read [`00-cross-cutting.md`](00-cross-cutting.md) first.
> Feature folder: `client/src/features/hr-recruitment/orientation/` ·
> Backend: `server/src/modules/hr/orientation-trainings/` ·
> Tables (two variants, Y=Shared Services / N=Production): `XXZP_NEW_HIRETRAINING_SS_HDR_T`,
> `XXZP_NEW_HIRETRAIN_SS_LINE_T`, `XXZP_NEW_HIRETRAIN_PROD_HDR_T`,
> `XXZP_NEW_HIRETRA_PROD_LINES_T`, `XXZP_NHT_MASTER_FLAG` ·
> Spec: `docs/specs/README_orientation_training_form.md`.

---

## 1. As-is (today)

| Capability | Present? | Notes |
|---|---|---|
| Employee picker + flag resolution (Y/N) + header dates + N training lines | ✅ | Variant routing via master flag; two-pass reference `ATTRIBUTE5`. |
| Default session lists by employee type (Supervisor/Manager/Employee/plant) | ✅ | Static `SKILLS_BY_TYPE` data — already a mini template engine. |
| Per-line department head, from/to date, from/to time, remarks, computed days/hours | ✅ | |
| Live validation | ✅ | paired dates/times, `timeTo > timeFrom`, no overlaps, line within range, byte limits, Arabic digits — strong already. |
| Single-line delete, report page, employee/manager/skills lookups | ✅ | |
| Workflow (NHTF) | ❌ | Explicitly out of scope; status written only as `'Draft'`. |
| **Completion tracking & sign-off** | ❌ | Sessions are planned, never marked complete or acknowledged. |
| **Checklist of documents/equipment/access** | ❌ | No onboarding checklist beyond training sessions. |
| **Attachments / materials / certificate** | ❌ | No evidence a session happened. |
| **Feedback / attendance / trainer** | ❌ | No trainer field per line, no rating, no attendance. |
| Link to offer / probation / employee master | ❌ | Employee is picked manually; plans start from scratch. |
| Mode (in-person/online/hybrid), language, location/room | ❌ | Only times and dates. |

**Current fields:** `employee` (→`empNo`), `flag`, `fromOrient`→from date, read-only `toOrient`,
prefilled division/name/personId/position/empType, `reference` (`ATTRIBUTE5`); lines:
`department`, `departmentHead`, `fromDate`, `toDate`, `timeFrom`, `timeTo`, `remarks`, computed
`orientationDays` and `orientationPeriod`.

---

## 2. Gaps / problems

1. **It records a plan, not an outcome.** No way to see which sessions were completed, who attended,
   or whether the new hire signed off — so "orientation done" is an assumption.
2. **No onboarding checklist.** IT access, safety induction, PPE, badge, bank/GOSI/WPS forms and
   national address are routine KSA onboarding steps but live outside the system.
3. **No evidence.** No training material, attendance sheet or completion certificate attached.
4. **No trainer/owner per line.** `departmentHead` is a manager, not necessarily the person who
   delivered the session; no accountability or feedback loop.
5. **Template engine is too static.** The four hardcoded lists ignore role, location and the new
   hire's actual job/JD from the offer.
6. **No connection to offer or probation.** Joining date and BU are re-entered; probation has no
   proof that orientation completed.
7. **Scheduling gaps.** No mode/location/link, language (AR/EN), KSA holiday awareness, or conflict
   check with other new hires/rooms (the existing time-overlap check is per plan only).
8. **Status is only `'Draft'`** — no "Planned / In Progress / Completed / Overdue" view for HR.

---

## 3. Proposed new fields

> **Status + checklist + sign-off need G1.** Reuse existing line columns where possible; new
> repeating groups need a child table.

| Field (camelCase) | Label EN / AR | Type & values | Req. | Storage | Validation / notes |
|---|---|---|---|---|---|
| `hiringCaseId`, `offerId` | Hiring case / offer refs | refs | auto | NEW | From offer acceptance hand-off. |
| `planTemplateId` / `planType` | Plan template / قالب الخطة | `Role-based`, `Manager`, `Supervisor`, `Employee`, `Plant`, `Custom` | ✅ | NEW | Replaces hardcoded list with a versioned template (G1). |
| `orientationStatus` | Status / الحالة | `Planned`, `In Progress`, `Completed`, `Overdue`, `Cancelled` | ✅ (data field) | NEW `STATUS` (owner decision) | Derived from checklist + line completion where possible. |
| `mode` | Mode / النمط | `In-person`, `Online`, `Hybrid` | ✅ | NEW | Online lines require link; in-person require room/location. |
| `language` | Language / اللغة | `Arabic`, `English`, `Both` | ⚙️ | NEW | Bilingual delivery tracking. |
| `location` / `meetingLink` | Location / link | text | conditional | NEW | Per line or header. |
| `employeeAcknowledgement` | New-hire acknowledgement / إقرار الموظف | `{acknowledgedAt, signatureFileId, name}` | ⚙️ | NEW child | Evidence the plan was explained. |
| `checklist[]` | Onboarding checklist / قائمة الاستلام | rows `{code, labelEn/Ar, required, owner, status: Pending/Done/NA, dueDate, evidenceFileId, completedAt}` | ✅ (≥1) | child table (G1) | Codes: ID/Iqama copy, national address, bank details, GOSI form, WPS confirmation, badge, IT accounts, email, PPE, safety induction, policy handbook, contract copy. |
| `lines[].sessionStatus` | Session status / حالة الجلسة | `Planned`, `Completed`, `Cancelled` | ✅ | NEW line column | Per-line completion. |
| `lines[].trainerEmployeeId` | Trainer / المدرب | employee picker | ✅ | NEW line column | Accountable deliverer. |
| `lines[].attendance` | Attendance / الحضور | `Present`, `Absent`, `Remote` | ⚙️ | NEW line column | Feeds completion certificate. |
| `lines[].feedbackScore` | Feedback / التقييم | 1–5 + comment | ⚙️ | NEW line column | Quality of induction. |
| `lines[].materials[]` | Materials / مواد التدريب | file refs | ⚙️ | NEW child | Reusable per template. |
| `lines[].dueDate`, `lines[].mandatory` | Due / إلزامي | ISO date, boolean | ✅ | NEW line columns | Mandatory sessions cannot be skipped; overdue rule. |
| `totalPlannedHours`, `completedHours` | Hours / الساعات | derived | — | derived | Progress bar %. |
| `completionPct` | Completion % / نسبة الإنجاز | derived | — | derived | Feeds probation hand-off. |
| `certificateFileId` | Completion certificate / شهادة الإتمام | file ref | ⚙️ | NEW | Generated when 100% + acknowledgement. |
| `startDate` (employee joining) | Joining date / تاريخ المباشرة | ISO date | auto from offer | existing `STARTING_DATE` | Prefill from offer; drives due dates. |
| `notes` / `hrComment` | Notes / ملاحظات | text ≤1000 bytes | ⚙️ | NEW | Existing remark primitive. |

⚙️ = P1/P2. Keep the two-variant (Y/N) table routing and `XXZP_NHT_MASTER_FLAG` unchanged.

---

## 4. Live validation & error prevention

| Rule | When | Client | Server | Message |
|---|---|---|---|---|
| Employee must be a **new/joining hire** (joining within N days) | on employee pick | soft warning if not | soft check | "This employee is not within the new-hire window — continue anyway?" |
| `toOrient ≥ fromOrient`; lines within header range; paired dates/times; `timeTo > timeFrom`; no overlaps | live | **already implemented** | already implemented | existing messages |
| `mode = Online → meetingLink`; `In-person → location` | on mode change | conditional, clear hidden | Joi `.when()` | "Add the meeting link for an online session." |
| `mandatory` session has `trainerEmployeeId` + `dueDate` | on line edit | inline error on line | Joi per-line | "Mandatory sessions need a trainer and due date." |
| `sessionStatus = Completed` requires `attendance = Present/Remote` and (optional) evidence | on status change | conditional | Joi `.when()` | "Record attendance before completing the session." |
| Checklist required items cannot be `NA` without reason | on checklist change | inline + reason field appears | Joi condition | "Give a reason for marking this item N/A." |
| `employeeAcknowledgement` signed before `orientationStatus = Completed` | on completion | block + explain | Joi/service check | "New-hire acknowledgement is required to complete the plan." |
| Line remark byte limit (1000), all text byte limits | live | existing counters | `dbText(max)` | existing messages |
| Scheduling conflict with another plan for same trainer/time | debounced | soft warning | query returns conflicts | "Trainer Ali has another session at this time." |
| KSA weekend/public holiday for dates | on date change | amber hint (not hard block) | optional check | "This date is Friday — confirm with HR policy." |

**No-surprise submit:** a "Plan readiness" panel shows mandatory sessions without trainers,
checklist items pending, and acknowledgement status; focus first invalid line. Server errors map back
to the exact row via existing field-path contracts (`lines.1.timeFrom`).

---

## 5. UI/UX upgrade

1. **Plan workspace** with a progress header: completion %, mandatory sessions done, checklist done,
   acknowledgement signed, status pill.
2. **Template picker** at start: "Manager / Supervisor / Employee / Plant" previews the session list
   (replacing the hardcoded but keeping those lists as defaults) — user can add/remove/reorder lines.
3. **Checklist board** (To do / Done / N/A) with owner, due date, evidence upload, and one-click "mark done"
   — separate from training sessions but on the same page.
4. **Session cards** per line: trainer avatar, date/time, mode badge, AR/EN name, attendance, feedback,
   materials link, status toggle. Existing overlap validation stays and highlights the conflicting row.
5. **Timeline & calendar view** of sessions across the orientation period with KSA weekend shading.
6. **Acknowledgement & certificate panel**: new-hire signature, auto-generated certificate once 100%
   complete and acknowledged.
7. **Hand-off cards** on completion: "Start probation evaluation (pre-filled)" and "Attach completion
   evidence to Hiring Case".
8. **List/report**: add `completionPct`, status, mode, template, overdue count; saved views
   ("Overdue sessions", "Acknowledgement missing"); bulk export.
9. **Accessibility/RTL**: bilingual labels, focus first invalid line, `aria-live` readiness, keyboard
   session navigation.

---

## 6. Connections to other modules

| Connect to | Direction & data | Trigger | Touchpoint | Notes |
|---|---|---|---|---|
| **Employment Offer (1062)** | IN employee no., joining date, BU, grade, contract/probation clause, `hiringCaseId` | "Create orientation plan" after acceptance (new hand-off) | **none today** | Draft only; prefill header + sessions. |
| **Employee master** | IN employee details (already), managers for line heads, trainer lookup | picker | existing lookups §8.2–8.4 | New trainer column uses same lookup. |
| **Probation (1064)** | OUT `completionPct`, mandatory sessions, acknowledgement, certificate | On completion / "Start probation" | **none today** | Completion evidence on probation record. |
| **Document store** | Training materials, attendance sheets, signed acknowledgement, certificate | upload | `xxzp_all_attachments` convention or new table (G1) | Virus scan + versioning. |
| **Training Hub / Talent management** | OUT skill gaps / feedback; IN recommended follow-up courses | on completion / low feedback | `traininghub/`, `hr-talent-management` | Advisory; no auto-enrol. |
| **Dashboard / reports** | OUT status, completion %, overdue count, avg feedback | batched counts | `dashboardModel.js` | New KPI: onboarding completion rate. |
| **Notifications** | Session due, checklist overdue, acknowledgement missing, plan completed | rules / time | in-app centre | No email until approved. |
| **Document/checklist owners** (IT, safety, HR) | checklist assignment | on plan creation | in-app notifications | Owner identity from employee master. |

---

## 7. Automation — Phase A (without AI)

1. **Offer → plan draft:** on acceptance hand-off, create a draft with employee, joining date, BU,
   grade, reference and a role-based session list; never auto-commit.
2. **Template expansion:** replace hardcoded lists with a versioned template (stored with the plan)
   so old plans remain reproducible; keep legacy lists as the default content.
3. **Auto due dates:** sessions and checklist items scheduled from `startDate` using the approved
   day offsets and KSA weekend rules.
4. **Auto-computed fields:** orientation days/hours, `completionPct`, completed hours, progress bar —
   all server-derived.
5. **Overdue & reminder rules:** session due, checklist overdue, acknowledgement missing → in-app
   notifications to owner and HR; status flips to `Overdue` after owner approval of the status field.
6. **Conflict check:** same trainer or room overlapping sessions across plans → warning; existing
   per-plan overlap rule unchanged.
7. **Certificate generation:** when 100% complete + acknowledged, generate a certificate file and
   attach it to the Hiring Case (idempotent by `{planId, version}`).
8. **Hand-off to probation:** one-click draft pre-filled with completion evidence and joining date.

---

## 8. Automation — Phase B (with AI, assistive)

| Capability | Input | Output | Human approval | Guardrail |
|---|---|---|---|---|
| Plan generator | JD + grade + role + location | tailored session list + checklist with due dates | HR reviews/adjusts | Template version stored; no auto-commit. |
| Material summarizer | Policy docs / handbooks | short bilingual session summaries | HR reviews | Legal wording under HR control. |
| Feedback summarizer | Per-session feedback comments | AR/EN themes and low-scoring areas | HR reviews | No automatic rating; labelled as AI. |
| Missing-mandatory detector | Template vs plan | "Safety induction and IT access missing" | HR decides | Rules engine is authority; AI explains. |
| Schedule optimizer | Trainers, rooms, dates, KSA holidays | suggested non-conflicting slots | Coordinator accepts | Human confirms all slots. |
| Translation | AR session names → EN and vice versa | bilingual labels | HR reviews | Keep approved glossary. |
| Skill-gap → learning | Feedback + probation goals | recommended courses from Training Hub | Employee/manager accepts | Explainable; no auto-enrol. |

---

## 9. Delivery plan & priorities

| Priority | Items | Gates |
|---|---|---|
| **P0 (do first)** | `planTemplateId`; `mode`; per-line `sessionStatus` + `trainerEmployeeId` + `dueDate` + `mandatory`; checklist child table; acknowledgement; status field (owner decision); offer→plan hand-off. | G1 for status/columns/child tables; no workflow. |
| **P1** | Attendance, feedback, materials, certificate, calendar view, conflict check, completion→probation hand-off, saved views, notifications. | G1 for files/child tables; security for certificate generation. |
| **P2** | AI plan generator, summarizers, missing-mandatory detector, schedule optimizer, translation, learning recommendations. | PDPL/legal + provider approval. |

---

## 10. Acceptance criteria

1. A plan created from an accepted offer pre-fills employee, joining date, BU, grade and a versioned
   session list; no data re-typing.
2. Each mandatory session has a trainer and due date; online sessions require a link; completing a
   session requires attendance.
3. The existing overlap/pairing validation still blocks bad dates/times, and the conflicting row is
   focused with an inline message; direct API bypass returns the same field-path error.
4. Checklist required items can be marked Done with evidence or N/A with a reason; acknowledgement
   is required before status can be Completed.
5. `completionPct` and hours match server-computed values after reload; certificate generates once
   (idempotent) at 100% + acknowledgement.
6. Completing the plan offers a one-click probation draft pre-filled with joining date and evidence.
7. All new labels are bilingual; RTL and keyboard-only line editing work; no PII in logs.

---

## 11. Open questions for the owner

1. Is a data `orientationStatus` field approved, and who may move it to Completed?
2. Which **onboarding checklist items** are mandatory in KSA for your operations (ID/Iqama, national
   address, GOSI, WPS, bank, PPE, badge, IT…)?
3. Is **new-hire acknowledgement** a simple checkbox, an uploaded signature, or an e-signature flow?
4. What are the standard **session lists and day offsets** per role/location, and who maintains the template?
5. Should training rooms/trainers be a shared resource with conflict checking across plans?
6. Is generating a **completion certificate** approved (design, wording, signature authority)?
7. Are materials/attendance stored in `xxzp_all_attachments` with a new `FORM_NAME='Orientation'`, or in a new document table?
8. Should a KSA public-holiday calendar be integrated (and from which approved source)?
