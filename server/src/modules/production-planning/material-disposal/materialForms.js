// The two CI3 forms that share XXZP_MDF_HEADER / XXZP_MDF_LINES (legacy MDF.php):
// Material Disposal (TYPE_OF_FORM 'mdf') and Material Recycle / Re-grind ('sof'). A record belongs
// to a form by its FORM_TYPE; each form has its own RBAC resource and Workflow Manager V2 form code.
export const DISPOSAL = Object.freeze({
  key: 'disposal',
  resource: 'PRODUCTION_PLANNING.MATERIAL_DISPOSAL',
  formCode: 'MATERIAL_DISPOSAL',
  typeOfForm: 'mdf',
  types: Object.freeze(['sell', 'dispose', 'quality dispose', 'qa-hold', 'qa-return']),
  label: 'Material disposal request',
});

export const RECYCLE = Object.freeze({
  key: 'recycle',
  resource: 'PRODUCTION_PLANNING.MATERIAL_RECYCLE',
  formCode: 'MATERIAL_RECYCLE',
  typeOfForm: 'sof',
  types: Object.freeze(['crf-return', 'reject-material', 'npi', 'expired']),
  label: 'Material recycle request',
});

/** SQL IN-list of a form's types (the fixed constants above, never user input). */
export const typeList = (form) => `(${form.types.map((type) => `'${type}'`).join(',')})`;
