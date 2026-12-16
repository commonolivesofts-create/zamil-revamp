# Hub access through central RBAC

For developers and operators of TrainingHub, ExpenseHub and the Attendance System. It covers
Phase 1 of the hub unification plan: Security Administration decides who may open each hub.
Per-function permissions (Phase 2) and Workflow Manager V2 approvals (Phase 4) come later.

## How a request is checked

1. The browser calls the hub with the Zamil session cookie (`__Host-zr_session`, or `zr_session`
   on the Test profile).
2. The hub API calls `GET /api/v1/access-control/me/hub-context?module=<HUB>` on the main server,
   forwarding that cookie. The main server authenticates the session and answers with
   `{ user, session, permissions }`. `permissions` holds only the requested module's effective
   permissions, as `MODULE.RESOURCE:ACTION`.
   - `module` accepts only `TRAINING_HUB`, `EXPENSE_HUB` or `ATTENDANCE`.
3. The hub requires `<HUB>.HUB:VIEW`. If it is missing, the hub answers 403 `FORBIDDEN` with
   `details.reason = 'NO_HUB_ACCESS'`, and the web app shows a "No access" page.
4. The answer is cached in the hub API for 30 seconds per session token (stored as a sha256 hash).
   Concurrent requests share one call. That cache window is the revocation delay.

The shared code is in `packages/hub-kit` (no runtime dependencies):

| File | Purpose |
|---|---|
| `src/permissions.ts` | Permission keys and checks (deny by default) |
| `src/zamil.ts` | `createZamilClient`: hub-context call, cache, hub access gate, Zamil logout |
| `src/web-app.ts` | Serves the built web app: caching headers, page CSP with inline-script hashes, no source maps |

Each hub imports it through the `@zamil/hub-kit/*` alias, which is set in `apps/api/tsconfig.json`
`paths` and `apps/api/vitest.config.ts`. Tests: `cd packages/hub-kit && npm test`.

### Sign-in in one request

`GET /auth/me?sso=1` (Attendance, ExpenseHub) or `GET /me?sso=1` (TrainingHub) exchanges the Zamil
session for a hub session in the same request. This replaces the earlier
401 → `/auth/sso` → `/me` sequence.

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `ZAMIL_HUB_ACCESS_ENFORCED` | `true` | `false` lets every Zamil user open the hub. Use it only during the rollout window; the API logs a warning at start-up while it is off |
| `VITE_ZAMIL_LOGIN_URL` (TrainingHub) | empty | Its origin is added to the page CSP `connect-src`, for Workflow Manager V2 calls |

## Rollout order

1. Run `npm run db:rbac-register -- --target=TEST` in `server/` to preview the new catalogue
   rows (modules `TRAINING_HUB`, `EXPENSE_HUB` and `ATTENDANCE`, resource `HUB`, action `VIEW`).
   Apply them with owner approval.
2. Grant the three permissions to the right roles in Security Administration.
3. Deploy the main server and client, then the hubs. If a hub must open before the grants are in
   place, set `ZAMIL_HUB_ACCESS_ENFORCED=false` on that hub. This does not bring back the sidebar
   link; that needs the grant.
4. Remove `ZAMIL_HUB_ACCESS_ENFORCED=false`.

## Known gaps (closed in Phase 2)

- Local password and quick-login sessions in TrainingHub and ExpenseHub are not checked against
  central RBAC.
- Inside a hub, functions are still guarded by the hub's own roles. TrainingHub `/lookups` still
  returns the active employee directory to every signed-in user.

## Serving production builds

When `apps/web/dist` exists, each hub API serves it:
- `assets/*` (content-hashed) with `Cache-Control: public, max-age=31536000, immutable`;
- `index.html` with `no-cache` and a CSP that allows only `'self'` plus the hashes of its inline
  scripts;
- other files with a one-hour cache;
- never `*.map` files.

Every response is compressed (`compression`). Build with `npm run build` in the hub, then point the
`VITE_EXTERNAL_*` links in `client/.env` at the hub API port instead of the Vite dev port.
