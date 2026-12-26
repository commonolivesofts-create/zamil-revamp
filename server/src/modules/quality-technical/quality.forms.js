/*
 * The three Quality & Technical forms: which column stores each field, which section it belongs
 * to and who may edit that section. Pure and dependency-free: the repository, service and
 * validation derive everything from it, and a client test compares it with the page definitions.
 *
 * Tables keep their CI3 names. Rows written by this application carry `origin.value` in the
 * otherwise unused `origin.column`; rows without it come from CI3 and are read-only here.
 *
 * Section phases: `request` (creator, while DRAFT / REJECTED), `department` (while INPROCESS) and
 * `open` (both). In process, a section belongs to the people who hold an open approval task: at
 * approval level `level` when it is given, otherwise at any level; without a `level` the creator
 * may edit it too.
 */
const text = (column, max, extra) => ({ kind: 'text', column, max, ...extra });
const decimal = (column, extra) => ({ kind: 'decimal', column, ...extra });
const integer = (column, extra) => ({ kind: 'integer', column, ...extra });
const date = (column, extra) => ({ kind: 'date', column, ...extra });
const pick = (column, values, extra) => ({ kind: 'pick', column, values, ...extra });
const yesNo = (column) => pick(column, ['Y', 'N']);
// Several tick boxes, one 'yes' column each: { CODE: 'COLUMN' }.
const codes = (columns) => ({ kind: 'codes', columns });
const files = (code, extra) => ({ kind: 'files', code, ...extra });
// Filled by the server; a value sent by the page is ignored.
const SERVER = { server: true };
const REQUIRED = { required: true };

export const DIVISIONS = Object.freeze(['AAP', 'PKG']);
/** Values CI3 stored for the two business units (docs/handoffs/BUSINESS-UNIT-RENAME.md). */
export const DIVISION_ALIASES = Object.freeze({
  AAP: ['AAP', 'IPP', 'ZPI', 'IBM', '300000002689307', '300000003618177'],
  PKG: ['PKG', 'FPP', 'Z3P', '300000002689294', '300000003618190'],
});

const LAB_TESTS = [
  'ETEST',
  'DROP_TEST',
  'LEAK_TEST',
  'COMPRESSION_TEST',
  'IMPACT_TEST',
  'STATIC_TEST',
  'LOAD_TEST',
  'HANGING_TEST',
  'WALL_TEST',
  'MFI_TEST',
  'PEEL_TEST',
  'GSM_TEST',
];
const INSPECTIONS = ['DIMENSIONAL', 'FUNCTIONAL', 'VISUAL'];
const sameName = (names) => Object.fromEntries(names.map((name) => [name, name]));

