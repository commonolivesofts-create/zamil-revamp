# Security Audit Report — Zamil Digitalization (`zamil-revamp`)

**Audit Date:** 2026-12-14  
**Scope:** Backend (`server/`, Node.js >=24, Express 5.3.0, OracleDB) and Frontend (`client/`, React 19.2.8, Vite 8.3.0)  
**Standard:** OWASP Top 10 / ASVS & framework security best practices (Express + React)  
**Mode:** Read-only code and configuration review (no code modified, no secrets exposed, no destructive tests)

---

## Executive Summary

The application demonstrates a **strong security baseline**: authentication uses database-backed 256-bit opaque session tokens (SHA-256 hashed at rest), Argon2id password hashing, encrypted TOTP secrets (`AUTH_MFA_ENCRYPTION_KEY`), `HttpOnly` `__Host-` cookies, memory-only HMAC-derived `X-CSRF-Token` synchronizer tokens, `Origin`/`Referer` + `Sec-Fetch-Site` checks, Joi schema validation, parameterized Oracle SQL binds, `helmet()`, and `pino` log redaction.

However, the audit identified **9 prioritized findings** (2 High, 4 Medium, 3 Low/Operational), clearly distinguishing **Confirmed Vulnerabilities** from **Potential Risks**:

- **High (2):** Missing file content/magic-byte validation across HR document uploaders (plus `.xml` allowed in Business Visa Requests); missing record-level ownership/IDOR checks in several HR letter & Business Visa controllers/services.
- **Medium (4):** `APP_ENV=test` profile disables admin MFA, `Secure` cookies, and enables unauthenticated Swagger UI on `0.0.0.0`; no CSP/clickjacking headers visible for the React SPA shell in repo; in-process-only rate limiting with permissive defaults (`60/min`) and `TRUST_PROXY_HOPS=0` default; `originCheck` allowing requests with no `Origin`/`Referer` on unauthenticated state-changing endpoints.
- **Low / Operational (3):** Validation running before auth/CSRF on 3 auth routes (and 2 minor missing empty-schema guards); `iframe` `srcDoc` using `sandbox="allow-same-origin"` in `TemplateEditor.jsx`; offline `npm audit` gap & local `debug.log` cleanup.

---

## Prioritized Findings

### High Severity

