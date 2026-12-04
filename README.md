# Zamil Digitalization

**Release V 2.1.0.** Zamil Digitalization is the official application name. The repository,
packages, Oracle objects (`XX_ZRV_*`), cookies and API routes keep their established technical
identifiers (for example `commonolivesofts-create/zamil-revamp`); "revamp" described the
modernization project, not the product.

Zamil Digitalization modernizes an existing PHP CodeIgniter 3 (CI3) enterprise application into a
**React frontend** and a **Node.js/Express backend** over the existing **Oracle Autonomous
Database (ADW)** business schema.

> **Status:** feature-development-ready foundation. Authentication, MFA, sessions, recovery,
> backend-authoritative RBAC, user administration and the Security Administration screens are
> implemented. The application is **not** production-deployment-ready; open blockers are listed in
> [`docs/server/handoffs/PHASE-07-BACKEND-FINALIZATION.md`](docs/server/handoffs/PHASE-07-BACKEND-FINALIZATION.md)
> and [`docs/client/APP-OVERVIEW.md`](docs/client/APP-OVERVIEW.md).

## Architecture in one page

| Area | Standard | Where it lives |
|---|---|---|
| Repository | One Git monorepo: one frontend, one backend | `client/`, `server/` |
| Frontend | React 19, Vite 8, React Router, feature-oriented folders, existing design system | [`docs/client/`](docs/client/README.md) |
| Backend | Node.js 24, Express 5, ES Modules, modular monolith, Controller → Service → Repository | [`docs/server/`](docs/server/README.md) |
| API | REST under `/api/v1`, standard JSON envelope, Joi validation, OpenAPI 3.1 | [`docs/server/02-API_DEVELOPMENT_STANDARDS.md`](docs/server/02-API_DEVELOPMENT_STANDARDS.md) |
| Database | Oracle ADW, `node-oracledb` Thin mode with wallet mTLS, LOW/HIGH pools, bind variables | [`docs/server/03-ORACLE_DATABASE_ARCHITECTURE.md`](docs/server/03-ORACLE_DATABASE_ARCHITECTURE.md) |
| Security | HttpOnly server sessions, CSRF, MFA, backend-authoritative RBAC | [`docs/server/04-AUTHENTICATION_RBAC_SECURITY.md`](docs/server/04-AUTHENTICATION_RBAC_SECURITY.md), [`docs/SECURITY-ESSENTIALS.md`](docs/SECURITY-ESSENTIALS.md) |
| Logging | Pino structured logs with request IDs | `server/src/shared/logger/` |
| Tests | Node built-in test runner; Supertest on the backend | [`docs/client/FRONTEND-TESTING.md`](docs/client/FRONTEND-TESTING.md), [`docs/server/BACKEND-TESTING.md`](docs/server/BACKEND-TESTING.md) |

## Getting started

1. Read [`docs/README.md`](docs/README.md) — the documentation index and reading order.
2. Set up your environment with [`docs/DEVELOPER-ONBOARDING.md`](docs/DEVELOPER-ONBOARDING.md)
   (frontend on `http://localhost:7382`, backend on `http://127.0.0.1:7381`).
3. Deliver work with [`docs/FEATURE-DELIVERY-WORKFLOW.md`](docs/FEATURE-DELIVERY-WORKFLOW.md) and
   the Git policy in [`CONTRIBUTING.md`](docs/CONTRIBUTING.md).

## Contributing

All changes reach `main` through a reviewed Pull Request from a dedicated branch; see
[`CONTRIBUTING.md`](docs/CONTRIBUTING.md). **This repository is public:** never commit credentials,
Oracle wallets, `.env` files, employee data or production records.
