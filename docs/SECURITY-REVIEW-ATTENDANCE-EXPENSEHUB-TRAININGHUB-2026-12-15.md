# Security Review: Attendance, ExpenseHub and TrainingHub

**Review date:** 15 December 2026

**Scope:** Source-level review of the three applications on `fix/security-audit-findings`, including the current working-tree changes. No secrets, `.env` files, wallets, backups or storage contents were inspected.

## Executive summary

The review found no confirmed production authentication bypass in the normal application flows. ExpenseHub and TrainingHub use backend authorization checks, and all three apps use bounded JSON parsing, Helmet, same-origin APIs and cookie-based sessions.

ExpenseHub's development mail viewer remains available in non-production for the owner's configured test email workflow. Production now requires SMTP delivery and an HTTPS base URL, and the dev routes remain disabled there. TrainingHub's quick-login lookup is disabled in the LAN test profile. Attendance still intentionally grants every authenticated user the same access, including write and processing endpoints. CSV formula neutralization and receipt no-store caching are included in this branch's security fixes.

## Findings

### SEC-01 — ExpenseHub development mail can expose password reset links

**Severity:** High, conditional on the Test/LAN profile and an outstanding outbox message

**Status:** Accepted for the non-production test workflow; production controls added

`DEV_QUICK_LOGIN` defaults to `true` outside production, and the owner wants the mail viewer available for their non-production test workflow. The API binds to `0.0.0.0` when `APP_ENV=test`; `GET /dev/mail` has no authentication guard and can render reset links from the local outbox. This exposure is accepted for the owner's configured test use. Production protection is enforced separately: quick-login/dev routes are omitted, SMTP is mandatory, and reset links must use an HTTPS `APP_BASE_URL`.

- Evidence: [config defaults](../expensehub/apps/api/src/config.ts#L75), [test listener binding](../expensehub/apps/api/src/config.ts#L257), [production mail and HTTPS guards](../expensehub/apps/api/src/config.ts#L119), [development route mount](../expensehub/apps/api/src/app.ts#L97), [unguarded mail route](../expensehub/apps/api/src/modules/dev/routes.ts#L42), [password link rendering](../expensehub/apps/api/src/modules/notifications/templates.ts#L64).
- **Production controls:** `devQuickLogin` remains false in production; startup rejects outbox transport and non-HTTPS reset-link bases. SMTP sends to the employee's registered email resolved from their person number, requires TLS, and removes the one-time link from the outbox payload after successful delivery.
- **Verify:** Confirmed by config, auth-service and dispatcher code review; no production email was sent.
- **False-positive note:** Risk is lower if the outbox contains only synthetic users and no live reset links. The route is still unauthenticated in the LAN profile.

### SEC-02 — TrainingHub quick-login lookup can enumerate employee details

**Severity:** Medium, conditional on `APP_ENV=test` and quick login enabled

**Status:** Fixed in the current working tree; checks pending

Before this fix, `DEV_QUICK_LOGIN` defaulted to `true`. In the documented Test/LAN profile the API binds to `0.0.0.0`. Before session middleware is installed, the public `GET /auth/quick-list?q=...` route searches the active employee directory and returns person number, name, job and role hint. If TrainingHub is connected to Oracle/Fusion employee data, a LAN user could enumerate real employee details without signing in. The configuration now disables quick login in the LAN test profile.

- Evidence: [quick-login default and production-only guard](../traininghub/apps/api/src/config.ts#L52), [test listener binding](../traininghub/apps/api/src/config.ts#L176), [public quick-list route and returned fields](../traininghub/apps/api/src/routes.ts#L78), [session middleware is installed later](../traininghub/apps/api/src/routes.ts#L144), [Test/LAN setup instructions](traininghub/README.md#L27).
- **Fix applied:** Quick login is forced off when `APP_ENV=test`, so the public lookup cannot enumerate employee details from the LAN profile.
- **Verify:** Confirmed by config and route wiring review; runtime route test not run.
- **False-positive note:** If the profile contains only synthetic people, direct PII exposure is reduced; the route remains an unauthenticated identity-discovery endpoint.

### SEC-03 — Attendance grants all signed-in users the same write and processing access

**Severity:** Medium, accepted parity constraint pending owner decision

**Status:** Open; permission model not defined

Attendance write and processing routes check only for an authenticated session. For example, any signed-in employee can reach shift writes and attendance processing. The repository explicitly requires preserving CI3's no-role access model, so adding roles without a defined permission map would change legacy behavior and invent authorization rules.

- Evidence: [shift write route](../attendance/apps/api/src/modules/shifts/routes.ts#L90), [processing route](../attendance/apps/api/src/modules/processing/routes.ts#L30), [authentication-only guard](../attendance/apps/api/src/auth/middleware.ts#L62), [documented no-role parity requirement](attendance/README.md#L258).
- **Recommended action:** Owner to confirm whether this access is acceptable for the deployed audience or provide an authorization map. Do not add guessed role checks.
- **False-positive note:** This is intentional parity with CI3, not an implementation deviation from the current Attendance requirements.

### SEC-04 — Formula-leading values in CSV exports

**Severity:** Medium

**Status:** Fixed in the current working tree; regression tests not run

Attendance and TrainingHub exported user-controlled values without neutralizing spreadsheet formula prefixes. Both helpers now prefix values beginning with `=`, `+`, `-`, `@`, tab, carriage return or newline. ExpenseHub already had equivalent protection.

- Changed: [Attendance CSV helper](../attendance/apps/api/src/lib/csv.ts#L13), [TrainingHub CSV export](../traininghub/apps/web/src/lib/report-export.ts#L12).
- **Verification:** Prettier and `git diff --check` passed. Automated tests were not run.

### SEC-05 — Receipt downloads could remain in browser cache

**Severity:** Medium

**Status:** Fixed in the current working tree; regression tests not run

ExpenseHub receipt responses previously allowed private browser caching for one hour. The response now uses `Cache-Control: private, no-store`.

- Changed: [ExpenseHub receipt response](../expensehub/apps/api/src/modules/receipts/routes.ts#L47).
- **Verification:** ExpenseHub lint, typecheck, and build passed. Automated tests were not run.

## Architecture and control observations

- **ExpenseHub:** Authorization is enforced in backend capability and row-level checks. Production config requires Oracle, live Fusion, SMTP and an HTTPS app base URL; development routes are omitted in production. The dev mail viewer remains available in non-production per the owner's test requirement.
- **TrainingHub:** Role checks are implemented in domain operations, and local login has rate limiting and account lockout. Production config disables quick login, and it is now also disabled in the Test/LAN profile.
- **Attendance:** Zamil SSO is validated server-side, sessions are bounded, and unsafe methods require the app header. The no-role parity rule means authenticated users can reach management and processing operations.
- **Shared architecture:** These are separate app workspaces with separate auth/session and data implementations. That supports their independent release boundaries, but security changes to SSO, sessions and exports need per-app review to avoid drift.
- **Input/output:** Express apps use Helmet and JSON body limits. The inspected print-report HTML paths escape inserted values. I found no `dangerouslySetInnerHTML` use in the reviewed app frontends.

## Verification and limitations

- **Passed:** `git diff --check`; Prettier check on changed source and documentation files; ExpenseHub lint and typecheck; TrainingHub typecheck; ExpenseHub and TrainingHub production builds.
- **Not run:** Automated tests.
- **Could not run:** Attendance lint, typecheck and build because its local ESLint, TypeScript and Vite executables are missing.
- This was a source-level review, not a penetration test or a review of deployed proxy, hosting or Oracle configurations. No live employee data or credentials were accessed.