#### [F-01] Missing Magic-Byte Validation and `.xml` Active Content Allowed in HR File Uploads
- **Classification:** Confirmed Vulnerability (for `.xml` allowance & extension-only checks)
- **Severity:** High
- **Affected Files & Lines:**
  - [`businessVisaRequest.service.js`](file:///c:/Users/Olive_School_009/Desktop/Nodejs%20Course/zamil-revamp/server/src/modules/hr/letters/business-visa-request/businessVisaRequest.service.js#L23-L39) (`EXTENSIONS` includes `'xml'`)
  - [`sickLeave.service.js`](file:///c:/Users/Olive_School_009/Desktop/Nodejs%20Course/zamil-revamp/server/src/modules/hr/employee-services/sick-leave/sickLeave.service.js#L83-L124) (`validFiles`)
  - [`requisition.service.js`](file:///c:/Users/Olive_School_009/Desktop/Nodejs%20Course/zamil-revamp/server/src/modules/hr/recruitment/personnel-requisition/requisition.service.js#L799-L812) (`normalizeFiles`)
- **Evidence & Root Cause:**
  - `businessVisaRequest.service.js` line 38 explicitly allows `'xml'` in `EXTENSIONS`, whereas `sickLeave.service.js` (line 100) and `requisition.service.js` (line 801) deliberately exclude `html`/`xml` with the comment: `No html/xml: a stored page could be served back as active content (stored XSS)`.
  - Unlike `profileImage.service.js` (magic-byte checks for PNG/JPEG/WebP) and `employmentOffer.service.js` (lines 437–438 checking `%PDF-`), these three document uploaders only check `file.originalname`'s extension and non-zero size, without inspecting file headers/magic bytes or MIME types.
- **Potential Security Impact:** Attackers can upload arbitrary active content (e.g., HTML/JS/SVG/XML) disguised with an allowed extension such as `.pdf` or `.jpg`, or upload `.xml` directly in Business Visa Requests, creating a Stored XSS or malware-hosting risk if files are ever served inline.
- **Recommended Solution:**
  1. Remove `'xml'` from `EXTENSIONS` in `businessVisaRequest.service.js`.
  2. Add server-side magic-byte / file-signature validation for binary formats (PDF, JPEG, PNG, GIF, ZIP-based Office formats) in a shared upload validator.
  3. Ensure any future file download/preview endpoint sets `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff`.
- **Regression Risks:** Legacy `.xml` uploads in Business Visa Requests (if any business workflow relies on them) would be rejected; non-standard or corrupted PDFs/Office files could fail strict signature checks if not tested against real samples.

---

#### [F-02] Missing Record-Level Ownership / Scoping Checks in HR Letters & Business Visa Request
- **Classification:** Potential Risk (Confirmed missing ownership check; exploitability depends on RBAC role assignment)
- **Severity:** High
- **Affected Files & Lines:**
  - [`salaryCertificateAr.controller.js`](file:///c:/Users/Olive_School_009/Desktop/Nodejs%20Course/zamil-revamp/server/src/modules/hr/letters/salary-certificate/salaryCertificateAr.controller.js#L7-L26) & [`salaryCertificateAr.service.js`](file:///c:/Users/Olive_School_009/Desktop/Nodejs%20Course/zamil-revamp/server/src/modules/hr/letters/salary-certificate/salaryCertificateAr.service.js#L197-L228)
  - [`salaryCertificateEnglish.controller.js`](file:///c:/Users/Olive_School_009/Desktop/Nodejs%20Course/zamil-revamp/server/src/modules/hr/letters/salary-certificate/salaryCertificateEnglish.controller.js#L7-L26)
  - [`touristVisaLetter.controller.js`](file:///c:/Users/Olive_School_009/Desktop/Nodejs%20Course/zamil-revamp/server/src/modules/hr/letters/tourist-visa-letter/touristVisaLetter.controller.js#L7-L26)
  - [`warningLetter.controller.js`](file:///c:/Users/Olive_School_009/Desktop/Nodejs%20Course/zamil-revamp/server/src/modules/hr/letters/warning-letter/warningLetter.controller.js#L7-L21)
  - [`businessVisaRequest.controller.js`](file:///c:/Users/Olive_School_009/Desktop/Nodejs%20Course/zamil-revamp/server/src/modules/hr/letters/business-visa-request/businessVisaRequest.controller.js#L6-L15) & [`businessVisaRequest.service.js`](file:///c:/Users/Olive_School_009/Desktop/Nodejs%20Course/zamil-revamp/server/src/modules/hr/letters/business-visa-request/businessVisaRequest.service.js#L127-L180)
- **Evidence & Root Cause:**
  - Unlike `sickLeave.service.js` (line 311, `await permitted(connection, actor, header, hr)`) and `personalStatusChange.service.js`, these controllers do not pass `req.auth` to `list`, `read`/`get`, `remove`, `print`, `addDocument`, or `removeDocument` (and `businessVisaRequest.service.js` only uses `actor` for `updatedBy`). Access is gated solely by route-level `authorize(RESOURCE, action)`.
- **Potential Security Impact:** If general employees are granted `VIEW`, `UPDATE`, or `DELETE` on any of these resources (e.g., to request/print their own salary certificates or visa requests), any authenticated user with that permission can enumerate, view, print, modify, or delete **other employees'** sensitive records (salaries, allowances, national ID/passport numbers, warning letters, and visa documents) via IDOR.
- **Recommended Solution:** Pass `req.auth` to all service methods and enforce record-level ownership (matching `actor.employeeNumber` / `createdBy`), with an explicit HR-wide permission override (similar to `SICK_LEAVE_HR_RESOURCE_KEY`) for HR administrators.
- **Regression Risks:** HR administrators who legitimately manage all employees' letters must hold the HR-wide permission; otherwise their cross-employee reads/prints/edits will return `403 FORBIDDEN`.

---

### Medium Severity

#### [F-03] `APP_ENV=test` Profile Disables Admin MFA, Disables `Secure` Cookies, Enables Swagger UI, and Binds `0.0.0.0`
- **Classification:** Potential Risk (Configuration / Deployment Hazard)
- **Severity:** Medium
- **Affected Files & Lines:**
  - [`config/index.js`](file:///c:/Users/Olive_School_009/Desktop/Nodejs%20Course/zamil-revamp/server/src/config/index.js#L396-L406) (`isSharedTest` overrides)
  - [`config/index.js`](file:///c:/Users/Olive_School_009/Desktop/Nodejs%20Course/zamil-revamp/server/src/config/index.js#L107-L116) (`API_DOCS_ENABLED`)
  - [`app.js`](file:///c:/Users/Olive_School_009/Desktop/Nodejs%20Course/zamil-revamp/server/src/app.js#L44)
- **Evidence & Root Cause:**
  - When `APP_ENV=test`, `loadConfig` automatically sets `HTTP_HOST: '0.0.0.0'`, `AUTH_COOKIE_SECURE: false`, `AUTH_ADMIN_MFA_REQUIRED: env.AUTH_ADMIN_MFA_REQUIRED ?? false`, and allows `API_DOCS_ENABLED` to default to `true` (exposing `/api/docs` and `/api/openapi.json` without authentication).
- **Potential Security Impact:** If a shared or internet-reachable environment is accidentally started with `APP_ENV=test`, it exposes the server on all interfaces without administrator MFA, without `Secure` cookie flags, and with unauthenticated OpenAPI/Swagger documentation.
- **Recommended Solution:** Require explicit `AUTH_ADMIN_MFA_REQUIRED=false` in `.env` rather than defaulting to `false` under `APP_ENV=test`, and disable or authenticate `/api/docs` on non-loopback listeners.
- **Regression Risks:** Shared test servers that rely on `APP_ENV=test` without MFA will need `AUTH_ADMIN_MFA_REQUIRED=false` explicitly set in their environment file.

---

#### [F-04] No Content Security Policy (CSP) or Clickjacking Headers Visible for the React SPA Shell
- **Classification:** Potential Risk (Not visible in app code; verify at gateway/edge)
- **Severity:** Medium
- **Affected Files & Lines:**
  - [`client/index.html`](file:///c:/Users/Olive_School_009/Desktop/Nodejs%20Course/zamil-revamp/client/index.html#L1-L26)
  - [`client/vite.config.js`](file:///c:/Users/Olive_School_009/Desktop/Nodejs%20Course/zamil-revamp/client/vite.config.js#L128-L156)
  - [`server/src/app.js`](file:///c:/Users/Olive_School_009/Desktop/Nodejs%20Course/zamil-revamp/server/src/app.js#L39)
- **Evidence & Root Cause:**
  - `server/src/app.js` applies `helmet()` only to API/health/docs routes; the React SPA is built by Vite and served separately. Neither `client/index.html` nor `client/vite.config.js` defines a CSP meta tag or response headers for the SPA shell.
- **Potential Security Impact:** If the production reverse proxy/CDN does not inject `Content-Security-Policy`, `X-Frame-Options` / `frame-ancestors`, and `X-Content-Type-Options: nosniff` on the static SPA HTML, the frontend lacks browser-enforced defense-in-depth against XSS and clickjacking.
- **Recommended Solution:** Verify and enforce at the production gateway/reverse proxy: `Content-Security-Policy` (restricting `script-src 'self'` and `frame-ancestors 'none'` or `'self'`), `X-Content-Type-Options: nosniff`, and `Referrer-Policy`.
- **Regression Risks:** Strict `style-src` or `font-src` directives can block Google Fonts (`fonts.googleapis.com` / `fonts.gstatic.com` in `client/index.html:9-13`) or inline styles if not allowlisted.

---

#### [F-05] In-Process Rate Limiting, Permissive Auth Limits, and `TRUST_PROXY_HOPS=0` Default
- **Classification:** Confirmed Defense-in-Depth Gap / Potential Risk
- **Severity:** Medium
- **Affected Files & Lines:**
  - [`rateLimit.js`](file:///c:/Users/Olive_School_009/Desktop/Nodejs%20Course/zamil-revamp/server/src/middleware/rateLimit.js#L43-L80)
  - [`config/index.js`](file:///c:/Users/Olive_School_009/Desktop/Nodejs%20Course/zamil-revamp/server/src/config/index.js#L99) & [`config/index.js`](file:///c:/Users/Olive_School_009/Desktop/Nodejs%20Course/zamil-revamp/server/src/config/index.js#L168-L169)
  - [`auth.routes.js`](file:///c:/Users/Olive_School_009/Desktop/Nodejs%20Course/zamil-revamp/server/src/modules/auth/auth.routes.js#L44-L47)
- **Evidence & Root Cause:**
  - `createRateLimiter` uses a per-process `Map`, which resets on restart and does not share state across multiple Node instances.
  - `AUTH_LOGIN_RATE_LIMIT_MAX` defaults to `60` requests per `60` seconds per IP across `/login`, `/mfa/*`, and `/recovery/*`.
  - `TRUST_PROXY_HOPS` defaults to `0`: behind a reverse proxy, `req.ip` will be the proxy's IP unless `TRUST_PROXY_HOPS` is explicitly configured.
- **Potential Security Impact:** Enables higher-volume password spraying across multiple accounts (up to 60/min per IP) or accidental global rate-limit exhaustion if deployed behind a proxy with `TRUST_PROXY_HOPS=0`.
- **Recommended Solution:** Lower default per-IP rate limits on `/login`, `/mfa/*`, and `/recovery/*` (or enforce tighter gateway/Redis-backed rate limiting for multi-instance deployments), and document/verify `TRUST_PROXY_HOPS` in production deployment checklists.
- **Regression Risks:** Tighter per-IP limits could affect many users sharing a single corporate NAT IP during peak login times.

---

#### [F-06] `originCheck` Permits Unauthenticated State-Changing Requests Missing Both `Origin` and `Referer`
- **Classification:** Potential Risk
- **Severity:** Medium
- **Affected Files & Lines:**
  - [`csrf.js`](file:///c:/Users/Olive_School_009/Desktop/Nodejs%20Course/zamil-revamp/server/src/middleware/csrf.js#L46-L57)
- **Evidence & Root Cause:**
  - `createOriginCheck` blocks `Sec-Fetch-Site: cross-site`, and checks `Origin ?? Referer` when present, but line 51 calls `next()` if `header === undefined`. Authenticated routes are still protected by `createRequireCsrfToken`, but unauthenticated POST endpoints (`/auth/login`, `/auth/recovery/request`, `/hr/recruitment/employment-offers/public/accept`) rely solely on `originCheck`.
- **Potential Security Impact:** On older browsers lacking `Sec-Fetch-Site` where `Origin` and `Referer` are stripped (e.g., privacy proxies), cross-site POSTs (such as Login CSRF or triggering recovery emails) could bypass `originCheck`.
- **Recommended Solution:** Require `Origin`/`Referer` or a custom header (e.g., `X-Requested-With` / JSON `Content-Type` enforcement) on browser-facing unauthenticated POST routes.
- **Regression Risks:** Non-browser CLI/automated scripts calling those endpoints directly would need to include the expected header.

---

### Low / Operational Severity

#### [F-07] Validation Runs Before Auth/CSRF on Three Auth Routes & Missing Empty-Schema Guards
- **Classification:** Confirmed Code Hygiene / Ordering Issue
- **Severity:** Low
- **Affected Files & Lines:**
  - [`auth.routes.js`](file:///c:/Users/Olive_School_009/Desktop/Nodejs%20Course/zamil-revamp/server/src/modules/auth/auth.routes.js#L105-L116) (`/mfa/replacement`, `/mfa/replacement/confirm`)
  - [`auth.routes.js`](file:///c:/Users/Olive_School_009/Desktop/Nodejs%20Course/zamil-revamp/server/src/modules/auth/auth.routes.js#L148-L155) (`/password/change`)
  - [`auth.routes.js`](file:///c:/Users/Olive_School_009/Desktop/Nodejs%20Course/zamil-revamp/server/src/modules/auth/auth.routes.js#L184) (`DELETE /me/profile-image` missing `validate({ query: emptyQuerySchema })`)
  - [`auth.routes.js`](file:///c:/Users/Olive_School_009/Desktop/Nodejs%20Course/zamil-revamp/server/src/modules/auth/auth.routes.js#L197) (`POST /logout` missing `body: emptyBodySchema`)
- **Evidence & Root Cause:** `validate(...)` is placed before `authenticate` and `requireCsrfToken` on `/mfa/replacement*` and `/password/change`, returning `400 VALIDATION_ERROR` instead of `401 UNAUTHENTICATED` / `403 CSRF_REJECTED` to unauthenticated callers.
- **Potential Security Impact:** Minor inconsistent error behavior and unauthenticated schema parsing.
- **Recommended Solution:** Place `authenticate` and `requireCsrfToken` before `validate(...)` on those routes, and add the missing `emptyQuerySchema` / `emptyBodySchema` checks.
- **Regression Risks:** Minimal; only changes status codes (`401`/`403` vs `400`) for unauthenticated malformed requests.

---

#### [F-08] Email Preview `iframe` Uses `sandbox="allow-same-origin"` in `TemplateEditor.jsx`
- **Classification:** Confirmed Defense-in-Depth Issue
- **Severity:** Low
- **Affected Files & Lines:**
  - [`TemplateEditor.jsx`](file:///c:/Users/Olive_School_009/Desktop/Nodejs%20Course/zamil-revamp/client/src/features/workflow-manager-v2/templates/TemplateEditor.jsx#L1632)
  - [`TemplateEditor.jsx`](file:///c:/Users/Olive_School_009/Desktop/Nodejs%20Course/zamil-revamp/client/src/features/workflow-manager-v2/templates/TemplateEditor.jsx#L1800)
- **Evidence & Root Cause:** Both preview iframes use `sandbox="allow-same-origin"` (without `allow-scripts`, so scripts cannot execute), whereas `WhoApproves.jsx` (line 461) uses `sandbox=""`. `allow-same-origin` is used on line 1638 to read `contentDocument.body.scrollHeight`.
- **Potential Security Impact:** Low today (scripts are blocked and HTML is escaped server-side), but `allow-same-origin` weakens isolation if `allow-scripts` were ever added later.
- **Recommended Solution:** Switch to `sandbox=""` with fixed/CSS-based sizing, or ensure `allow-scripts` is never added alongside `allow-same-origin`.
- **Regression Risks:** Removing `allow-same-origin` breaks `contentDocument` access on line 1638, requiring a fixed/scrollable height for the preview frame.

---

#### [F-09] Dependency Vulnerability Scan Blocked Offline (`npm audit`) & Untracked `debug.log` Files
- **Classification:** Operational / Verification Gap
- **Severity:** Low
- **Affected Files & Lines:**
  - [`server/package.json`](file:///c:/Users/Olive_School_009/Desktop/Nodejs%20Course/zamil-revamp/server/package.json), [`client/package.json`](file:///c:/Users/Olive_School_009/Desktop/Nodejs%20Course/zamil-revamp/client/package.json)
  - `debug.log`, `client/src/features/auth/debug.log`, `client/src/styles/debug.log`
- **Evidence & Root Cause:** Running `npm audit` in `server/` and `client/` failed with `getaddrinfo ENOTFOUND registry.npmjs.org` because the audit environment has no network access. Additionally, `debug.log` files exist in the workspace (gitignored via `*.log`).
- **Potential Security Impact:** Known CVEs in installed npm packages cannot be ruled out without an online `npm audit`.
- **Recommended Solution:** Run `npm audit --omit=dev` in an online CI/CD environment for `server/` and `client/`, and remove stale local `debug.log` files.
- **Regression Risks:** None for running `npm audit`; any resulting major dependency updates require regression testing.

---

## Verified Positive Security Controls (No Issues Found)

- **Authentication & Sessions:** 256-bit opaque session tokens stored as SHA-256 digests; Argon2id password hashing; AES-GCM encrypted TOTP secrets with AAD (`mfaSecret.js`); `__Host-` `HttpOnly` `SameSite=Lax` cookies; session revocation on privilege/eligibility changes.
- **CSRF & CORS:** Memory-only HMAC-derived `X-CSRF-Token` (`csrfStore.js`), no wildcard CORS, `Origin`/`Referer` + `Sec-Fetch-Site` verification.
- **SQL Injection:** Oracle queries across repositories use parameterized bind variables (`:param`). Dynamic table/column interpolations in `employeeClearance.repository.js` and `rbac.repository.js` are strictly sourced from internal hardcoded allowlists.
- **XSS & Output Encoding:** React JSX escaping is preserved; `UserDirectory.jsx` and `reportExport.js` `document.write` print views escape all cells with `escapeHtml`; server-side email/print HTML (`templateModel.js`, `salaryCertificate*.service.js`) escapes values with `escapeHtml` and restricts `linkHtml` to `^https?://`.
- **Client Storage & Secrets:** No auth or CSRF tokens are stored in `localStorage` or `sessionStorage`; `.gitignore` excludes `.env`, `.env.*`, `/secrets/`, and `*.log`.
- **Error Handling & Logging:** Generic `errorHandler.js` suppresses stack traces and internal Oracle error details; `pino` redacts passwords, tokens, cookies, and `X-CSRF-Token`.