export const TOOL_TRIAL = Object.freeze({
  key: 'tool-trial',
  path: '/quality-technical/tool-trials',
  noun: 'Tool trial request',
  resource: 'TOOL_TRIAL_REQUESTS',
  formCode: 'TOOL_TRIAL_REQUESTS',
  table: 'XX_EXIST_TR_NEW',
  number: { column: 'SEQUENCE_NO', format: (division, id) => `${division} - ${id}` },
  version: 'VERSION',
  audit: { by: 'CREATED_BY', at: 'CREATED_AT', updatedBy: 'UPDATED_BY', updatedAt: 'UPDATED_AT' },
  origin: { column: 'SOURCE_APP', value: 'ZRV' },
  owner: 'trialOwner',
  filters: ['division', 'trialReason', 'passRedo'],
  search: ['PRODUCT_CODE', 'PRODUCT_DESCRIPTION', 'CUSTOMER_NAME', 'TRIAL_OWNER', 'JOB_ORDER'],
  // Actual quantities are stored on the material lines.
  consumption: { kind: 'lines', table: 'XX_EXIST_TR_NEW_LINES' },
  // The approver of this level needs every material line's actual KG and comments first.
  consumptionLevel: 2,
  revise: (record) => record.status !== 'DRAFT' && record.passRedo === 'redo',
  clearOnRevise: ['passRedo'],
  sections: [
    {
      key: 'product',
      phase: 'request',
      fields: {
        division: pick('DIVISION', DIVISIONS, REQUIRED),
        priority: pick('PRIORITY', ['High', 'Normal'], REQUIRED),
        machine: text('MACHINE', 200, REQUIRED),
        trialOwner: text('TRIAL_OWNER', 500, SERVER),
        productCode: text('PRODUCT_CODE', 200, REQUIRED),
        productDescription: text('PRODUCT_DESCRIPTION', 1000),
        productType: pick(
          'PRODUCT_TYPE',
          ['Finished Good', 'Semi Finished Good', 'Raw Material', 'Master Batch', 'IML Label'],
          REQUIRED,
        ),
        customerName: text('CUSTOMER_NAME', 200, REQUIRED),
      },
    },
    {
      key: 'samples',
      phase: 'request',
      fields: {
        unitWeight: decimal('CONSUMPTION_WT_IN_GMS'),
        standardWeight: decimal('STD_WEIGHT_GMS'),
        labSamples: integer('LAB_TEST_COUNT', REQUIRED),
        customerSamples: integer('CUSTOMER_COUNT', REQUIRED),
        totalSamples: integer('TOTAL_SAMPLES', SERVER),
        cost: decimal('COST'),
        attachments: files('TTRNEW-ATTACH'),
      },
    },
    {
      key: 'reason',
      phase: 'request',
      fields: {
        trialReason: pick('TRIAL_REASON', [
          'Mold Modified',
          'Material Change',
          'Colorant / Additive Change',
          'Process Param. Changed',
          'Packaging Change',
          'Print / Artwork / IML Change',
          'Alternate Supplier',
        ]),
        otherReason: text('OTHER_TEXT', 200),
        tests: codes(sameName([...INSPECTIONS, 'OTHER', ...LAB_TESTS])),
        // { CODE: { remarks, files } }; files are stored as `${prefix}${CODE}`.
        evidence: {
          kind: 'evidence',
          max: 500,
          prefix: 'TTRNEW-',
          columns: Object.fromEntries(
            ['TRIAL_REASON', ...INSPECTIONS, ...LAB_TESTS].map((name) => [name, `${name}_REMARKS`]),
          ),
        },
        reasonComments: text('CHANGE_CAT_COMMENT', 2000),
      },
    },
    {
      key: 'materials',
      phase: 'request',
      fields: {
        // [{ type, item, description, dosage, kg }] in, plus actualKg and comments out.
        materials: {
          kind: 'lines',
          table: 'XX_EXIST_TR_NEW_LINES',
          types: ['RM', 'MB', 'Additive', 'Recycle', 'IL'],
        },
      },
    },
    {
      key: 'planning',
      phase: 'department',
      owner: 'PLANNING',
      level: 1,
      fields: {
        plannedDate: date('ALLOTED_TRIAL_DATE'),
        allottedMachine: text('ALLOTED_MC_NO', 200),
        jobOrder: text('JOB_ORDER', 200),
        planningComments: text('COMMENTS', 2000),
      },
    },
    {
      key: 'production',
      phase: 'department',
      owner: 'PRODUCTION',
      level: 2,
      fields: {
        sprueWeight: text('SPRUE_WT', 60),
        existingCycleTime: text('EXISTING_CT', 60),
        samplesProduced: integer('SAMPLES_PROD'),
        actualProductWeight: text('ACT_PROD_WT', 60),
        trialDate: date('TRIAL_DATE'),
        hoursTrialed: decimal('TOTAL_NO_HRS'),
        processDocuments: files('TTRNEW-PROCESS_PARAM'),
        observations: text('TRIAL_OBSERVATION', 2000),
      },
    },
    {
      key: 'quality',
      phase: 'department',
      owner: 'QUALITY',
      level: 3,
      fields: {
        qualityComments: text('QUALITY_COMMENT', 2000),
        qualityImages: files('TTRNEW-QUALITY', { images: true }),
      },
    },
    {
      key: 'technical',
      phase: 'department',
      owner: 'TECHNICAL',
      level: 4,
      fields: {
        passRedo: pick('PASS_REDO', ['pass', 'redo']),
        technicalComments: text('TECHNICAL_COMMENTS', 2000),
      },
    },
  ],
});

const passFail = (column) =>
  pick(column, ['pass', 'fail'], { aliases: { passed: 'pass', failed: 'fail' } });

