# 2026-12-26 — Operations and Technical labels

Updates user-facing permission-catalogue labels to match the client registry and sidebar:
`PRODUCTION_PLANNING` displays as **Operations**, `QUALITY_TECHNICAL` displays as **Technical**,
its dashboard resource displays as **Technical Dashboard**, the dashboard `VIEW` permission
description becomes "View technical dashboard", and role `QUALITY_TECHNICAL_APPROVER` displays
as **Technical Approver**. Codes, resources, permissions and grants are unchanged.

## Run order

1. `00-precheck.sql`: read the affected labels before the change.
2. `01-migration.sql`: update the labels (idempotent).
3. `03-verify.sql`: confirm the new labels.
4. `02-rollback.sql`: restore the previous labels.

## Execution record

| Item | Value |
| --- | --- |
| Approval | Explicit user request to rename the sidebar entries and update the permissions/database (`2026-12-26`). |
| Target | Oracle TEST, service `G480281AE328134_ZPADWTEST_low.adb.oraclecloud.com`, DB `G480281AE328134_ZPADWTEST`, user `XXZP`. |
| Precheck | PASS (2026-12-26): `PRODUCTION_PLANNING` = "Production and Planning", `QUALITY_TECHNICAL` = "Quality & Technical", `DASHBOARD` = "Quality Dashboard", role = "Quality & Technical Approver". |
| Applied | PASS (2026-12-26): 5 label rows updated and committed (`01-migration.sql`). |
| Verified | PASS (2026-12-26): labels read back as Operations, Technical, Technical Dashboard, "View technical dashboard", Technical Approver. |
| Rollback | Not run. |
| Production | Not run; requires separate approval. |
