# HR route composition

```mermaid
flowchart TD
  API["routes/api.routes.js:15"] --> HR["routes/registrars/hr.routes.js:9"]
  HR --> REC["hr/recruitment/recruitment.routes.js:14"]
  HR --> EMP["hr/employee-services/employeeServices.routes.js:18"]
  HR --> REP["hr/reports/reports.routes.js:9"]
  HR --> TAL["hr/talent-management/talentManagement.routes.js:7"]
  HR --> LET["hr/letters/letters.routes.js:17"]
  REC --> RLEAF["requisition, interview assessment, employment offer,<br/>orientation, probation"]
  EMP --> ELEAF["personnel record change, transfer, clearance,<br/>sick leave, ideas, project charter"]
  REP --> PLEAF["periodwise employees, contractor employees,<br/>survey report"]
  TAL --> TLEAF["performance appraisal, employee of the month"]
  LET --> LLEAF["business visa, salary certificates, tourist visa,<br/>warning letters"]
```

Each domain composer receives the shared database, authentication, authorization, audit, and
employee-directory dependencies. Leaf feature routes and services stay in their existing folders;
the HTTP mount paths are preserved.

Workflow Manager V1 and Workflow Manager V2 remain separately composed at
`server/src/routes/registrars/workflow.routes.js:15` because they are distinct route families and
runtime implementations.
