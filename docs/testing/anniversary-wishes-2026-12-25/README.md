# Work anniversary pop-up — investigation, fix and verification (25 Dec 2026)

## Confirmed root cause

The TEST database already had the anniversary data, and the backend anniversary query already found it:

- Business date (Asia/Riyadh): **2026-12-25**
- Employee `2172` (`TEST, EMPLOYEE`) `JOINING_DATE` = **2016-12-25** (Riyadh). The existing
  `findEmployeesWithAnniversary` query returned Zaid; the birthday query returned no rows.
- `ANNIV_TODAY` query result before any code change: `[["2172","TEST, EMPLOYEE","2016-12-25T00:00",...]]`.

The failure was in the wishes/celebration API layer, not in the anniversary query:

1. **No API exposed today's work anniversaries.** Only `GET /api/v1/hr/birthday-wishes/today`
   existed, and it called `findEmployeesWithBirthday`. On 25 Dec it returned
   `{"employees":[]}` to Alnawar, so the colleague pop-up had no data and stayed closed.
2. **The pop-up API was birthday-only.** `getTodayBirthdays` only read birthdays and returned no
   `celebrationType` / `anniversaryYears` fields.
3. **Received wishes were hardcoded to `BIRTHDAY`.** `celebrationWish.repository.getReceivedWishes`
   had `AND W.WISH_TYPE = :type` with literal `type: 'BIRTHDAY'`, so anniversary wishes could never
   appear in the real-time poll or the received-wishes modal.
4. **Wish submission was hardcoded to `BIRTHDAY`.** `birthdayWishes/repository.js` hardcoded the
   wish type, the wish email said "Birthday", and there was no self-wish check.
