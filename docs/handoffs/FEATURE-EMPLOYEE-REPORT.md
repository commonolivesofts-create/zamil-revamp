# Employee Report handoff

## Current behavior

- Client route: `/hr/reports/employee`.
- API routes: `/api/v1/hr/reports/periodwise-employees` and
  `/api/v1/hr/reports/periodwise-employees/lookups/departments`. These URLs remain stable for
  compatibility; report code and RBAC identifiers use `EMPLOYEE_REPORT`.
- Data source: `XX_DIGI_EMP_MASTER`, with the current department and stored national ID.
- Backend permission: `HR.EMPLOYEE_REPORT:VIEW`, enforced on both read routes. Responses use
  `Cache-Control: no-store`.
- The separate contractor CRUD API remains under `/api/v1/hr/contractor-employees` and keeps its
  `HR.CONTRACTOR_EMPLOYEES` resource and files.

## Names

- Client report model and text: `employeeReportModel.js` and `employeeReportText.js`.
- Backend report files: `employeeReport.{controller,routes,service,repository,validation}.js`.
- Backend test: `server/tests/employee-report.test.js`.
- Oracle RBAC resource code in the registry: `HR.EMPLOYEE_REPORT`, action `VIEW`.

## Database status and next step

The registry uses `HR.EMPLOYEE_REPORT:VIEW`. The catalogue registration tool is insert-only: it
does not rename, update, deactivate, or delete existing RBAC rows. The requested TEST preview was
attempted and failed with `NJS-040`; the script reported that nothing was written. The current
catalogue state is therefore unverified. If the catalogue still contains `HR.PERIODWISE_EMPLOYEES`,
it will remain until an owner-approved Security Administration or database operation retires it.
Registration does not grant the new permission to roles; role grants are a separate Security
Administration action.

## Verification

- No database write was authorized or performed for this handoff.
- Retry the read-only `db:rbac-register -- --target=TEST` preview after the Oracle connection issue
  is resolved.
- Backend and frontend tests are not recorded as run for the rename until explicitly executed.
