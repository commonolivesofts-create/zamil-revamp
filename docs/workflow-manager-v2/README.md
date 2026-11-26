# Zamil Revamp — Workflow Manager V2

**Requirements baseline:** 25 November 2026 | **Status:** proposed implementation specification for the separate V2 workstream; not deployment authorization.

## Objective
Build one reusable, simple approval engine for existing Zamil Revamp forms. A trained business administrator should be able to configure a supported form, its approval route and emails without writing SQL or asking a developer to create another approval engine.

The senior developer's existing Workflow Manager is a separate workstream. V2 starts from zero at the feature level, while reusing the existing application's approved shared services. Do not replace, rename, copy blindly, delete, or modify the senior developer's feature. Do not run both engines for the same form/event.

## Read in this order
| File | Purpose |
|---|---|
| `01-MASTER-REQUIREMENTS.md` | Complete functional requirements: configuration and execution |
| `02-CONFIGURATION-GUIDE.md` | Business-facing setup procedure and worked example |
| `03-V2-ARCHITECTURE-AND-ISOLATION.md` | Engineering boundaries, Git coexistence, data and security |
| `04-ACCEPTANCE-AND-DELIVERY.md` | Two-phase implementation and test checklist |
| `guides/README.md` | **User guide of the built system** — setup, the Personnel Requisition walkthrough, onboarding further forms |

## Non-negotiable simplification
No field-level PUBLIC/INTERNAL/PERSONAL/SENSITIVE classification, field-visibility matrix, sensitivity wizard or separate workflow permission system. Use existing RBAC, authenticated record/organization access and action eligibility. Ordinary field mapping remains necessary to connect data, conditions and email placeholders; it is not a privacy-classification feature.

## Scope and evidence
This package consolidates the previously discussed v3.0 baseline, v3.2 addendum, setup guide, development roadmap, smart-mapping direction and latest explicit V2 simplification. It is a practical requirements baseline, not a verbatim reproduction: the complete original v3.0/v3.1 texts and current repository were not independently verified for this delivery. Example routes, table names and statuses are illustrative until verified. V2 namespace proposals require a collision check and approval under existing repository governance. No source code, database or Git changes are included.
