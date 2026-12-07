# Server feature map

Read-only discovery of `server/src`, checked against the runtime package and backend module guide.
This inventory records current ownership before proposing shared code.

## Runtime entry points

- API assembly: `server/src/routes/api.routes.js:15`.
- Security and user modules: `server/src/routes/registrars/security.routes.js:25`.
- HR domain composition: `server/src/routes/registrars/hr.routes.js:9`.
- Workflow V1 and V2: `server/src/routes/registrars/workflow.routes.js:15`.
- Runtime: `server/src/server.js`; app middleware assembly: `server/src/app.js`.

```mermaid
flowchart TD
  API["API router<br/>routes/api.routes.js:15"] --> SEC["Security composition<br/>registrars/security.routes.js:25"]
  API --> HR["HR composition<br/>registrars/hr.routes.js:9"]
  HR --> REC["Recruitment composition<br/>hr/recruitment/recruitment.routes.js:14"]
  HR --> ES["Employee services<br/>hr/employee-services/employeeServices.routes.js:18"]
  HR --> REP["Reports<br/>hr/reports/reports.routes.js:9"]
  HR --> TAL["Talent management<br/>hr/talent-management/talentManagement.routes.js:7"]
  HR --> LET["Letters<br/>hr/letters/letters.routes.js:17"]
  API --> WF["Workflow composition<br/>registrars/workflow.routes.js:15"]
  WF --> W1["Workflow Manager V1<br/>workflowManager.routes.js:45"]
  WF --> W2["Workflow Manager V2<br/>workflow-manager-v2/index.js:68"]
```

## Business and platform modules

| Parent | Feature boundary | Evidence / entry point |
|---|---|---|
| `access-control/` | RBAC catalogue and authorization evaluation | `rbac.routes.js:36`; authorization service/repository |
| `auth/` | Login, sessions, MFA, recovery | `auth.routes.js:27` plus auth services/repositories |
| `audit/` | Security audit writer and event catalogue | `securityAudit.service.js`; composed by registrars |
| `notifications/` | Delivery adapters and database identity lookup | `delivery.js`, `smtpDelivery.js`; composed by services |
| `users/` | Account management and profile images | `user-management/users.routes.js:26`; security registrar |
| `hr/employee-services/` | Clearance, personnel status change, project charter, ideas, sick leave, transfer | Feature route factories under each feature folder |
| `hr/recruitment/` | Requisition, interview assessment, employment offer, orientation, probation | Composer `recruitment.routes.js:14` and five leaf route factories |
| `hr/letters/` | Business visa, business visa request, salary certificates, tourist visa, warning letter | Feature route factories under each feature folder |
| `hr/reports/` | Contractor employees, periodwise employees, survey report | Feature route factories under each feature folder |
| `hr/talent-management/` | Performance appraisal, employee of the month | Feature route factories under each feature folder |
| `hr/shared/` | HR-scoped actor, access, audit, and certificate helpers | `hr/shared/` |
| `workflow-manager/` | Earlier workflow implementation and source mapping | `workflowManager.routes.js:45` |
| `workflow-manager-v2/` | V2 forms, mapping, runtime, templates, resolvers, publication, simulation, delegation | `index.js:68`; capability subfolders |

Technical foundations live in `config/`, `database/`, `middleware/`, `routes/`, and `shared/`.
Scripts and tests are separate operational and verification areas, not business modules.

## Boundary decisions for the audit

- Keep Workflow Manager V1 and V2 separate: they expose distinct implementations and route
  families; combining them would cross a product/API boundary.
- Keep HR leaf services and repositories with their feature. Shared employee-directory behavior is
  exposed through an internal service interface, while each feature retains its route authorization
  and data scope.
- HR domain composition belongs in `hr.routes.js` plus one registrar per HR subdomain; those
  registrars now compose recruitment, employee services, reports, talent management, and letters.
- The HR recruitment dashboard is assembled from existing feature count/list APIs; it has no
  separate backend dashboard endpoint.
- The filesystem still contains empty legacy top-level HR directory placeholders alongside the
  populated subdomain folders. Their deletion is blocked by the workspace ACL.

## Confidence and gaps

Confidence is high for route composition and folder boundaries because these are visible in source.
This inventory does not establish legacy CI3 behavior or prove that all similarly named employee
lookups have identical eligibility and disclosure rules; those need query-by-query review.
