// Validation Request Form (CI3 views/new_val/val.php, form ZPI.TCN.FM.05).
import { businessToday } from '../../hr/recruitment/shared/hrFormat.js'
import { QT_PATHS } from '../shared/qtConfig.js'
import { YES_NO, defineForm, toOptions } from '../shared/qtSpec.js'
import { DIVISIONS } from '../trial-request/trialModel.js'
import { STAGES, answerKey, checklistProgress, questionsOf } from './checklists.js'

export const EQUIPMENT_OPTIONS = Object.freeze([
  { value: 'Mold', label: 'Mold', icon: 'boxes' },
  { value: 'Machine', label: 'Machine', icon: 'factory' },
  { value: 'Robot', label: 'Robot', icon: 'bot' },
])
export const ANSWER_FIELDS = Object.freeze({ iqAnswers: 'IQ', oqAnswers: 'OQ', pqAnswers: 'PQ' })

// The PQ checks: a yes/no answer, a remark (not for the evaluation request) and files.
const PQ_CHECKS = Object.freeze([
  ['pqEvaluation', 'Evaluation request', false],
  ['pqProcess', 'Process parameters', true],
  ['pqDrawings', 'Drawings', true],
  ['pqSuccess', 'Success criteria', true],
  ['pqPmPlan', 'PM plan', true],
  ['pqPacking', 'Packing configuration', true],
  ['pqOthers', 'Others', true],
])
const MATERIALS = Object.freeze([
  ['rm1', 'RM 1', 'rawMaterials', true],
  ['rm2', 'RM 2', 'rawMaterials', true],
  ['mb', 'Master batch', 'masterBatches', true],
  ['additive', 'Additive', 'additives', false],
])
const yesNo = (label, extra) => ({ kind: 'choice', label, options: YES_NO, ...extra })
const stageSection = (stage, icon, tone, rows) => ({
  key: stage.toLowerCase(),
  title: STAGES[stage].title,
  icon,
  tone,
  phase: 'open',
  rows,
})
export const ANSWER_LABEL = Object.freeze({ Y: 'Yes', N: 'No', 'N/A': 'N/A' })