5. **Frontend was birthday-only in several places.** `BirthdayCelebration` called only
   `getTodayBirthdays`; the wish composer, success text, overlay notification ("sent you a birthday
   wish!") and received-wishes modal decorations were birthday text/icons. The daily dismissal key
   (`zrv-birthday-celebration-skipped:<emp>`) was shared by all celebration kinds.
6. **Test override config** existed only for birthdays (`BIRTHDAY_TEST_FORCE_EMPLOYEE_NUMBERS`); no
   anniversary equivalent existed. The TEST anniversary configuration is Zaid's real joining date,
   so no override was needed for this verification.

The header `date` used by the personal dashboard was also switched from browser-local time to the
business timezone (`Asia/Riyadh`) so it matches the backend.

## Affected files

### Backend

| File | Change |
| --- | --- |
| `server/src/modules/hr/employee-services/anniversary/repository.js` | Anniversary query now returns `JOB_TITLE`, `DEPARTMENT`, `GENDER`, ISO `JOINING_DATE`; added test-only `findEmployeesByNumbers`. |
| `server/src/modules/hr/employee-services/birthday/repository.js` | Birthday rows include `GENDER` for pronoun-aware copy. |
| `server/src/modules/hr/employee-services/shared/celebrationWish.repository.js` | `getReceivedWishes(connection, empNo, type?)` filters by type only when supplied (no hardcoded `BIRTHDAY`). |
| `server/src/modules/hr/employee-services/birthday-wishes/repository.js` | Wish type is parameterised; added employee avatar lookup (`XX_ZRV_USER_PROFILE_IMAGES`) and received-wishes wrapper. |
| `server/src/modules/hr/employee-services/birthday-wishes/wishEmail.js` | Email subject/text/HTML use "Birthday" or "Work Anniversary" from the wish type. |
| `server/src/modules/hr/employee-services/birthday-wishes/birthdayWishes.service.js` | Added `getTodayAnniversaries`, `getTodayCelebrations`, typed `sendWish` (self-wish block, per-type duplicate check, type stored), typed `getReceivedWishes`, `getEmployeeAvatar`, dynamic years/pronouns, `ANNIVERSARY_TEST_FORCE_EMPLOYEE_NUMBERS` (non-production only), DB errors are logged and rethrown instead of being converted to `[]`. |
| `server/src/modules/hr/employee-services/birthday-wishes/birthdayWishes.routes.js` | New `GET /today-anniversaries`, `GET /today-celebrations`, `GET /avatar/:employeeNumber`; `/send` accepts `celebrationType` + `recipientEmployeeNumber`; `/received-wishes` accepts `type`. Existing `/today` is unchanged. |

### Frontend

| File | Change |
| --- | --- |
| `client/src/features/hr/employee-services/birthday-wishes/birthdayWishesService.js` | Added `getTodayAnniversaries`, `getTodayCelebrations`, `celebrationType` on `sendWish`, `type` on `getReceivedWishes`. |
| `client/src/features/dashboard/components/BirthdayCelebration.jsx` | Loads both birthday and anniversary colleagues; anniversary artwork (golden medal, ribbons, fireworks), dynamic ordinal years, "TODAY AT ZAMIL PLASTIC" kicker, "Send Anniversary Wish" button, anniversary wish composer/success copy, kind-aware dismissal keys, sends the correct type. |
| `client/src/features/dashboard/components/WishCelebrationOverlay.jsx` | Notification reads "work anniversary wish" or "birthday wish" from `wishType`. |
| `client/src/features/dashboard/components/ReceivedWishesModal.jsx` | Anniversary heading (already present) now paired with medal icon, golden anniversary cards/decor, and type badges on combined days. |
| `client/src/features/dashboard/components/HomeView.jsx` | Riyadh business date, anniversary/birthday wish-type filter for initial load + 3 s polling, preview seeds carry `wishType`. |
| `client/src/styles/birthday-celebration.css` | Anniversary medal/ribbon/tenure styles (incl. mobile + dark mode). |
| `client/src/styles/received-wishes-modal.css` | Anniversary header/card/decor styles. |

### Tests

| File | Change |
| --- | --- |
| `server/tests/celebration-wishes.test.js` | New unit tests: type normalisation, completed-years calculation, anniversary detection/exclusion, typed wishes, duplicate and self-wish rejection, received-wishes filtering. |
| `docs/testing/anniversary-wishes-2026-12-25/*` | This report, screenshots, GIF, E2E JSON, API capture, no-replay check. |

## API before and after

Full captured payloads: `api-before-after.json`.

| Request (as Alnawar, employee 2493) | Before | After |
| --- | --- | --- |
| `GET /hr/birthday-wishes/today?exclude=2493` | `200 {"employees":[]}` | unchanged (still birthday-only; `200 {"employees":[]}`) |
| `GET /hr/birthday-wishes/today-celebrations?exclude=2493` | route did not exist | `200` with Zaid: `employeeNumber "2172"`, `fullName "TEST, EMPLOYEE"`, `jobTitle "IT supervisor"`, `department "IT Department"`, `celebrationType "WORK_ANNIVERSARY"`, `joiningDate "2016-12-25"`, `anniversaryYears 10`, `pronoun "his"`, `objectPronoun "him"`, `avatarUrl "/api/v1/hr/birthday-wishes/avatar/2172"` |
| `GET /hr/birthday-wishes/received-wishes?empNo=2172` | hardcoded `WISH_TYPE='BIRTHDAY'`, anniversary wish never returned | with `type=WORK_ANNIVERSARY` returns the anniversary wish (`wishType "WORK_ANNIVERSARY"`, sender `Al Qallaf, Alnawar`, original message, timestamp); with `type=BIRTHDAY` still returns only the old birthday wish |
| `POST /hr/birthday-wishes/send` duplicate anniversary | not applicable (type hardcoded birthday) | `400 {"success":false,"error":"Duplicate anniversary wish already sent today"}` |
| `POST /hr/birthday-wishes/send` self wish | was allowed | `400 {"success":false,"error":"You cannot send a wish to yourself"}` |

Before the fix the only existing pop-up API was `/today` and it returned `employees: []` for Alnawar
on 25 Dec because it only reads `DATE_OF_BIRTH`; Zaid's joining date was never queried by any API.

## Fix summary

- Anniversary detection now follows the same flow as birthdays: DB → anniversary repository →
  service → protected route → client service → colleague pop-up / wishes modal.
- Birthdays and anniversaries share the generic wish table with `WISH_TYPE`, are queried and stored
  independently, and keep separate duplicate prevention. Birthday APIs, pop-up and wish submission
  keep their existing behaviour and types.
- The personal dashboard and received-wishes flow use the same Riyadh business date and only request
  the relevant wish type(s); a combined birthday + anniversary day requests both.
- Real-time celebration reuses the existing 3 s poll + `WishCelebrationOverlay` (petals, golden
  confetti, stars, fireworks, particles); previously received wishes are seeded into the `seen` set
  on first load, so they do not replay (verified in `no-replay-check.json`).

## Verification evidence

### Automated checks

- Server unit tests: `cd server && node --import ./tests/setup.js --test tests/celebration-wishes.test.js tests/anniversary-service.test.js tests/birthday-service.test.js` → **34 passed, 0 failed**.
- Server ESLint on changed files → **pass**.
- Client ESLint on changed files → **pass**.
- Client production build: `cd client && npm run build` → **pass** (built in ~3 s, manifest 257 files).
- Client icon subset test: `node --test tests/iconSubset.test.mjs` → **pass**.

### Two-session browser verification (TEST environment)

Two independent headless Chrome profiles with separate authenticated sessions were used against the
TEST database and local dev app (`localhost:7382`, API proxied to `127.0.0.1:7381`):

- **Session A — Zaid (`2172`)**: `http://localhost:7382/dashboard`
  - Personal dashboard: `Happy 10th work anniversary, ZAID.`, banner `10 YEARS / TODAY AT ZAMIL PLASTIC / 10th work anniversary for ZAID`, `birthday-celebration-mode`, medal present, cake absent.
  - Also observed the existing colleague birthday pop-up for Alnawar (Alnawar's birthday is 25 Dec in TEST) — confirms the birthday pop-up path still works. It was dismissed before the real-time capture.
  - Session A stayed open, never refreshed.
- **Session B — Alnawar (`2493`)**: `http://localhost:7382/dashboard`
  - Anniversary pop-up appeared automatically: `TODAY AT ZAMIL PLASTIC`, `TEST, EMPLOYEE`, `IT supervisor`, `IT Department`, `10 YEARS OF SERVICE`, `Today is Zaid's 10th Work Anniversary!`, `Let's congratulate him on completing 10 wonderful years at Zamil Plastic.`, golden medal + 2 ribbons, no cake, buttons `Skip` / `Send Anniversary Wish`.
  - Wish composer: `ANNIVERSARY WISH`, `Send an Anniversary Wish`, prefilled greeting `Happy 10th Work Anniversary, Zaid! ...`; custom message was typed and sent.
  - Success screen: `Wish Sent! / Your anniversary wish for Zaid has been sent. / Done`.
- **Real-time result on Session A (no refresh)**:
  - Overlay notice: `Al Qallaf, Alnawar sent you a work anniversary wish!` + the exact message.
  - Elements present: 20 petals, 24 confetti, 12 stars, 4 fireworks, 18 particles.
  - Computed animations: `wish-petal-fall`, `wish-confetti-fall`, `wish-firework-burst`, `wish-particle-float`.
  - Effect stage rect `{x:579, y:430, w:202, h:187}` inside hero `{x:100, y:214, w:1319, h:756}` (blank space between greeting and HR Forms Workspace).
  - `View team wishes (1)` count updated; modal opened with heading `Work Anniversary Wishes`, `FOR TEST, EMPLOYEE`, `You received 1 wish`, card `AL QALLAF, ALNAWAR` with original message/time, anniversary class + medal icons.
  - Timing measured: POST `/send` response 6.9 s (SMTP delivery in TEST, email is sent before the wish is saved), overlay appeared 9.8 s after the send click (includes the next 3 s poll). No page refresh was used.
- **No replay on reload**: `no-replay-check.json` — page reloaded with the existing wish, waited through several polls: heading still anniversary, button `View team wishes (1)`, `overlayPresent: false`.
- **Regression scenarios** (`e2e-results.json`):
  - Normal dashboard (neutral employee 1190): no celebration header/banner/hero, empty `bodyClass`, normal dashboard present. (The colleague celebration pop-up can still appear for everyone because today has a birthday and an anniversary; that is expected.)
  - Birthday only (`?birthdayPreview=birthday`): birthday banner, cake present, medal absent, no colleague pop-up.
  - Work anniversary only (Zaid's real session): anniversary banner, medal present, cake absent.
  - Combined (`?birthdayPreview=personal`): `Birthday & 3rd work anniversary`, cake and medal both present.
  - Alnawar's own personal birthday dashboard (`alnawar-birthday-dashboard.png`) rendered with birthday banner and class.
- Console errors in both sessions: none.

### Artifacts

- `colleague-anniversary-popup.png` — working colleague anniversary pop-up (Session B).
- `anniversary-wish-composer.png` — anniversary wish form.
- `anniversary-wish-sent.png` — successful wish submission screen.
- `zaid-personal-anniversary-dashboard.png` — Session A personal anniversary dashboard.
- `zaid-real-time-anniversary-celebration.png` — petals/confetti/fireworks/particles + sender notification.
- `real-time-anniversary-wish.gif` — screen recording of the real-time celebration arriving on Session A.
- `received-anniversary-wishes-modal.png` — Work Anniversary Wishes modal.
- `alnawar-birthday-dashboard.png`, `regression-birthday-only.png`, `regression-combined.png`, `regression-normal-dashboard.png` — regression views.
- `e2e-results.json`, `api-before-after.json`, `no-replay-check.json` — raw measurements/responses.

## Notes and limits

- **Dynamic years:** Zaid's TEST joining date is 25 Dec 2016, so his completed years on 25 Dec 2026 are **10**, not 3. The UI shows "10th" / "10 Years of Service" from the database; no year or employee detail is hardcoded.
- **Profile photograph:** the pop-up and modal render `avatarUrl` from the new authenticated endpoint `/api/v1/hr/birthday-wishes/avatar/:employeeNumber`, which serves the employee's uploaded profile image. In TEST, Zaid has no uploaded profile image, so the approved fallback avatar is shown. When a photo exists it is displayed automatically.
- **Test data:** one anniversary wish row (wish id 15, sender 2493, recipient 2172, type `WORK_ANNIVERSARY`) was saved in the TEST wish table by the verification run. It is TEST data only; no production data was touched. The three temporary TEST sessions created for the browser verification were deleted after the run.
- **No commit/push/deploy** was performed. Changes are in the working tree only.

## Steps to reproduce

1. Start the server (`cd server && npm start`) and client (`cd client && npm run dev:web`) against the TEST database with `NODE_ENV=test`, `APP_ENV=development` (business timezone `Asia/Riyadh`).
2. Sign in as `zaid.sayyed` (employee 2172) in browser A. Open `/dashboard` and keep it open: the personal anniversary dashboard shows today's actual completed years.
3. Sign in as Al Qallaf, Alnawar (employee 2493) in an independent browser B. Open `/dashboard`.
4. Confirm the colleague work anniversary pop-up appears automatically with Zaid's photo/fallback, name, designation, department, completed years, greeting, golden medal/ribbons/fireworks and `Send Anniversary Wish` / `Skip`.
5. Click `Send Anniversary Wish`, edit the message, click `Send Wish`, confirm the success screen.
6. Without refreshing browser A, confirm within a few seconds (plus SMTP send time): petals, golden confetti, fireworks, particles, `Alnawar sent you a work anniversary wish!`, and `View team wishes (1)`.
7. Open `View team wishes`: heading `Work Anniversary Wishes`, count `1`, sender `AL QALLAF, ALNAWAR`, the exact message and timestamp, anniversary decorations.
8. Reload browser A: the overlay must not replay.
9. Repeat step 2 with `?birthdayPreview=birthday`, `?birthdayPreview=personal` and a neutral employee to check the four regression scenarios.
10. To delete the verification wish afterwards (TEST only): `DELETE FROM XX_ZRV_EMP_CELEBRATION_WISHES WHERE WISH_ID = 15;` (adjust id if re-run).
