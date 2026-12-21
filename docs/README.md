# Zamil Digitalization — Developer Documentation

This is the entry point for everyone who builds Zamil Digitalization features, whether by hand or with an
AI coding assistant. The documents describe **what already exists** and **how to extend it**
without creating parallel infrastructure.

## Documentation layout

All Markdown documentation lives under this `docs/` directory. Only `README.md`, `AGENTS.md` and
`CLAUDE.md` stay at the repository root.

| Folder | Contents |
|---|---|
| `docs/` (this level) | Team-wide onboarding, delivery workflow, security, UX and feature handoff guides |
| [`docs/server/`](server/README.md) | Backend architecture 01–08, module guide, API/DB workflow, testing, RBAC schema, phase handoffs |
| [`docs/client/`](client/README.md) | Frontend architecture, shared patterns, new-feature guide, testing, responsive review |
| [`docs/attendance/`](attendance/README.md) | Attendance app overview, setup and CI3 parity reports |
| [`docs/expensehub/`](expensehub/README.md) | ExpenseHub PRD, TRD, DRD, integration and delivery docs |
| `docs/traininghub/`, `docs/zamil-attendance/` | TrainingHub and legacy local-setup notes |
| `docs/handoffs/`, `docs/specs/`, `docs/testing/`, `docs/db/` | Feature records, form specs, parity tests and migrations |
| `docs/workflow-manager/`, `docs/workflow-manager-v2/` | Workflow Manager requirements and user guides |

Two non-Markdown assets intentionally stay outside `docs/`: the served OpenAPI spec
(`server/docs/openapi/openapi.yaml`) and the vendor licence notice
(`client/public/orvexa/THIRD_PARTY_NOTICES.md`).

## Current development handover gate

Before adding a new business module, read the [pre-module repository audit and readiness gates](DEVELOPER-HANDOVER-GATE.md) and [form and UX quality standard](FORM-UX-QUALITY.md). Historical phase reports retain their original dates; do not interpret an old branch label as current.

## Reading order

| # | Document | Read it to learn |
|---|---|---|
| 1 | [Developer onboarding](DEVELOPER-ONBOARDING.md) | Prerequisites, installation, running, lint, tests, build, troubleshooting |
| 2 | [Git & GitHub policy](CONTRIBUTING.md) | Branches, commits, Pull Requests, sensitive files (approved policy) |
| 3 | [Feature delivery workflow](FEATURE-DELIVERY-WORKFLOW.md) | The one lifecycle every feature follows, approval gates, definition of done |
| 4 | [Security essentials](SECURITY-ESSENTIALS.md) | The non-negotiable security rules and where they are implemented |
| 5 | [Frontend documentation](client/README.md) | React architecture, shared building blocks, adding a module, testing |
| 6 | [Backend documentation](server/README.md) | Approved architecture set, module guide, API/database change workflow, testing |
| 7 | [Feature handoff template](FEATURE-HANDOFF-TEMPLATE.md) | What to record when a feature is delivered |
| 8 | [AI assistant starter prompt](AI-ASSISTANT-STARTER.md) | A reusable prompt that makes any assistant follow these standards |
| 9 | [Administrator guide: role permissions and sidebar access](ADMIN-GUIDE-ROLE-PERMISSIONS.md) | Granting several permissions to a role, reading the results, why a page does not appear |

Frontend-only developers can skip the backend module guide; backend-only developers can skip the
frontend new-feature guide. Everyone reads 1–4.

## Authority