export const VALIDATION = defineForm({
  key: 'qt-validation',
  base: '/quality-technical/validations',
  path: QT_PATHS.validation,
  title: 'Validation Request Form',
  noun: 'Validation request',
  short: 'VAL',
  formCode: 'ZPI.TCN.FM.05',
  unitField: 'division',
  facet: 'equipment',
  filters: ['q', 'status', 'division', 'equipment', 'waitingOn'],
  search: ['asset', 'customerName', 'description', 'machineType'],
  columns: ['division', 'equipment', 'priority', 'validationResult'],
  headline: (form, show) => ({
    title: form.description,
    sub: show('asset'),
    facts: ['equipment', 'priority', 'machineType', 'validationResult'],
  }),
  consumption: true,
  revise: {
    label: 'New version',
    title: 'Create a new version?',
    body: 'This request was rejected. A new draft is created with the same request number and the next version, copying everything recorded so far.',
    allowed: (record) => record.latest && record.status === 'REJECTED',
  },
  defaults: () => ({ requestDate: businessToday() }),
  react: (name) =>
    name === 'division'
      ? {
          asset: '',
          machineType: '',
          validationMachine: '',
          ...Object.fromEntries(MATERIALS.map(([key]) => [`${key}Material`, ''])),
        }
      : {},
  tables: (form) =>
    Object.fromEntries(
      Object.entries(ANSWER_FIELDS).map(([name, stage]) => {
        const given = form[name][answerKey(stage, form.equipment)] ?? {}
        const { done, total } = checklistProgress(form[name], stage, form.equipment)
        return [
          name,
          [
            {
              title: `${stage} ${form.equipment} checklist · ${done} of ${total} answered`,
              columns: ['#', 'Question', 'Answer'],
              rows: questionsOf(stage, form.equipment).map((question, index) => [
                String(index + 1),
                question,
                ANSWER_LABEL[given[index]] ?? '—',
              ]),
            },
          ],
        ]
      }),
    ),
  fields: {
    division: { kind: 'select', label: 'Division', required: true, options: DIVISIONS },
    priority: {
      kind: 'select',
      label: 'Request priority',
      required: true,
      options: toOptions(['High', 'Medium', 'Low']),
    },
    equipment: {
      kind: 'choice',
      label: 'Validation equipment',
      noun: 'the equipment to validate',
      required: true,
      options: EQUIPMENT_OPTIONS,
    },
    requestDate: { kind: 'date', label: 'Date', required: true },
    asset: {
      kind: 'lookup',
      label: 'Asset',
      required: true,
      lookup: 'assets',
      filterBy: 'division',
    },
    customerName: { kind: 'lookup', label: 'Customer name', lookup: 'customers' },
    machineType: { kind: 'lookup', label: 'M/C type', lookup: 'machines', filterBy: 'division' },
    description: { kind: 'area', label: 'Validation description', required: true },
    partWeight: { kind: 'decimal', label: 'Part weight (g)' },
    sprueWeight: { kind: 'decimal', label: 'Sprue weight (g)' },
    shotWeight: { kind: 'decimal', label: 'Shot weight (g)' },
    cavities: { kind: 'integer', label: 'Number of cavities' },
    cycleTime: { kind: 'decimal', label: 'Est. cycle time (s)' },
    ...Object.fromEntries(
      MATERIALS.flatMap(([key, label, lookup, tds]) => [
        [`${key}Material`, { kind: 'lookup', label, lookup, filterBy: 'division' }],
        [`${key}Description`, { kind: 'text', label: `${label} description` }],
        [`${key}Dosage`, { kind: 'text', label: `${label} dosage`, max: 60 }],
        ...(tds
          ? [[`${key}Tds`, { kind: 'files', label: `${label} TDS sheet`, compact: true }]]
          : []),
      ]),
    ),
    expectedWeight: { kind: 'decimal', label: 'Expected consumption weight (g)' },
    iqComplete: yesNo('Checklist completed and attached'),
    iqProcedure: yesNo('Manufacture procedure attached'),
    iqProcedureFiles: { kind: 'files', label: 'Manufacture procedure files', compact: true },
    iqSafety: yesNo('All safety features are checked'),
    iqSafetyFiles: { kind: 'files', label: 'Safety check files', compact: true },
    iqAnswers: { kind: 'answers', label: 'IQ checklist' },
    iqComments: { kind: 'area', label: 'Comments' },
    validationMachine: {
      kind: 'lookup',
      label: 'Machine number',
      lookup: 'machines',
      filterBy: 'division',
    },
    validationDate: { kind: 'date', label: 'Date' },
    validationRemarks: { kind: 'text', label: 'Remarks' },
    oqComplete: yesNo('Checklist completed and attached'),
    oqAnswers: { kind: 'answers', label: 'OQ checklist' },
    oqComments: { kind: 'area', label: 'Comments' },
    ...Object.fromEntries(
      PQ_CHECKS.flatMap(([key, label, remarks]) => [
        [key, yesNo(label)],
        ...(remarks ? [[`${key}Remarks`, { kind: 'text', label: `${label} remarks` }]] : []),
        [`${key}Files`, { kind: 'files', label: `${label} files`, compact: true }],
      ]),
    ),
    pqComplete: yesNo('Checklist completion'),
    pqAnswers: { kind: 'answers', label: 'PQ checklist' },
    pqComments: { kind: 'area', label: 'Comments' },
    validationResult: yesNo('Validation result'),
    actualProductWeight: { kind: 'text', label: 'Actual product weight', max: 60 },
    actualSprueWeight: { kind: 'text', label: 'Actual sprue weight', max: 60 },
    actualCavities: { kind: 'text', label: 'Actual cavities', max: 60 },
    qcReport: { kind: 'files', label: 'QC report' },
    resultComments: { kind: 'area', label: 'Comments' },
    resourceCode: { kind: 'text', label: 'Resource code', max: 60 },
    consumptionJobOrder: { kind: 'text', label: 'Material consumption JO', max: 60 },
    completionReport: { kind: 'files', label: 'Completion report' },
  },
  steps: [
    {
      title: 'Request',
      sections: [
        {
          key: 'request',
          title: 'Validation request',
          icon: 'clipboard-list',
          phase: 'request',
          rows: [
            { cols: 1, names: ['equipment'] },
            { cols: 3, names: ['division', 'priority', 'requestDate'] },
            { cols: 3, names: ['asset', 'customerName', 'machineType'] },
            { cols: 1, names: ['description'] },
            {
              cols: 5,
              names: ['partWeight', 'sprueWeight', 'shotWeight', 'cavities', 'cycleTime'],
            },
          ],
        },
      ],
    },
    {
      title: 'Materials',
      sections: [
        {
          key: 'materials',
          title: 'Materials',
          icon: 'layers',
          tone: 'mint',
          phase: 'request',
          rows: [
            ...MATERIALS.map(([key, , , tds]) => ({
              cols: tds ? 4 : 3,
              names: [
                `${key}Material`,
                `${key}Description`,
                `${key}Dosage`,
                ...(tds ? [`${key}Tds`] : []),
              ],
            })),
            { cols: 3, names: ['expectedWeight'] },
          ],
        },
      ],
    },
    {
      title: 'IQ',
      sections: [
        stageSection('IQ', 'wrench', undefined, [
          { cols: 3, names: ['iqComplete', 'iqProcedure', 'iqSafety'] },
          { cols: 2, names: ['iqProcedureFiles', 'iqSafetyFiles'] },
          { cols: 1, names: ['iqAnswers', 'iqComments'] },
        ]),
        {
          key: 'validationPlanning',
          title: 'Validation planning',
          icon: 'calendar-clock',
          tone: 'mint',
          phase: 'open',
          rows: [{ cols: 3, names: ['validationMachine', 'validationDate', 'validationRemarks'] }],
        },
      ],
    },
    {
      title: 'OQ',
      sections: [
        stageSection('OQ', 'gauge', 'mint', [
          { cols: 1, names: ['oqComplete', 'oqAnswers', 'oqComments'] },
        ]),
      ],
    },
    {
      title: 'PQ',
      sections: [
        stageSection('PQ', 'target', 'amber', [
          ...PQ_CHECKS.map(([key, , remarks]) => ({
            cols: remarks ? 3 : 2,
            names: [key, ...(remarks ? [`${key}Remarks`] : []), `${key}Files`],
          })),
          { cols: 1, names: ['pqComplete', 'pqAnswers', 'pqComments'] },
        ]),
      ],
    },
    {
      title: 'Result & planning',
      sections: [
        {
          key: 'result',
          title: 'Validation result (quality)',
          icon: 'badge-check',
          phase: 'open',
          rows: [
            { cols: 2, names: ['validationResult', 'qcReport'] },
            { cols: 3, names: ['actualProductWeight', 'actualSprueWeight', 'actualCavities'] },
            { cols: 1, names: ['resultComments'] },
          ],
        },
        {
          key: 'confirmation',
          title: 'Planning confirmation',
          icon: 'calendar-check',
          tone: 'mint',
          phase: 'open',
          rows: [
            { cols: 2, names: ['resourceCode', 'consumptionJobOrder'] },
            { cols: 1, names: ['completionReport'] },
          ],
        },
      ],
    },
  ],
})
