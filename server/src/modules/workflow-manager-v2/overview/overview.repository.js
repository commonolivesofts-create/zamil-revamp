import { rows } from '../forms/forms.repository.js';

/*
 * Read-only counts for the V2 overview: actual persisted totals, never mock metrics.
 */
const lifecycleCounts = async (connection, table) => {
  const result = await rows(
    connection,
    `SELECT lifecycle_state, COUNT(*) AS n FROM ${table} GROUP BY lifecycle_state`,
  );
  return Object.fromEntries(result.map((row) => [row.LIFECYCLE_STATE, row.N]));
};

export async function configurationCounts(connection) {
  const [forms] = await rows(
    connection,
    `SELECT COUNT(*) AS total,
            SUM(CASE WHEN is_active = 'Y' THEN 1 ELSE 0 END) AS active,
            SUM(CASE WHEN runtime_enabled = 'Y' THEN 1 ELSE 0 END) AS runtime_enabled
       FROM xx_zrv_wf2_forms`,
  );
  const [workflows] = await rows(
    connection,
    `SELECT COUNT(*) AS total FROM xx_zrv_wf2_workflows WHERE is_active = 'Y'`,
  );
  const [templates] = await rows(
    connection,
    `SELECT COUNT(*) AS total FROM xx_zrv_wf2_templates WHERE is_active = 'Y'`,
  );
  const [delegations] = await rows(
    connection,
    `SELECT COUNT(*) AS total FROM xx_zrv_wf2_delegations
      WHERE status = 'ACTIVE' AND end_at > SYSTIMESTAMP`,
  );
  return {
    forms: {
      total: forms.TOTAL ?? 0,
      active: forms.ACTIVE ?? 0,
      runtimeEnabled: forms.RUNTIME_ENABLED ?? 0,
    },
    mappings: await lifecycleCounts(connection, 'xx_zrv_wf2_form_mappings'),
    workflows: {
      total: workflows.TOTAL ?? 0,
      versions: await lifecycleCounts(connection, 'xx_zrv_wf2_workflow_versions'),
    },
    templates: {
      total: templates.TOTAL ?? 0,
      versions: await lifecycleCounts(connection, 'xx_zrv_wf2_template_versions'),
    },
    delegations: { current: delegations.TOTAL ?? 0 },
  };
}

/** Versions waiting for an independent review (REVIEW) or for publication (APPROVED). */
export async function pendingReviewCount(connection) {
  const [row] = await rows(
    connection,
    `SELECT (SELECT COUNT(*) FROM xx_zrv_wf2_form_mappings WHERE lifecycle_state IN ('REVIEW','APPROVED'))
          + (SELECT COUNT(*) FROM xx_zrv_wf2_workflow_versions WHERE lifecycle_state IN ('REVIEW','APPROVED'))
          + (SELECT COUNT(*) FROM xx_zrv_wf2_template_versions WHERE lifecycle_state IN ('REVIEW','APPROVED'))
            AS total
       FROM dual`,
  );
  return row.TOTAL ?? 0;
}
