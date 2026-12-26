# 2026-12-26 Operations and Technical code rename

Renames the module codes, permission namespace and Technical approver role code to match the
renamed client folders, routes and API prefix:

- `PRODUCTION_PLANNING` -> `OPERATIONS` (`OPERATIONS.*` permission keys).
- `QUALITY_TECHNICAL` -> `TECHNICAL` (`TECHNICAL.*` permission keys).
- `QUALITY_TECHNICAL_APPROVER` -> `TECHNICAL_APPROVER` (display name stays **Technical Approver**).
- `xx_zrv_wf2_forms.module_code` (and legacy `xx_zrv_wf_forms.module_code` when present) is
  updated to the new module codes.

Resource, permission and role-grant rows join by numeric ids, so existing grants and role
memberships follow the renamed module and role. Workflow history and historical migration
folders are not rewritten. If `00-precheck.sql` reports any `WF2_ROLE_REF` row, update the
affected workflow version configuration (which references the old role code literally) and
republish it after this migration.

## Run order

1. `00-precheck.sql`: read modules, role, workflow forms and workflow role references.
2. `01-migration.sql`: rename codes (idempotent).
3. `03-verify.sql`: confirm new codes and `OLD_CODE_LEFT = 0`.
4. `02-rollback.sql`: restore previous codes (only with the application rolled back).

## Execution record

| Item | Value |
| --- | --- |
| Approval | Explicit user request to register the renamed modules/permissions and fix the old role-permission labels (`2026-12-26`). |
| Target | Oracle TEST, service `G480281AE328134_ZPADWTEST_low.adb.oraclecloud.com`, DB `G480281AE328134_ZPADWTEST`, user `XXZP`. |
| Precheck | PASS (2026-12-26): `QUALITY_TECHNICAL` = "Technical", `PRODUCTION_PLANNING` = "Operations", role `QUALITY_TECHNICAL_APPROVER` = "Technical Approver"; 3 V2 forms under each old module code; `WF2_ROLE_REF = 0`. |
| Applied | PASS (2026-12-26): 1 module code, 1 role code, 3 + 3 V2 workflow form module codes updated and committed (`01-migration.sql`). Legacy `XX_ZRV_WF_FORMS` has no `MODULE_CODE` column, so no legacy form rows changed. |
| Verified | PASS (2026-12-26): `TECHNICAL` / `OPERATIONS` modules, `TECHNICAL.DASHBOARD:VIEW`, role `TECHNICAL_APPROVER`, workflow forms under the new codes; `OLD_CODE_LEFT = 0`. Existing `SUPER_ADMINISTRATOR` grants remain attached by permission id (Operations 16, Technical 10). |
| Rollback | Not run. |
| Production | Not run; requires separate approval. |
