# Employee lookup flows

The shared service is internal. Existing routes continue to own authentication, permission checks,
input validation, and any caller-specific scope.

```mermaid
flowchart TD
  API["api.routes.js:15<br/>construct shared service"] --> IDEA["Share an Idea route<br/>idea.routes.js:52"]
  API --> WF2["Workflow V2 route<br/>workflows.routes.js:36"]
  IDEA --> IDEA_AUTH["HR.IDEAS:VIEW + q validation"]
  WF2 --> WF2_AUTH["WORKFLOWS:VIEW + search validation"]
  IDEA_AUTH --> IDEA_SERVICE["idea.service.js:267"]
  WF2_AUTH --> WF2_SERVICE["workflows.service.js:532"]
  IDEA_SERVICE --> ASSIGNEE["employeeDirectory.searchCurrentAssignees"]
  WF2_SERVICE --> CURRENT["employeeDirectory.searchCurrentEmployees"]
  ASSIGNEE --> ASSIGNEE_SQL["assignment status = 1<br/>current employee = Y"]
  CURRENT --> CURRENT_SQL["current employee = Y<br/>exact number or escaped name search"]
  CURRENT_SQL --> ACCOUNT["active account flag<br/>from XX_ZRV_USERS"]
```

Related lookups deliberately remain feature-owned where their data differs:

- Salary certificate pickers use shared SQL inside the salary-certificate feature because the Arabic
  and English forms differ only by the name projection. They include historical rows.
- Employee clearance, sick leave, orientation, probation, appraisal, and other actor-scoped searches
  apply privilege, assignment, or hierarchy rules that are part of each feature's authorization and
  business logic.
- Business and tourist visa, warning-letter, status-change, and transfer pickers use different
  current-employee and search semantics. They are not interchangeable based on table/name similarity.

## Evidence

- `server/src/routes/api.routes.js:20` constructs one internal service and passes it to both HR and
  Workflow V2 composition.
- `server/src/modules/employee-directory/employeeDirectory.service.js:10` owns connection routing,
  input normalization, and bounded result counts.
- `server/src/modules/employee-directory/employeeDirectory.repository.js:10` and `:35` implement the
  two distinct query policies.
- `server/src/modules/hr/employee-services/share-an-idea/idea.service.js:267` preserves the existing
  Share an Idea response shape.
- `server/src/modules/workflow-manager-v2/workflows/workflows.service.js:532` retains Workflow V2's
  existing workflow permission at the route layer.
