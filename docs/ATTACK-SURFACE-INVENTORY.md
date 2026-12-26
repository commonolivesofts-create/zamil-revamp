# Attack Surface Inventory

Auto-generated from the mounted Express application (`server/src/app.js`) and OpenAPI 3.1 specification (`server/docs/openapi/openapi.yaml`).

- **Total HTTP Entry Points:** 515
- **OpenAPI Documented:** 483
- **Explicitly Public (Unauthenticated in OpenAPI):** 11
- **State-Changing (POST/PUT/PATCH/DELETE):** 258

## Sibling & Frontend Surfaces

| Surface | Location | Notes |
|---|---|---|
| Zamil Web SPA | `client/` | React 19 + Vite SPA; consumes `/api/v1/*` |
| ExpenseHub | `expensehub/` | Separate app & API surface |
| TrainingHub | `traininghub/` | Separate origin; calls `/api/v1/auth/csrf` and `/api/v1/workflow-v2/hubs/{formCode}` (TRAINING_REQUEST) |
| Attendance | `attendance/`, `zamil-attendance/` | Legacy/companion attendance modules |

## Backend HTTP Entry Points

| Method | Path | Auth (OpenAPI) | Documented | Mutating |
|---|---|---|---|---|
| `GET` | `/api/openapi.json` | Check Router | No | No |
| `GET` | `/api/v1/access-control/catalog` | Session | Yes | No |
| `POST` | `/api/v1/access-control/catalog/bulk` | Session | Yes | Yes |
| `GET` | `/api/v1/access-control/me/hub-context` | Session | Yes | No |
| `GET` | `/api/v1/access-control/me/permissions` | Session | Yes | No |
| `POST` | `/api/v1/access-control/modules` | Session | Yes | Yes |
| `DELETE` | `/api/v1/access-control/modules/{moduleId}` | Session | Yes | Yes |
| `PATCH` | `/api/v1/access-control/modules/{moduleId}` | Session | Yes | Yes |
| `POST` | `/api/v1/access-control/modules/{moduleId}/resources` | Session | Yes | Yes |
| `DELETE` | `/api/v1/access-control/permissions/{permissionId}` | Session | Yes | Yes |
| `PATCH` | `/api/v1/access-control/permissions/{permissionId}` | Session | Yes | Yes |
| `DELETE` | `/api/v1/access-control/resources/{resourceId}` | Session | Yes | Yes |
| `PATCH` | `/api/v1/access-control/resources/{resourceId}` | Session | Yes | Yes |
| `POST` | `/api/v1/access-control/resources/{resourceId}/permissions` | Session | Yes | Yes |
| `GET` | `/api/v1/access-control/roles` | Session | Yes | No |
| `POST` | `/api/v1/access-control/roles` | Session | Yes | Yes |
| `DELETE` | `/api/v1/access-control/roles/{roleId}` | Session | Yes | Yes |
| `PATCH` | `/api/v1/access-control/roles/{roleId}` | Session | Yes | Yes |
| `POST` | `/api/v1/access-control/roles/{roleId}/activate` | Session | Yes | Yes |
| `POST` | `/api/v1/access-control/roles/{roleId}/deactivate` | Session | Yes | Yes |
| `GET` | `/api/v1/access-control/roles/{roleId}/permissions` | Session | Yes | No |
| `DELETE` | `/api/v1/access-control/roles/{roleId}/permissions/{permissionId}` | Session | Yes | Yes |
| `PUT` | `/api/v1/access-control/roles/{roleId}/permissions/{permissionId}` | Session | Yes | Yes |
| `POST` | `/api/v1/access-control/roles/{roleId}/permissions/revoke` | Session | Yes | Yes |
| `GET` | `/api/v1/access-control/users/{userId}/effective-permissions` | Session | Yes | No |
| `GET` | `/api/v1/access-control/users/{userId}/overrides` | Session | Yes | No |
| `DELETE` | `/api/v1/access-control/users/{userId}/overrides/{permissionId}` | Session | Yes | Yes |
| `PUT` | `/api/v1/access-control/users/{userId}/overrides/{permissionId}` | Session | Yes | Yes |
| `GET` | `/api/v1/access-control/users/{userId}/roles` | Session | Yes | No |
| `DELETE` | `/api/v1/access-control/users/{userId}/roles/{roleId}` | Session | Yes | Yes |
| `PUT` | `/api/v1/access-control/users/{userId}/roles/{roleId}` | Session | Yes | Yes |
| `GET` | `/api/v1/audit/activities` | Check Router | No | No |
| `GET` | `/api/v1/audit/employees` | Check Router | No | No |
| `GET` | `/api/v1/auth/csrf` | Session | Yes | No |
| `GET` | `/api/v1/auth/lockouts` | Check Router | No | No |
| `POST` | `/api/v1/auth/lockouts/{userId}/unlock` | Check Router | No | Yes |
| `POST` | `/api/v1/auth/login` | Public | Yes | Yes |
| `POST` | `/api/v1/auth/logout` | Session | Yes | Yes |
| `GET` | `/api/v1/auth/me` | Session | Yes | No |
| `DELETE` | `/api/v1/auth/me/profile-image` | Session | Yes | Yes |
| `GET` | `/api/v1/auth/me/profile-image` | Session | Yes | No |
| `PUT` | `/api/v1/auth/me/profile-image` | Session | Yes | Yes |
| `POST` | `/api/v1/auth/mfa/enrollment` | Session | Yes | Yes |
| `POST` | `/api/v1/auth/mfa/enrollment/confirm` | Session | Yes | Yes |
| `POST` | `/api/v1/auth/mfa/recovery/confirm` | Public | Yes | Yes |
| `POST` | `/api/v1/auth/mfa/recovery/start` | Public | Yes | Yes |
| `POST` | `/api/v1/auth/mfa/replacement` | Session | Yes | Yes |
| `POST` | `/api/v1/auth/mfa/replacement/confirm` | Session | Yes | Yes |
| `POST` | `/api/v1/auth/mfa/verify` | Session | Yes | Yes |
| `POST` | `/api/v1/auth/password/change` | Session | Yes | Yes |
| `GET` | `/api/v1/auth/password/policy` | Public | Yes | No |
| `POST` | `/api/v1/auth/password/reset` | Public | Yes | Yes |
| `POST` | `/api/v1/auth/password/setup` | Public | Yes | Yes |
| `POST` | `/api/v1/auth/recovery/request` | Public | Yes | Yes |
| `POST` | `/api/v1/auth/session/keepalive` | Session | Yes | Yes |
| `GET` | `/api/v1/hr/birthday-wishes/avatar/{employeeNumber}` | Check Router | No | No |
| `GET` | `/api/v1/hr/birthday-wishes/received-wishes` | Check Router | No | No |
| `POST` | `/api/v1/hr/birthday-wishes/received-wishes/mark-read` | Check Router | No | Yes |
| `POST` | `/api/v1/hr/birthday-wishes/send` | Check Router | No | Yes |
| `GET` | `/api/v1/hr/birthday-wishes/today` | Check Router | No | No |
| `GET` | `/api/v1/hr/birthday-wishes/today-anniversaries` | Check Router | No | No |
| `GET` | `/api/v1/hr/birthday-wishes/today-celebrations` | Check Router | No | No |
| `GET` | `/api/v1/hr/business-visa-letters` | Session | Yes | No |
| `POST` | `/api/v1/hr/business-visa-letters` | Session | Yes | Yes |
| `DELETE` | `/api/v1/hr/business-visa-letters/{id}` | Session | Yes | Yes |
| `GET` | `/api/v1/hr/business-visa-letters/{id}` | Session | Yes | No |
| `PUT` | `/api/v1/hr/business-visa-letters/{id}` | Session | Yes | Yes |
| `GET` | `/api/v1/hr/business-visa-letters/{id}/print` | Session | Yes | No |
| `GET` | `/api/v1/hr/business-visa-letters/export` | Session | Yes | No |
| `GET` | `/api/v1/hr/business-visa-letters/lookups/employee/{employeeNumber}` | Session | Yes | No |
| `GET` | `/api/v1/hr/business-visa-letters/lookups/employees` | Session | Yes | No |
| `GET` | `/api/v1/hr/business-visa-letters/lookups/options` | Session | Yes | No |
| `GET` | `/api/v1/hr/business-visa-requests` | Check Router | No | No |
| `POST` | `/api/v1/hr/business-visa-requests` | Check Router | No | Yes |
| `DELETE` | `/api/v1/hr/business-visa-requests/{id}` | Check Router | No | Yes |
| `GET` | `/api/v1/hr/business-visa-requests/{id}` | Check Router | No | No |
| `PUT` | `/api/v1/hr/business-visa-requests/{id}` | Check Router | No | Yes |
| `POST` | `/api/v1/hr/business-visa-requests/{id}/documents` | Check Router | No | Yes |
| `DELETE` | `/api/v1/hr/business-visa-requests/{id}/documents/{lineId}` | Check Router | No | Yes |
| `GET` | `/api/v1/hr/business-visa-requests/{id}/documents/{lineId}` | Check Router | No | No |
| `GET` | `/api/v1/hr/business-visa-requests/lookups/options` | Check Router | No | No |
| `GET` | `/api/v1/hr/contractor-employees` | Session | Yes | No |
| `POST` | `/api/v1/hr/contractor-employees` | Session | Yes | Yes |
| `DELETE` | `/api/v1/hr/contractor-employees/{empId}` | Session | Yes | Yes |
| `GET` | `/api/v1/hr/contractor-employees/{empId}` | Session | Yes | No |
| `PUT` | `/api/v1/hr/contractor-employees/{empId}` | Session | Yes | Yes |
| `GET` | `/api/v1/hr/contractor-employees/lookups/{name}` | Session | Yes | No |
| `GET` | `/api/v1/hr/contractors/{conNumber}` | Session | Yes | No |
| `GET` | `/api/v1/hr/employee-clearance` | Session | Yes | No |
| `POST` | `/api/v1/hr/employee-clearance` | Session | Yes | Yes |
| `DELETE` | `/api/v1/hr/employee-clearance/{headerId}` | Session | Yes | Yes |
| `GET` | `/api/v1/hr/employee-clearance/{headerId}` | Session | Yes | No |
| `PUT` | `/api/v1/hr/employee-clearance/{headerId}` | Session | Yes | Yes |
| `GET` | `/api/v1/hr/employee-clearance/lookups/approvers` | Session | Yes | No |
| `GET` | `/api/v1/hr/employee-clearance/lookups/computer-destinations` | Session | Yes | No |
| `GET` | `/api/v1/hr/employee-clearance/lookups/employees` | Session | Yes | No |
| `GET` | `/api/v1/hr/employee-clearance/lookups/employees/{empNo}` | Session | Yes | No |
| `GET` | `/api/v1/hr/employee-of-the-month` | Session | Yes | No |
| `POST` | `/api/v1/hr/employee-of-the-month` | Session | Yes | Yes |
| `DELETE` | `/api/v1/hr/employee-of-the-month/{headerId}` | Session | Yes | Yes |
| `GET` | `/api/v1/hr/employee-of-the-month/{headerId}` | Session | Yes | No |
| `PUT` | `/api/v1/hr/employee-of-the-month/{headerId}` | Session | Yes | Yes |
| `POST` | `/api/v1/hr/employee-of-the-month/counts` | Session | Yes | Yes |
| `GET` | `/api/v1/hr/employee-of-the-month/lookups/criteria` | Session | Yes | No |
| `GET` | `/api/v1/hr/employee-of-the-month/lookups/employees` | Session | Yes | No |
| `GET` | `/api/v1/hr/employee-of-the-month/lookups/requestor` | Session | Yes | No |
| `GET` | `/api/v1/hr/employee-of-the-month/spotlight` | Session | Yes | No |
| `GET` | `/api/v1/hr/employment-offers` | Session | Yes | No |
| `POST` | `/api/v1/hr/employment-offers` | Session | Yes | Yes |
| `DELETE` | `/api/v1/hr/employment-offers/{headerId}` | Session | Yes | Yes |
| `GET` | `/api/v1/hr/employment-offers/{headerId}` | Session | Yes | No |
| `PUT` | `/api/v1/hr/employment-offers/{headerId}` | Session | Yes | Yes |
| `POST` | `/api/v1/hr/employment-offers/{headerId}/accept` | Session | Yes | Yes |
| `GET` | `/api/v1/hr/employment-offers/{headerId}/onboarding` | Check Router | No | No |
| `POST` | `/api/v1/hr/employment-offers/{headerId}/send` | Session | Yes | Yes |
| `GET` | `/api/v1/hr/employment-offers/{headerId}/versions` | Session | Yes | No |
| `GET` | `/api/v1/hr/employment-offers/{headerId}/versions/{versionNo}` | Session | Yes | No |
| `POST` | `/api/v1/hr/employment-offers/counts` | Session | Yes | Yes |
| `GET` | `/api/v1/hr/employment-offers/lookups/allowances` | Session | Yes | No |
| `GET` | `/api/v1/hr/employment-offers/lookups/business-units` | Session | Yes | No |
| `GET` | `/api/v1/hr/employment-offers/lookups/candidates` | Session | Yes | No |
| `GET` | `/api/v1/hr/employment-offers/lookups/hijri-date` | Session | Yes | No |
| `GET` | `/api/v1/hr/employment-offers/lookups/number-to-arabic` | Session | Yes | No |
| `GET` | `/api/v1/hr/employment-offers/lookups/salary-band` | Session | Yes | No |
| `GET` | `/api/v1/hr/employment-offers/lookups/titles` | Session | Yes | No |
| `GET` | `/api/v1/hr/interview-assessments` | Session | Yes | No |
| `POST` | `/api/v1/hr/interview-assessments` | Session | Yes | Yes |
| `DELETE` | `/api/v1/hr/interview-assessments/{headerId}` | Session | Yes | Yes |
| `GET` | `/api/v1/hr/interview-assessments/{headerId}` | Session | Yes | No |
| `PUT` | `/api/v1/hr/interview-assessments/{headerId}` | Session | Yes | Yes |
| `POST` | `/api/v1/hr/interview-assessments/{headerId}/submit` | Session | Yes | Yes |
| `POST` | `/api/v1/hr/interview-assessments/counts` | Session | Yes | Yes |
| `GET` | `/api/v1/hr/interview-assessments/lookups/candidate-sources` | Session | Yes | No |
| `GET` | `/api/v1/hr/interview-assessments/lookups/employees` | Session | Yes | No |
| `GET` | `/api/v1/hr/interview-assessments/lookups/nationalities` | Session | Yes | No |
| `GET` | `/api/v1/hr/interview-assessments/lookups/payroll-units` | Session | Yes | No |
| `GET` | `/api/v1/hr/interview-assessments/lookups/requisitions` | Session | Yes | No |
| `GET` | `/api/v1/hr/orientation-trainings` | Session | Yes | No |
| `POST` | `/api/v1/hr/orientation-trainings` | Session | Yes | Yes |
| `DELETE` | `/api/v1/hr/orientation-trainings/{headerId}` | Session | Yes | Yes |
| `GET` | `/api/v1/hr/orientation-trainings/{headerId}` | Session | Yes | No |
| `PUT` | `/api/v1/hr/orientation-trainings/{headerId}` | Session | Yes | Yes |
| `DELETE` | `/api/v1/hr/orientation-trainings/{headerId}/lines/{lineId}` | Session | Yes | Yes |
| `PUT` | `/api/v1/hr/orientation-trainings/{headerId}/lines/{lineId}/delegate` | Check Router | No | Yes |
| `PUT` | `/api/v1/hr/orientation-trainings/{headerId}/lines/{lineId}/outcome` | Check Router | No | Yes |
| `PUT` | `/api/v1/hr/orientation-trainings/{headerId}/lines/{lineId}/reschedule` | Check Router | No | Yes |
| `POST` | `/api/v1/hr/orientation-trainings/{headerId}/submit` | Session | Yes | Yes |
| `GET` | `/api/v1/hr/orientation-trainings/activities/mine` | Check Router | No | No |
| `GET` | `/api/v1/hr/orientation-trainings/activities/trainers` | Check Router | No | No |
| `POST` | `/api/v1/hr/orientation-trainings/counts` | Session | Yes | Yes |
| `GET` | `/api/v1/hr/orientation-trainings/lookups/employee-details` | Session | Yes | No |
| `GET` | `/api/v1/hr/orientation-trainings/lookups/employees` | Session | Yes | No |
| `GET` | `/api/v1/hr/orientation-trainings/lookups/flag` | Session | Yes | No |
| `GET` | `/api/v1/hr/orientation-trainings/lookups/managers` | Session | Yes | No |
| `GET` | `/api/v1/hr/orientation-trainings/lookups/skills` | Session | Yes | No |
| `GET` | `/api/v1/hr/performance-appraisals` | Session | Yes | No |
| `POST` | `/api/v1/hr/performance-appraisals` | Session | Yes | Yes |
| `DELETE` | `/api/v1/hr/performance-appraisals/{headerId}` | Session | Yes | Yes |
| `GET` | `/api/v1/hr/performance-appraisals/{headerId}` | Session | Yes | No |
| `PUT` | `/api/v1/hr/performance-appraisals/{headerId}` | Session | Yes | Yes |
| `PUT` | `/api/v1/hr/performance-appraisals/{headerId}/employee-remarks` | Session | Yes | Yes |
| `POST` | `/api/v1/hr/performance-appraisals/counts` | Session | Yes | Yes |
| `GET` | `/api/v1/hr/performance-appraisals/lookups/employees` | Session | Yes | No |
| `GET` | `/api/v1/hr/performance-appraisals/lookups/employees/{name}` | Session | Yes | No |
| `GET` | `/api/v1/hr/performance-appraisals/lookups/grade-stats` | Session | Yes | No |
| `GET` | `/api/v1/hr/performance-appraisals/lookups/requestor` | Session | Yes | No |
| `GET` | `/api/v1/hr/personnel-record-changes` | Session | Yes | No |
| `POST` | `/api/v1/hr/personnel-record-changes` | Session | Yes | Yes |
| `DELETE` | `/api/v1/hr/personnel-record-changes/{headerId}` | Session | Yes | Yes |
| `GET` | `/api/v1/hr/personnel-record-changes/{headerId}` | Session | Yes | No |
| `PUT` | `/api/v1/hr/personnel-record-changes/{headerId}` | Session | Yes | Yes |
| `GET` | `/api/v1/hr/personnel-record-changes/lookups/employees` | Session | Yes | No |
| `GET` | `/api/v1/hr/personnel-record-changes/lookups/employees/{empNo}` | Session | Yes | No |
| `GET` | `/api/v1/hr/personnel-record-changes/lookups/positions` | Session | Yes | No |
| `GET` | `/api/v1/hr/probation-evaluations` | Session | Yes | No |
| `POST` | `/api/v1/hr/probation-evaluations` | Session | Yes | Yes |
| `DELETE` | `/api/v1/hr/probation-evaluations/{headerId}` | Session | Yes | Yes |
| `GET` | `/api/v1/hr/probation-evaluations/{headerId}` | Session | Yes | No |
| `PUT` | `/api/v1/hr/probation-evaluations/{headerId}` | Session | Yes | Yes |
| `POST` | `/api/v1/hr/probation-evaluations/{headerId}/submit` | Session | Yes | Yes |
| `POST` | `/api/v1/hr/probation-evaluations/counts` | Session | Yes | Yes |
| `GET` | `/api/v1/hr/probation-evaluations/lookups/criteria` | Session | Yes | No |
| `GET` | `/api/v1/hr/probation-evaluations/lookups/due` | Check Router | No | No |
| `GET` | `/api/v1/hr/probation-evaluations/lookups/employee-details` | Session | Yes | No |
| `GET` | `/api/v1/hr/probation-evaluations/lookups/employees` | Session | Yes | No |
| `GET` | `/api/v1/hr/probation-evaluations/lookups/form-types` | Session | Yes | No |
| `GET` | `/api/v1/hr/probation-evaluations/lookups/new-hire` | Check Router | No | No |
| `GET` | `/api/v1/hr/probation-evaluations/lookups/requestor` | Session | Yes | No |
| `GET` | `/api/v1/hr/reports/periodwise-employees` | Session | Yes | No |
| `GET` | `/api/v1/hr/reports/periodwise-employees/lookups/departments` | Session | Yes | No |
| `GET` | `/api/v1/hr/requisitions` | Session | Yes | No |
| `POST` | `/api/v1/hr/requisitions` | Session | Yes | Yes |
| `DELETE` | `/api/v1/hr/requisitions/{requisitionId}` | Session | Yes | Yes |
| `GET` | `/api/v1/hr/requisitions/{requisitionId}` | Session | Yes | No |
| `PUT` | `/api/v1/hr/requisitions/{requisitionId}` | Session | Yes | Yes |
| `GET` | `/api/v1/hr/requisitions/{requisitionId}/approval` | Session | Yes | No |
| `POST` | `/api/v1/hr/requisitions/{requisitionId}/attachments` | Session | Yes | Yes |
| `DELETE` | `/api/v1/hr/requisitions/{requisitionId}/attachments/{attachmentId}` | Session | Yes | Yes |
| `GET` | `/api/v1/hr/requisitions/{requisitionId}/attachments/{attachmentId}` | Check Router | No | No |
| `POST` | `/api/v1/hr/requisitions/{requisitionId}/recruitment-status` | Session | Yes | Yes |
| `POST` | `/api/v1/hr/requisitions/{requisitionId}/submit` | Session | Yes | Yes |
| `POST` | `/api/v1/hr/requisitions/counts` | Session | Yes | Yes |
| `GET` | `/api/v1/hr/requisitions/lookups/budget` | Session | Yes | No |
| `GET` | `/api/v1/hr/requisitions/lookups/capabilities` | Session | Yes | No |
| `GET` | `/api/v1/hr/requisitions/lookups/departments` | Session | Yes | No |
| `GET` | `/api/v1/hr/requisitions/lookups/duplicate-check` | Session | Yes | No |
| `GET` | `/api/v1/hr/requisitions/lookups/filter-options` | Session | Yes | No |
| `GET` | `/api/v1/hr/requisitions/lookups/job-titles` | Session | Yes | No |
| `GET` | `/api/v1/hr/requisitions/lookups/replacement-for` | Session | Yes | No |
| `GET` | `/api/v1/hr/requisitions/lookups/requestor` | Session | Yes | No |
| `GET` | `/api/v1/hr/requisitions/lookups/sections` | Session | Yes | No |
| `GET` | `/api/v1/hr/tourist-visa-letters` | Session | Yes | No |
| `POST` | `/api/v1/hr/tourist-visa-letters` | Session | Yes | Yes |
| `DELETE` | `/api/v1/hr/tourist-visa-letters/{uuid}` | Session | Yes | Yes |
| `GET` | `/api/v1/hr/tourist-visa-letters/{uuid}` | Session | Yes | No |
| `PUT` | `/api/v1/hr/tourist-visa-letters/{uuid}` | Session | Yes | Yes |
| `GET` | `/api/v1/hr/tourist-visa-letters/{uuid}/print` | Session | Yes | No |
| `GET` | `/api/v1/hr/tourist-visa-letters/lookups/approvers` | Session | Yes | No |
| `GET` | `/api/v1/hr/tourist-visa-letters/lookups/countries` | Session | Yes | No |
| `GET` | `/api/v1/hr/tourist-visa-letters/lookups/countries/{country}/arabic` | Session | Yes | No |
| `GET` | `/api/v1/hr/tourist-visa-letters/lookups/employees` | Session | Yes | No |
| `GET` | `/api/v1/hr/tourist-visa-letters/lookups/employees/{empNo}` | Session | Yes | No |
| `GET` | `/api/v1/hr/transfer-requests` | Session | Yes | No |
| `POST` | `/api/v1/hr/transfer-requests` | Session | Yes | Yes |
| `DELETE` | `/api/v1/hr/transfer-requests/{headerId}` | Session | Yes | Yes |
| `GET` | `/api/v1/hr/transfer-requests/{headerId}` | Session | Yes | No |
| `PUT` | `/api/v1/hr/transfer-requests/{headerId}` | Session | Yes | Yes |
| `GET` | `/api/v1/hr/transfer-requests/lookups/blood-types` | Session | Yes | No |
| `GET` | `/api/v1/hr/transfer-requests/lookups/departments` | Session | Yes | No |
| `GET` | `/api/v1/hr/transfer-requests/lookups/directors` | Session | Yes | No |
| `GET` | `/api/v1/hr/transfer-requests/lookups/employees` | Session | Yes | No |
| `GET` | `/api/v1/hr/transfer-requests/lookups/employees/{name}` | Session | Yes | No |
| `GET` | `/api/v1/hr/transfer-requests/lookups/jobs` | Session | Yes | No |
| `GET` | `/api/v1/hr/transfer-requests/lookups/requestor` | Session | Yes | No |
| `GET` | `/api/v1/hr/transfer-requests/lookups/sections` | Session | Yes | No |
| `GET` | `/api/v1/hr/warning-letters` | Session | Yes | No |
| `POST` | `/api/v1/hr/warning-letters` | Session | Yes | Yes |
| `DELETE` | `/api/v1/hr/warning-letters/{id}` | Session | Yes | Yes |
| `GET` | `/api/v1/hr/warning-letters/{id}` | Session | Yes | No |
| `PUT` | `/api/v1/hr/warning-letters/{id}` | Session | Yes | Yes |
| `GET` | `/api/v1/hr/warning-letters/{id}/print` | Session | Yes | No |
| `GET` | `/api/v1/hr/warning-letters/lookups/employee/{empNo}` | Session | Yes | No |
| `GET` | `/api/v1/hr/warning-letters/lookups/employees` | Session | Yes | No |
| `GET` | `/api/v1/ideas` | Session | Yes | No |
| `POST` | `/api/v1/ideas` | Session | Yes | Yes |
| `DELETE` | `/api/v1/ideas/{headerId}` | Session | Yes | Yes |
| `GET` | `/api/v1/ideas/{headerId}` | Session | Yes | No |
| `PUT` | `/api/v1/ideas/{headerId}` | Session | Yes | Yes |
| `POST` | `/api/v1/ideas/{headerId}/attachments` | Session | Yes | Yes |
| `DELETE` | `/api/v1/ideas/{headerId}/attachments/{attachmentId}` | Session | Yes | Yes |
| `POST` | `/api/v1/ideas/{headerId}/feasibility` | Session | Yes | Yes |
| `GET` | `/api/v1/ideas/lookups/categories` | Session | Yes | No |
| `GET` | `/api/v1/ideas/lookups/divisions` | Session | Yes | No |
| `GET` | `/api/v1/ideas/lookups/employees` | Session | Yes | No |
| `GET` | `/api/v1/ideas/lookups/employees/{empNo}` | Session | Yes | No |
| `GET` | `/api/v1/production-planning/material-disposal` | Session | Yes | No |
| `POST` | `/api/v1/production-planning/material-disposal` | Session | Yes | Yes |
| `GET` | `/api/v1/production-planning/material-disposal/{headerId}` | Session | Yes | No |
| `PUT` | `/api/v1/production-planning/material-disposal/{headerId}` | Session | Yes | Yes |
| `GET` | `/api/v1/production-planning/material-disposal/{headerId}/attachments/{attachmentId}` | Session | Yes | No |
| `GET` | `/api/v1/production-planning/material-disposal/inventory` | Session | Yes | No |
| `GET` | `/api/v1/production-planning/material-recycle` | Session | Yes | No |
| `POST` | `/api/v1/production-planning/material-recycle` | Session | Yes | Yes |
| `GET` | `/api/v1/production-planning/material-recycle/{headerId}` | Session | Yes | No |
| `PUT` | `/api/v1/production-planning/material-recycle/{headerId}` | Session | Yes | Yes |
| `GET` | `/api/v1/production-planning/material-recycle/{headerId}/attachments/{attachmentId}` | Session | Yes | No |
| `GET` | `/api/v1/production-planning/material-recycle/inventory` | Session | Yes | No |
| `GET` | `/api/v1/production-planning/overtime-register` | Session | Yes | No |
| `GET` | `/api/v1/production-planning/overtime-register/employees` | Session | Yes | No |
| `GET` | `/api/v1/production-planning/overtime-register/filters` | Session | Yes | No |
| `GET` | `/api/v1/production-planning/overtime-requisition` | Session | Yes | No |
| `POST` | `/api/v1/production-planning/overtime-requisition` | Session | Yes | Yes |
| `GET` | `/api/v1/production-planning/overtime-requisition/{headerId}` | Session | Yes | No |
| `PUT` | `/api/v1/production-planning/overtime-requisition/{headerId}` | Session | Yes | Yes |
| `GET` | `/api/v1/production-planning/overtime-requisition/employees` | Session | Yes | No |
| `GET` | `/api/v1/projects/charters` | Session | Yes | No |
| `POST` | `/api/v1/projects/charters` | Session | Yes | Yes |
| `DELETE` | `/api/v1/projects/charters/{headerId}` | Session | Yes | Yes |
| `GET` | `/api/v1/projects/charters/{headerId}` | Session | Yes | No |
| `PUT` | `/api/v1/projects/charters/{headerId}` | Session | Yes | Yes |
| `GET` | `/api/v1/projects/charters/{headerId}/reward` | Session | Yes | No |
| `PUT` | `/api/v1/projects/charters/{headerId}/reward` | Session | Yes | Yes |
| `GET` | `/api/v1/projects/charters/lookups/employees` | Session | Yes | No |
| `GET` | `/api/v1/projects/charters/lookups/employees/{empNo}` | Session | Yes | No |
| `GET` | `/api/v1/projects/charters/lookups/ideas` | Session | Yes | No |
| `GET` | `/api/v1/projects/charters/lookups/ideas/{ideaId}` | Session | Yes | No |
| `POST` | `/api/v1/public/employment-offers/accept` | Check Router | No | Yes |
| `POST` | `/api/v1/public/employment-offers/view` | Check Router | No | Yes |
| `GET` | `/api/v1/quality-technical/tool-trials` | Session | Yes | No |
| `POST` | `/api/v1/quality-technical/tool-trials` | Session | Yes | Yes |
| `GET` | `/api/v1/quality-technical/tool-trials/{id}` | Session | Yes | No |
| `PUT` | `/api/v1/quality-technical/tool-trials/{id}` | Session | Yes | Yes |
| `PUT` | `/api/v1/quality-technical/tool-trials/{id}/consumption` | Session | Yes | Yes |
| `POST` | `/api/v1/quality-technical/tool-trials/{id}/files` | Session | Yes | Yes |
| `DELETE` | `/api/v1/quality-technical/tool-trials/{id}/files/{fileId}` | Session | Yes | Yes |
| `GET` | `/api/v1/quality-technical/tool-trials/{id}/files/{fileId}` | Session | Yes | No |
| `POST` | `/api/v1/quality-technical/tool-trials/{id}/revisions` | Session | Yes | Yes |
| `POST` | `/api/v1/quality-technical/tool-trials/{id}/submit` | Session | Yes | Yes |
| `GET` | `/api/v1/quality-technical/tool-trials/lookups` | Session | Yes | No |
| `GET` | `/api/v1/quality-technical/trials` | Session | Yes | No |
| `POST` | `/api/v1/quality-technical/trials` | Session | Yes | Yes |
| `GET` | `/api/v1/quality-technical/trials/{id}` | Session | Yes | No |
| `PUT` | `/api/v1/quality-technical/trials/{id}` | Session | Yes | Yes |
| `PUT` | `/api/v1/quality-technical/trials/{id}/consumption` | Session | Yes | Yes |
| `POST` | `/api/v1/quality-technical/trials/{id}/files` | Session | Yes | Yes |
| `DELETE` | `/api/v1/quality-technical/trials/{id}/files/{fileId}` | Session | Yes | Yes |
| `GET` | `/api/v1/quality-technical/trials/{id}/files/{fileId}` | Session | Yes | No |
| `POST` | `/api/v1/quality-technical/trials/{id}/revisions` | Session | Yes | Yes |
| `POST` | `/api/v1/quality-technical/trials/{id}/submit` | Session | Yes | Yes |
| `GET` | `/api/v1/quality-technical/trials/lookups` | Session | Yes | No |
| `GET` | `/api/v1/quality-technical/validations` | Session | Yes | No |
| `POST` | `/api/v1/quality-technical/validations` | Session | Yes | Yes |
| `GET` | `/api/v1/quality-technical/validations/{id}` | Session | Yes | No |
| `PUT` | `/api/v1/quality-technical/validations/{id}` | Session | Yes | Yes |
| `PUT` | `/api/v1/quality-technical/validations/{id}/consumption` | Session | Yes | Yes |
| `POST` | `/api/v1/quality-technical/validations/{id}/files` | Session | Yes | Yes |
| `DELETE` | `/api/v1/quality-technical/validations/{id}/files/{fileId}` | Session | Yes | Yes |
| `GET` | `/api/v1/quality-technical/validations/{id}/files/{fileId}` | Session | Yes | No |
| `POST` | `/api/v1/quality-technical/validations/{id}/revisions` | Session | Yes | Yes |
| `POST` | `/api/v1/quality-technical/validations/{id}/submit` | Session | Yes | Yes |
| `GET` | `/api/v1/quality-technical/validations/lookups` | Session | Yes | No |
| `GET` | `/api/v1/salary-certificates` | Session | Yes | No |
| `POST` | `/api/v1/salary-certificates` | Session | Yes | Yes |
| `GET` | `/api/v1/salary-certificates-ar` | Session | Yes | No |
| `POST` | `/api/v1/salary-certificates-ar` | Session | Yes | Yes |
| `DELETE` | `/api/v1/salary-certificates-ar/{id}` | Session | Yes | Yes |
| `GET` | `/api/v1/salary-certificates-ar/{id}` | Session | Yes | No |
| `PUT` | `/api/v1/salary-certificates-ar/{id}` | Session | Yes | Yes |
| `GET` | `/api/v1/salary-certificates-ar/{id}/print` | Session | Yes | No |
| `GET` | `/api/v1/salary-certificates-ar/lookups/approvers` | Session | Yes | No |
| `GET` | `/api/v1/salary-certificates-ar/lookups/employee-numbers` | Session | Yes | No |
| `GET` | `/api/v1/salary-certificates-ar/lookups/employees/{empNo}` | Session | Yes | No |
| `DELETE` | `/api/v1/salary-certificates/{id}` | Session | Yes | Yes |
| `GET` | `/api/v1/salary-certificates/{id}` | Session | Yes | No |
| `PUT` | `/api/v1/salary-certificates/{id}` | Session | Yes | Yes |
| `GET` | `/api/v1/salary-certificates/{id}/print` | Session | Yes | No |
| `GET` | `/api/v1/salary-certificates/lookups/approvers` | Session | Yes | No |
| `GET` | `/api/v1/salary-certificates/lookups/employee-numbers` | Session | Yes | No |
| `GET` | `/api/v1/salary-certificates/lookups/employees/{empNo}` | Session | Yes | No |
| `GET` | `/api/v1/survey/meta` | Public | Yes | No |
| `GET` | `/api/v1/survey/reports/category-department` | Session | Yes | No |
| `POST` | `/api/v1/survey/reports/category-score` | Session | Yes | Yes |
| `POST` | `/api/v1/survey/reports/distribution` | Session | Yes | Yes |
| `GET` | `/api/v1/survey/reports/filters` | Session | Yes | No |
| `POST` | `/api/v1/survey/reports/question-filters` | Session | Yes | Yes |
| `GET` | `/api/v1/survey/reports/questions` | Session | Yes | No |
| `POST` | `/api/v1/survey/reports/yearwise` | Session | Yes | Yes |
| `GET` | `/api/v1/survey/responses` | Session | Yes | No |
| `POST` | `/api/v1/survey/responses` | Public | Yes | Yes |
| `DELETE` | `/api/v1/survey/responses/{headerId}` | Session | Yes | Yes |
| `GET` | `/api/v1/survey/responses/{headerId}` | Session | Yes | No |
| `GET` | `/api/v1/users` | Session | Yes | No |
| `POST` | `/api/v1/users` | Session | Yes | Yes |
| `GET` | `/api/v1/users/{userId}` | Session | Yes | No |
| `POST` | `/api/v1/users/{userId}/activate` | Session | Yes | Yes |
| `POST` | `/api/v1/users/{userId}/disable` | Session | Yes | Yes |
| `POST` | `/api/v1/users/{userId}/password-setup` | Session | Yes | Yes |
| `POST` | `/api/v1/users/{userId}/recovery` | Session | Yes | Yes |
| `DELETE` | `/api/v1/users/{userId}/sessions` | Session | Yes | Yes |
| `DELETE` | `/api/v1/users/{userId}/sessions/{sessionId}` | Session | Yes | Yes |
| `GET` | `/api/v1/users/candidates` | Session | Yes | No |
| `GET` | `/api/v1/workflow-manager/data-sources` | Session | Yes | No |
| `POST` | `/api/v1/workflow-manager/data-sources` | Session | Yes | Yes |
| `GET` | `/api/v1/workflow-manager/data-sources/{sourceId}` | Session | Yes | No |
| `PUT` | `/api/v1/workflow-manager/data-sources/{sourceId}` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-manager/data-sources/{sourceId}/activate` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-manager/data-sources/{sourceId}/deactivate` | Session | Yes | Yes |
| `GET` | `/api/v1/workflow-manager/data-sources/{sourceId}/dictionary` | Session | Yes | No |
| `GET` | `/api/v1/workflow-manager/data-sources/{sourceId}/mapping-versions` | Session | Yes | No |
| `POST` | `/api/v1/workflow-manager/data-sources/{sourceId}/mapping-versions` | Session | Yes | Yes |
| `DELETE` | `/api/v1/workflow-manager/data-sources/{sourceId}/mapping-versions/{versionId}` | Session | Yes | Yes |
| `GET` | `/api/v1/workflow-manager/data-sources/{sourceId}/mapping-versions/{versionId}` | Session | Yes | No |
| `PUT` | `/api/v1/workflow-manager/data-sources/{sourceId}/mapping-versions/{versionId}` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-manager/data-sources/{sourceId}/mapping-versions/{versionId}/clone` | Session | Yes | Yes |
| `GET` | `/api/v1/workflow-manager/data-sources/{sourceId}/mapping-versions/{versionId}/drift` | Session | Yes | No |
| `POST` | `/api/v1/workflow-manager/data-sources/{sourceId}/mapping-versions/{versionId}/revalidate` | Session | Yes | Yes |
| `GET` | `/api/v1/workflow-manager/data-sources/{sourceId}/versions` | Session | Yes | No |
| `GET` | `/api/v1/workflow-manager/forms` | Session | Yes | No |
| `POST` | `/api/v1/workflow-manager/forms` | Session | Yes | Yes |
| `GET` | `/api/v1/workflow-manager/forms/{formId}` | Session | Yes | No |
| `PUT` | `/api/v1/workflow-manager/forms/{formId}` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-manager/forms/{formId}/activate` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-manager/forms/{formId}/deactivate` | Session | Yes | Yes |
| `GET` | `/api/v1/workflow-manager/forms/{formId}/versions` | Session | Yes | No |
| `GET` | `/api/v1/workflow-manager/lookups/modules` | Session | Yes | No |
| `GET` | `/api/v1/workflow-manager/lookups/source-objects` | Session | Yes | No |
| `GET` | `/api/v1/workflow-manager/lookups/source-policy` | Session | Yes | No |
| `GET` | `/api/v1/workflow-manager/overview` | Session | Yes | No |
| `GET` | `/api/v1/workflow-v2/delegations` | Session | Yes | No |
| `POST` | `/api/v1/workflow-v2/delegations` | Session | Yes | Yes |
| `GET` | `/api/v1/workflow-v2/delegations/{delegationId}` | Session | Yes | No |
| `PUT` | `/api/v1/workflow-v2/delegations/{delegationId}` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/delegations/{delegationId}/revoke` | Session | Yes | Yes |
| `GET` | `/api/v1/workflow-v2/delegations/options` | Session | Yes | No |
| `GET` | `/api/v1/workflow-v2/delegations/people` | Session | Yes | No |
| `GET` | `/api/v1/workflow-v2/exceptions` | Session | Yes | No |
| `POST` | `/api/v1/workflow-v2/exceptions/{exceptionId}/close` | Session | Yes | Yes |
| `GET` | `/api/v1/workflow-v2/forms` | Session | Yes | No |
| `POST` | `/api/v1/workflow-v2/forms` | Session | Yes | Yes |
| `DELETE` | `/api/v1/workflow-v2/forms/{formId}` | Session | Yes | Yes |
| `GET` | `/api/v1/workflow-v2/forms/{formId}` | Session | Yes | No |
| `PUT` | `/api/v1/workflow-v2/forms/{formId}` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/forms/{formId}/activate` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/forms/{formId}/deactivate` | Session | Yes | Yes |
| `GET` | `/api/v1/workflow-v2/forms/{formId}/mappings` | Session | Yes | No |
| `POST` | `/api/v1/workflow-v2/forms/{formId}/mappings` | Session | Yes | Yes |
| `DELETE` | `/api/v1/workflow-v2/forms/{formId}/mappings/{mappingId}` | Session | Yes | Yes |
| `GET` | `/api/v1/workflow-v2/forms/{formId}/mappings/{mappingId}` | Session | Yes | No |
| `PUT` | `/api/v1/workflow-v2/forms/{formId}/mappings/{mappingId}` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/forms/{formId}/mappings/{mappingId}/approve` | Session | Yes | Yes |
| `GET` | `/api/v1/workflow-v2/forms/{formId}/mappings/{mappingId}/history` | Session | Yes | No |
| `POST` | `/api/v1/workflow-v2/forms/{formId}/mappings/{mappingId}/preview` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/forms/{formId}/mappings/{mappingId}/publish` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/forms/{formId}/mappings/{mappingId}/publish-now` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/forms/{formId}/mappings/{mappingId}/request-changes` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/forms/{formId}/mappings/{mappingId}/retire` | Session | Yes | Yes |
| `GET` | `/api/v1/workflow-v2/forms/{formId}/mappings/{mappingId}/sample-keys` | Session | Yes | No |
| `POST` | `/api/v1/workflow-v2/forms/{formId}/mappings/{mappingId}/submit` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/forms/{formId}/mappings/{mappingId}/withdraw` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/forms/{formId}/runtime/disable` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/forms/{formId}/runtime/enable` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/hubs/{formCode}` | Session | Yes | Yes |
| `GET` | `/api/v1/workflow-v2/lookups/approver-list/check` | Session | Yes | No |
| `GET` | `/api/v1/workflow-v2/lookups/employees` | Session | Yes | No |
| `GET` | `/api/v1/workflow-v2/lookups/form-codes` | Session | Yes | No |
| `GET` | `/api/v1/workflow-v2/lookups/form-fields/{formId}` | Session | Yes | No |
| `GET` | `/api/v1/workflow-v2/lookups/modules` | Session | Yes | No |
| `GET` | `/api/v1/workflow-v2/lookups/resolvers` | Session | Yes | No |
| `GET` | `/api/v1/workflow-v2/lookups/roles` | Session | Yes | No |
| `GET` | `/api/v1/workflow-v2/lookups/source-objects` | Session | Yes | No |
| `GET` | `/api/v1/workflow-v2/lookups/source-objects/{objectName}` | Session | Yes | No |
| `GET` | `/api/v1/workflow-v2/lookups/source-objects/{objectName}/columns/{column}/values` | Session | Yes | No |
| `GET` | `/api/v1/workflow-v2/lookups/template-vocabulary` | Session | Yes | No |
| `GET` | `/api/v1/workflow-v2/monitor/export` | Session | Yes | No |
| `GET` | `/api/v1/workflow-v2/monitor/requests` | Session | Yes | No |
| `GET` | `/api/v1/workflow-v2/monitor/summary` | Session | Yes | No |
| `GET` | `/api/v1/workflow-v2/my/delegations` | Session | Yes | No |
| `POST` | `/api/v1/workflow-v2/my/delegations` | Session | Yes | Yes |
| `GET` | `/api/v1/workflow-v2/my/delegations/{delegationId}` | Session | Yes | No |
| `PUT` | `/api/v1/workflow-v2/my/delegations/{delegationId}` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/my/delegations/{delegationId}/revoke` | Session | Yes | Yes |
| `GET` | `/api/v1/workflow-v2/my/delegations/options` | Session | Yes | No |
| `GET` | `/api/v1/workflow-v2/my/delegations/people` | Session | Yes | No |
| `GET` | `/api/v1/workflow-v2/notifications` | Session | Yes | No |
| `POST` | `/api/v1/workflow-v2/notifications/{notificationId}/read` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/notifications/read-all` | Session | Yes | Yes |
| `GET` | `/api/v1/workflow-v2/notifications/unread-count` | Session | Yes | No |
| `GET` | `/api/v1/workflow-v2/outbox` | Session | Yes | No |
| `POST` | `/api/v1/workflow-v2/outbox/{outboxId}/cancel` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/outbox/{outboxId}/retry` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/outbox/send-pending` | Session | Yes | Yes |
| `GET` | `/api/v1/workflow-v2/outbox/summary` | Session | Yes | No |
| `GET` | `/api/v1/workflow-v2/overview` | Session | Yes | No |
| `GET` | `/api/v1/workflow-v2/record-workflow` | Session | Yes | No |
| `POST` | `/api/v1/workflow-v2/record-workflow/submit` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/recovery/run-sla` | Session | Yes | Yes |
| `GET` | `/api/v1/workflow-v2/requests/{instanceId}` | Session | Yes | No |
| `POST` | `/api/v1/workflow-v2/requests/{instanceId}/cancel` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/requests/{instanceId}/fyi-read` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/rfis/{rfiId}/answer` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/rfis/{rfiId}/withdraw` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/tasks/{taskId}/decision` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/tasks/{taskId}/rfi` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/tasks/{taskId}/transfer` | Session | Yes | Yes |
| `GET` | `/api/v1/workflow-v2/templates` | Session | Yes | No |
| `POST` | `/api/v1/workflow-v2/templates` | Session | Yes | Yes |
| `DELETE` | `/api/v1/workflow-v2/templates/{templateId}` | Session | Yes | Yes |
| `GET` | `/api/v1/workflow-v2/templates/{templateId}` | Session | Yes | No |
| `PUT` | `/api/v1/workflow-v2/templates/{templateId}` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/templates/{templateId}/activate` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/templates/{templateId}/apply-global` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/templates/{templateId}/deactivate` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/templates/{templateId}/versions` | Session | Yes | Yes |
| `DELETE` | `/api/v1/workflow-v2/templates/{templateId}/versions/{versionId}` | Session | Yes | Yes |
| `GET` | `/api/v1/workflow-v2/templates/{templateId}/versions/{versionId}` | Session | Yes | No |
| `PUT` | `/api/v1/workflow-v2/templates/{templateId}/versions/{versionId}` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/templates/{templateId}/versions/{versionId}/approve` | Session | Yes | Yes |
| `GET` | `/api/v1/workflow-v2/templates/{templateId}/versions/{versionId}/history` | Session | Yes | No |
| `POST` | `/api/v1/workflow-v2/templates/{templateId}/versions/{versionId}/preview` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/templates/{templateId}/versions/{versionId}/publish` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/templates/{templateId}/versions/{versionId}/publish-now` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/templates/{templateId}/versions/{versionId}/request-changes` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/templates/{templateId}/versions/{versionId}/retire` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/templates/{templateId}/versions/{versionId}/submit` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/templates/{templateId}/versions/{versionId}/test-send` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/templates/{templateId}/versions/{versionId}/withdraw` | Session | Yes | Yes |
| `GET` | `/api/v1/workflow-v2/templates/global` | Session | Yes | No |
| `POST` | `/api/v1/workflow-v2/templates/global-standard` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/templates/preview-draft` | Session | Yes | Yes |
| `GET` | `/api/v1/workflow-v2/workflows` | Session | Yes | No |
| `POST` | `/api/v1/workflow-v2/workflows` | Session | Yes | Yes |
| `DELETE` | `/api/v1/workflow-v2/workflows/{workflowId}` | Session | Yes | Yes |
| `GET` | `/api/v1/workflow-v2/workflows/{workflowId}` | Session | Yes | No |
| `PUT` | `/api/v1/workflow-v2/workflows/{workflowId}` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/workflows/{workflowId}/activate` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/workflows/{workflowId}/clone` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/workflows/{workflowId}/deactivate` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/workflows/{workflowId}/versions` | Session | Yes | Yes |
| `DELETE` | `/api/v1/workflow-v2/workflows/{workflowId}/versions/{versionId}` | Session | Yes | Yes |
| `GET` | `/api/v1/workflow-v2/workflows/{workflowId}/versions/{versionId}` | Session | Yes | No |
| `PUT` | `/api/v1/workflow-v2/workflows/{workflowId}/versions/{versionId}` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/workflows/{workflowId}/versions/{versionId}/approve` | Session | Yes | Yes |
| `GET` | `/api/v1/workflow-v2/workflows/{workflowId}/versions/{versionId}/history` | Session | Yes | No |
| `POST` | `/api/v1/workflow-v2/workflows/{workflowId}/versions/{versionId}/publish` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/workflows/{workflowId}/versions/{versionId}/publish-now` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/workflows/{workflowId}/versions/{versionId}/request-changes` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/workflows/{workflowId}/versions/{versionId}/resolve` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/workflows/{workflowId}/versions/{versionId}/retire` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/workflows/{workflowId}/versions/{versionId}/simulate` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/workflows/{workflowId}/versions/{versionId}/submit` | Session | Yes | Yes |
| `POST` | `/api/v1/workflow-v2/workflows/{workflowId}/versions/{versionId}/withdraw` | Session | Yes | Yes |
| `GET` | `/api/v1/workflow-v2/worklist` | Session | Yes | No |
| `GET` | `/api/v1/workflow-v2/worklist/people` | Session | Yes | No |
| `GET` | `/health/live` | Public | Yes | No |
| `GET` | `/health/ready` | Public | Yes | No |