export const TRIAL = Object.freeze({
  key: 'trial',
  path: '/quality-technical/trials',
  noun: 'Trial request',
  resource: 'TRIAL_REQUESTS',
  formCode: 'TRIAL_REQUESTS',
  // The final approval is copied to the operations leaders' mailbox (QUALITY_FINAL_COPY_EMAIL).
  finalCopy: true,
  table: 'XX_EXIST_TR',
  number: { column: 'SEQUENCE1', format: (division, id) => `${division} - ${id}` },
  version: null,
  audit: {
    by: 'CREATED_BY',
    at: 'CREATION_DATE',
    updatedBy: 'LAST_UPDATED_BY',
    updatedAt: 'LAST_UPDATED_DATE',
  },
  origin: { column: 'ATTRIBUTE5', value: 'ZRV' },
  owner: 'requestedBy',
  filters: ['division', 'productType', 'trialResult'],
  search: ['P_CODE', 'P_DESCRIPTION', 'P_CUSTOMER', 'TRIAL_OWNER', 'ORIGINATOR', 'JOB_ORDER'],
  consumption: { kind: 'rows', table: 'XXZP_TRIAL_CONSUMPTION' },
  revise: null,
  sections: [
    {
      key: 'product',
      phase: 'request',
      fields: {
        division: pick('DIVISION', DIVISIONS, REQUIRED),
        priority: pick('REQ_PRIORITY', ['High', 'Normal'], REQUIRED),
        technician: text('EXISITING_TECH_DEPT', 200, REQUIRED),
        trialOwner: text('TRIAL_OWNER', 200),
        productCode: text('P_CODE', 100, REQUIRED),
        productDescription: text('P_DESCRIPTION', 1000),
        productType: pick(
          'P_TYPE',
          ['Finished Good', 'Semi Finished Good', 'Raw Material', 'Master Batch', '1 ML Label'],
          REQUIRED,
        ),
        customerName: text('P_CUSTOMER', 100, REQUIRED),
        jobOrder: text('JOB_ORDER', 100),
        cost: decimal('COST'),
        consumptionWeight: decimal('CONSUMPTION_WT_IN_GMS'),
        labSamples: integer('N_SAMPLE_REQ', REQUIRED),
        customerSamples: integer('P_CUST_APP', REQUIRED),
        totalSamples: integer('P_TOTAL_SAMPLE', SERVER),
        attachments: files('TTR-ATTACH'),
      },
    },
    {
      key: 'changes',
      phase: 'request',
      fields: {
        changes: codes({
          MOLD: 'CHANGE_MOLD',
          MATERIAL: 'CHANGE_MATERIAL',
          COLORANT: 'CHANGE_COLORANT',
          PROCESS: 'CHANGE_PROCESS',
          PACKAGING: 'CHANGE_PACKAGING',
          PRINT: 'CHANGE_PRINT',
          SUPPLIER: 'ALTERNATE_SUPP',
          OTHER: 'CHANGE_OTHERS',
        }),
        changeComment: text('CHANGE_COMMENT', 500),
        // 0 all tests, 1 visual, 2 functional, 3 dimensional, 4 other (CI3 codes).
        labTestRequired: pick('QC_LAB_TEST_REQ', ['0', '1', '2', '3', '4']),
        modificationDetails: text('MODIFICATION_DETAILS', 1000),
        supportingDocuments: files('TTR-SUPDOCS'),
        requestedBy: text('ORIGINATOR', 100, SERVER),
        originatorDate: date('ORIGIN_DATE'),
        managerDate: date('ORIGIN_MGR_DATE'),
      },
    },
    {
      key: 'specification',
      phase: 'department',
      owner: 'QUALITY',
      fields: {
        specMaterial: text('EXISITING_MATERIAL', 100),
        specAssignee: text('EXISITING_QUALITY_DEPT', 100),
        specReceivedDate: date('QUALITY_RECEIVING_DATE'),
        specStandardWeight: decimal('EXISITING_STD_WEIGHTS'),
        specComments: text('QC_COMMENT', 500),
        specFiles: files('TTR-QUA1'),
      },
    },
    {
      key: 'planning',
      phase: 'department',
      owner: 'PLANNING',
      fields: {
        plannedDate: date('PLANNING_DATE'),
        plannedMachine: text('PLANNING_MACHINE', 200),
        planningComments: text('PLANNING_REMARK', 500),
      },
    },
    {
      key: 'production',
      phase: 'department',
      owner: 'PRODUCTION',
      fields: {
        machine: text('HIGHLIGHTS_MACHINE', 100),
        sprueWeight: text('HIGHLIGHTS_SPURE_WT', 100),
        additiveGrade: text('MB_ADD_GRADE', 100),
        existingCycleTime: text('EXIST_RUN_CT', 100),
        extraDayReason: text('REASON_DAY_REQ', 200),
        samplesProduced: integer('NO_SAMPLES'),
        rmUsed: decimal('RM_USED'),
        rmWaste: decimal('RM_WASTE'),
        productionAssignee: text('HIGHLIGHTS_PROD_DEPT', 200),
        // CI3 stores the actual product weight in this column.
        productWeight: text('HIGHLIGHTS_TRAILS_DUR', 100),
        rmMaterial: text('RM_MATERIAL', 100),
        // Stored as text (10-SEP-2025).
        trialDate: date('HIGHLIGHTS_TRAIL_DATE', { stored: 'text' }),
        additivePercent: text('MB_ADD_PER', 100),
        regrindPercent: text('REGRIND_PERC', 100),
        cavities: integer('NO_CAVITIES'),
        hoursTrialed: decimal('NO_HOURS_TRAIL'),
        mbUsed: decimal('MB_USED'),
        cycleTime: text('CYCLE_TIME', 100),
        existingDocuments: files('TTR-EXISTDOCS'),
        newDocuments: files('TTR-NEWDOCS'),
        observations: text('TRAIL_OBS_FEED', 200),
      },
    },
    {
      key: 'quality',
      phase: 'department',
      owner: 'QUALITY',
      fields: {
        visualResult: passFail('QLTY_PASS'),
        visualInspection: text('QLTY_VISUAL_INSP', 500),
        dimensionalResult: passFail('QLTY_PASS_S'),
        dimensionalInspection: text('QLTY_DIMENSION_INSP', 500),
        functionalResult: passFail('QLTY_PASS_T'),
        functionalInspection: text('QLTY_FNC_INSP', 500),
        qualityDocuments: files('TTR-QLTYDOCS'),
      },
    },
    {
      key: 'result',
      phase: 'department',
      owner: 'TECHNICAL',
      fields: {
        trialResult: passFail('TRIAL_PASS'),
        resultComments: text('TRAIL_COMMENT', 500),
      },
    },
  ],
});

