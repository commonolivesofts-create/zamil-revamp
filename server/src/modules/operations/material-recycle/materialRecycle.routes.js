// Material Recycle (Re-grind) Form — the legacy CI3 "sof" path of MDF.php. It shares the material
// disposal implementation and tables; only its request types, RBAC resource and workflow differ.
import { materialDisposalRoutes } from '../material-disposal/materialDisposal.routes.js';
import { RECYCLE } from '../material-disposal/materialForms.js';

export const MATERIAL_RECYCLE_FORM_CODE = RECYCLE.formCode;

export function materialRecycleRoutes(options) {
  return materialDisposalRoutes({ ...options, form: RECYCLE });
}
