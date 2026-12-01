-- Workflow Manager V2 configuration schema — rollback. Drops ONLY the nine XX_ZRV_WF2_* tables
-- created by 01-migration.sql (children first). All V2 configuration data is lost; export it first
-- if it matters. Never touches V1 (XX_ZRV_WF_*) or business tables. Runtime tables (E1 package)
-- reference these and must be rolled back first.
DROP TABLE xx_zrv_wf2_delegations PURGE;
DROP TABLE xx_zrv_wf2_reviews PURGE;
DROP TABLE xx_zrv_wf2_template_versions PURGE;
DROP TABLE xx_zrv_wf2_templates PURGE;
DROP TABLE xx_zrv_wf2_bindings PURGE;
DROP TABLE xx_zrv_wf2_workflow_versions PURGE;
DROP TABLE xx_zrv_wf2_workflows PURGE;
DROP TABLE xx_zrv_wf2_form_mappings PURGE;
DROP TABLE xx_zrv_wf2_forms PURGE;