const material = (key, prefix, code) => ({
  [`${key}Material`]: text(`${prefix}_DESC`, 200),
  [`${key}Description`]: text(`${prefix}_MAT_DESC`, 200),
  [`${key}Dosage`]: text(`${prefix}_DOSAGE`, 60),
  ...(code && { [`${key}Tds`]: files(code) }),
});
const pqCheck = (key, column, code) => ({
  [key]: yesNo(`${column}_CHECK`),
  [`${key}Remarks`]: text(`${column}_RMRK`, 100),
  [`${key}Files`]: files(code),
});
// Checklist answers: { '<stage>.<equipment>': { [question index from 0]: 'Y' | 'N' | 'N/A' } },
// one row per answered question (HEADER_ID = question number from 1).
const answers = (stage, values) => ({ kind: 'answers', stage, table: `XX_VAL_${stage}`, values });

export const EQUIPMENT = Object.freeze(['Mold', 'Machine', 'Robot']);

export const VALIDATION = Object.freeze({
  key: 'validation',
  path: '/quality-technical/validations',
  noun: 'Validation request',
  resource: 'VALIDATION_REQUESTS',
  formCode: 'VALIDATION_REQUESTS',
  // The final approval is copied to the operations leaders' mailbox (QUALITY_FINAL_COPY_EMAIL).
  finalCopy: true,
  table: 'XX_VAL',
  // The request a new version was made from.
  source: 'REF_HEADER_ID',
  number: { column: 'REQUEST_NO', format: (division, id) => `${division}-${id}` },
  version: 'VERSION',
  audit: { by: 'CREATED_BY', at: 'CREATED_AT', updatedBy: 'UPDATED_BY', updatedAt: 'UPDATED_AT' },
  origin: { column: 'ATTRIBUTE1', value: 'ZRV' },
  owner: null,
  filters: ['division', 'equipment'],
  search: ['ASSET_NO', 'CUSTOMER_NAME', 'VAL_DESC', 'MC_TYPE'],
  consumption: { kind: 'rows', table: 'CONSUMPTION_REP' },
  revise: (record) => record.status === 'REJECTED',
  clearOnRevise: [],
  sections: [
    {
      key: 'request',
      phase: 'request',
      fields: {
        division: pick('DIVISION', DIVISIONS, REQUIRED),
        priority: pick('REQ_PRIORITY', ['High', 'Medium', 'Low'], REQUIRED),
        equipment: pick('VAL_EQUIP', EQUIPMENT, REQUIRED),
        requestDate: date('DATE_CREATED', REQUIRED),
        asset: text('ASSET_NO', 500, REQUIRED),
        customerName: text('CUSTOMER_NAME', 200),
        machineType: text('MC_TYPE', 200),
        description: text('VAL_DESC', 500, REQUIRED),
        partWeight: decimal('PART_WT'),
        sprueWeight: decimal('SPRUE_WT'),
        shotWeight: decimal('SHOT_WT'),
        cavities: integer('CAVITY_CYC'),
        cycleTime: decimal('EST_CYC_TIME'),
      },
    },
    {
      key: 'materials',
      phase: 'request',
      fields: {
        ...material('rm1', 'RM1', 'RM1'),
        ...material('rm2', 'RM2', 'RM2'),
        ...material('mb', 'MB', 'MB'),
        ...material('additive', 'ADDIT', null),
        expectedWeight: decimal('EXPECTED_WT'),
      },
    },
    {
      key: 'iq',
      phase: 'open',
      fields: {
        iqComplete: yesNo('IQ_CHECK'),
        iqProcedure: yesNo('IQ_MAN_PROC'),
        iqProcedureFiles: files('IQMAN'),
        iqSafety: yesNo('IQ_ALL_SAFE'),
        iqSafetyFiles: files('IQALL'),
        iqAnswers: answers('IQ', ['Y', 'N', 'N/A']),
        iqComments: text('IQ_COMMENTS', 500),
      },
    },
    {
      key: 'validationPlanning',
      phase: 'open',
      fields: {
        validationMachine: text('VAL_MACH_NO', 50),
        validationDate: date('VAL_DATE'),
        validationRemarks: text('VAL_REMARKS', 200),
      },
    },
    {
      key: 'oq',
      phase: 'open',
      fields: {
        oqComplete: yesNo('OQ_CHECK'),
        oqAnswers: answers('OQ', ['Y', 'N']),
        oqComments: text('OQ_COMMENTS', 500),
      },
    },
    {
      key: 'pq',
      phase: 'open',
      fields: {
        pqEvaluation: yesNo('PQ_EVAL_REQ'),
        pqEvaluationFiles: files('PQEVAL'),
        ...pqCheck('pqProcess', 'PQ_PRO', 'PQPRO'),
        ...pqCheck('pqDrawings', 'PQ_DRAW', 'PQDRAW'),
        ...pqCheck('pqSuccess', 'PQ_SUCC', 'PQSUC'),
        ...pqCheck('pqPmPlan', 'PQ_PM', 'PQPM'),
        ...pqCheck('pqPacking', 'PQ_PACK', 'PQPF'),
        ...pqCheck('pqOthers', 'PQ_OTHER', 'PQOT'),
        pqComplete: yesNo('PQ_COMP_CHECK'),
        pqAnswers: answers('PQ', ['Y', 'N']),
        pqComments: text('PQ_COMMENTS', 500),
      },
    },
    {
      key: 'result',
      phase: 'open',
      fields: {
        validationResult: yesNo('VAL_RES_CHECK'),
        actualProductWeight: text('ACT_PROD_WT', 60),
        actualSprueWeight: text('ACT_SPRUE_WT', 60),
        actualCavities: text('ACT_CAVITY', 60),
        qcReport: files('QC_REM'),
        resultComments: text('VAL_RES_COMMENTS', 500),
      },
    },
    {
      key: 'confirmation',
      phase: 'open',
      fields: {
        resourceCode: text('PLAN_RES_CODE', 60),
        consumptionJobOrder: text('PLAN_MAT_CONS_JO', 60),
        completionReport: files('COMP_REP'),
      },
    },
  ],
});

export const QUALITY_FORMS = Object.freeze([TOOL_TRIAL, TRIAL, VALIDATION]);
export const fieldsOf = (form) =>
  Object.assign({}, ...form.sections.map((section) => section.fields));