1. The six approved backend architecture documents
   ([`docs/server/01`–`06`](server/README.md#approved-architecture-set)) and the locked
   authentication/RBAC requirements ([`docs/server/07`](server/07-AUTHENTICATION_RBAC_LOCKED_REQUIREMENTS.md))
   are the governing standards. Where 07 records a later locked owner decision, it prevails over
   older behavioural statements in 01–06.
2. The deployed Oracle data dictionary is authoritative for actual tables, columns and constraints.
3. These developer guides explain how the standards are **implemented in the current source** and
   how to apply them. They do not change an approved decision. If a guide and an approved document
   disagree, raise it for review instead of choosing one silently.

## Where each locked standard is implemented

| Standard | Implemented in |
|---|---|
| One React/Vite frontend and one Node/Express backend in one repository | `client/`, `server/` |
| Feature-oriented frontend modules | `client/src/features/<feature>/` |
| Feature-oriented backend modules, Controller → Service → Repository | `server/src/modules/<module>/` (`*.routes.js`, `*.controller.js`, `*.service.js`, `*.repository.js`, `*.validation.js`) |
| REST `/api/v1` | `server/src/app.js` mounts `server/src/routes/api.routes.js` at `/api/v1` |
| Joi validation | `server/src/middleware/validate.js` + feature `*.validation.js` |
| Pino logging | `server/src/shared/logger/index.js` |
| OpenAPI 3.1 | `server/docs/openapi/openapi.yaml`, served by `server/src/routes/docs.routes.js` (when `API_DOCS_ENABLED`) |
| Oracle ADW Thin + wallet, LOW/HIGH pools, transactions | `server/src/database/oracle.js`, `server/src/database/wallet.js` |
| Existing CI3 schema compatibility | Policy: [`docs/server/03` §9](server/03-ORACLE_DATABASE_ARCHITECTURE.md); locked RBAC tables: [`docs/server/rbac-schema/`](server/rbac-schema/README.md) |
| HttpOnly session cookie, CSRF, MFA | `server/src/middleware/authenticate.js`, `csrf.js`, `mfaChallenge.js`; `server/src/modules/auth/`; frontend `client/src/features/auth/`, `client/src/services/api/csrfStore.js` |
| Mandatory administrator MFA (`AUTH_ADMIN_MFA_REQUIRED`, local/Test exceptions) | `server/src/config/index.js`, `server/src/modules/auth/auth.eligibility.js` (`evaluateMfaRequirement`), `server/src/modules/access-control/authorization.service.js`; see [Security essentials](SECURITY-ESSENTIALS.md#mandatory-administrator-mfa-and-non-production-exceptions) |
| Product identity: Zamil Digitalization, V 2.1.0 | `server/src/config/product.js`, `client/src/config/appConfig.js` (versions equal to each `package.json`) |
| Backend-authoritative effective permissions | `server/src/middleware/authorize.js`, `server/src/modules/access-control/authorization.service.js`; frontend `client/src/features/access/` |
| Protected routes and centralized navigation | `client/src/config/appNavigation.js`, `client/src/routes/RouteGuards.jsx`, `client/src/app/router.jsx` |
| Shared Fetch client | `client/src/services/api/apiClient.js` |
| Existing visual design system | `client/public/orvexa/assets/css/`, `client/src/styles/`, `client/src/components/` |
| No fake production data or placeholder functionality (ZRV-FE-005) | Enforced by review and by `client/tests/productionReadiness.test.mjs`, `client/tests/navigation.test.mjs` |
| `main` stays stable; feature branches and reviewed PRs | [`CONTRIBUTING.md`](CONTRIBUTING.md) |
| No credentials in the repository | Root `.gitignore` (`/secrets/`, `.env*`, wallet/key files); [Security essentials](SECURITY-ESSENTIALS.md) |

Do **not** create an alternative authentication system, HTTP client, navigation registry,
permission store, database layer or design system. Extend the ones listed above.

## Feature records

- Backend phase handoffs: [`docs/server/handoffs/`](server/handoffs/) (historical records; do not rewrite).
- [Business-unit rename inventory and rollout status](handoffs/BUSINESS-UNIT-RENAME.md) (IPP/FPP to AAP/PKG).
- Backend implementation status: [`docs/server/08-IMPLEMENTATION_STATUS.md`](server/08-IMPLEMENTATION_STATUS.md).
- New features: one handoff per feature using the [template](FEATURE-HANDOFF-TEMPLATE.md).

## Master Workflow Manager — locked delivery and user guides

- [Workflow Manager documentation index](workflow-manager/README.md)
- [Locked requirements v3.1](workflow-manager/REQUIREMENTS-v3.1-LOCKED.md) and [final v3.2 addendum](workflow-manager/REQUIREMENTS-v3.2-LOCKED.md) — together with the original v3.0 baseline
- [Two-phase M1–M7/E1–E7 development roadmap](workflow-manager/DEVELOPMENT-ROADMAP.md)
- [Screen-specific user guide matrix](workflow-manager/SCREEN-GUIDE-MATRIX.md) and [guide index](workflow-manager/USER-GUIDE-INDEX.md)
- [Form-specific setup guide index](workflow-manager/forms/README.md)
- [ITSAZZ + Orvexa delivery standard](workflow-manager/DELIVERY-AND-UX-STANDARD-LOCKED.md)
- [Owner-reported Oracle TEST structural baseline](workflow-manager/TEST-SCHEMA-BASELINE.md)

Documentation is planning guidance until its corresponding screen and operations have been verified; requirements lock does not authorize code, database writes or deployments.
