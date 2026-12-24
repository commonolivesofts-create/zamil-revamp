// Trial Request Form (CI3 views/trial/trial.php, workflow type TTR, table XX_EXIST_TR).
// Limits follow the stored columns; server/src/modules/quality-technical/quality.forms.js is
// the server's copy and a test compares the two.
import { DIVISIONS, QT_PATHS } from '../shared/qtConfig.js'
import { defineForm, notBefore, notFuture, toOptions } from '../shared/qtSpec.js'

export const CHANGES = Object.freeze([
  { value: 'MOLD', label: 'Mold modified' },
  { value: 'MATERIAL', label: 'Material change' },
  { value: 'COLORANT', label: 'Colorant / additive change' },
  { value: 'PROCESS', label: 'Process parameter changed' },
  { value: 'PACKAGING', label: 'Packaging change' },
  { value: 'PRINT', label: 'Print / artwork / IML change' },
  { value: 'SUPPLIER', label: 'Alternate supplier' },
  { value: 'OTHER', label: 'Other' },
])
const LAB_TESTS = Object.freeze([
  { value: '0', label: 'All tests (visual, dimensional and functional)' },
  { value: '1', label: 'Only visual test' },
  { value: '2', label: 'Only functional test' },
  { value: '3', label: 'Only dimensional test' },
  { value: '4', label: 'Other test (please specify)' },
])
const passFail = (label) => ({
  kind: 'choice',
  label,
  options: [
    { value: 'pass', label: 'Passed', icon: 'circle-check' },
    { value: 'fail', label: 'Failed', icon: 'circle-x', tone: 'hold' },
  ],
})
const machine = (label) => ({ kind: 'lookup', label, lookup: 'machines', filterBy: 'division' })
const short = (label, max = 100, extra) => ({ kind: 'text', label, max, ...extra })
const area = (label, max = 500) => ({ kind: 'area', label, max })

export const totalSamples = (form) =>
  String((Number(form.labSamples) || 0) + (Number(form.customerSamples) || 0))

export const TRIAL = defineForm({
  key: 'qt-trial',
  base: '/quality-technical/trials',
  resource: 'TRIAL_REQUESTS',
  path: QT_PATHS.trial,
  title: 'Trial Request Form',
  noun: 'Trial request',
  short: 'TRN',
  formCode: 'Trial request',
  ownerField: 'requestedBy',
  unitField: 'division',
  facet: 'trialResult',
  filters: ['q', 'status', 'division', 'productType', 'trialResult', 'waitingOn'],
  columns: ['division', 'productType', 'requestedBy', 'trialResult'],
  headline: (form) => ({
    title: form.productDescription || form.productCode,
    sub: form.customerName,
    facts: ['productType', 'totalSamples', 'plannedMachine', 'trialResult'],
  }),
  consumption: 'rows',
  defaults: () => ({ totalSamples: '0' }),
  derive: (form) => ({ totalSamples: totalSamples(form) }),
  react(name, value, form, lookups) {
    if (name === 'division')
      return {
        productCode: '',
        productDescription: '',
        jobOrder: '',
        plannedMachine: '',
        machine: '',
      }
    if (name !== 'productCode') return {}
    const product = lookups.products.find((item) => item.value === value)
    return { productDescription: product?.description ?? '' }
  },
  check: (form) => ({
    ...(Number(totalSamples(form)) <= 0 && form.labSamples !== '' && form.customerSamples !== ''
      ? { labSamples: 'Request at least one sample.' }
      : {}),
    ...(form.changes.includes('OTHER') && !form.changeComment.trim()
      ? { changeComment: 'Describe the other change.' }
      : {}),
    managerDate: notBefore(form.managerDate, form.originatorDate, 'the originator date'),
    specReceivedDate: notFuture(form.specReceivedDate),
    trialDate: notFuture(form.trialDate),
  }),
  checkAfter: { labSamples: 'customerSamples' },
  tables: (form) => ({
    changes: [
      {
        title: 'Change category',
        columns: ['Change'],
        rows: CHANGES.filter((item) => form.changes.includes(item.value)).map((item) => [
          item.label,
        ]),
      },
    ],
  }),
  fields: {
    division: { kind: 'select', label: 'Division', required: true, options: DIVISIONS },
    priority: {
      kind: 'select',
      label: 'Request priority',
      required: true,
      options: toOptions(['High', 'Normal']),
    },
    technician: short('Task assigned to', 200, { required: true }),
    trialOwner: short('Trial / owner requested by', 200),
    productCode: {
      kind: 'lookup',
      label: 'Product code',
      required: true,
      lookup: 'products',
      filterBy: 'division',
    },
    productDescription: short('Product description', 1000),
    productType: {
      kind: 'select',
      label: 'Product type',
      required: true,
      options: toOptions([
        'Finished Good',
        'Semi Finished Good',
        'Raw Material',
        'Master Batch',
        '1 ML Label',
      ]),
    },
    customerName: short('Customer name', 100, { required: true }),
    jobOrder: { kind: 'lookup', label: 'Job order', lookup: 'jobOrders', filterBy: 'division' },
    cost: { kind: 'decimal', label: 'Cost' },
    consumptionWeight: { kind: 'decimal', label: 'Expected consumption weight (g)' },
    labSamples: { kind: 'integer', label: 'Samples for lab test', required: true },
    customerSamples: { kind: 'integer', label: 'Samples for customer approval', required: true },
    totalSamples: { kind: 'integer', label: 'Total samples', readOnly: true, server: true },
    attachments: { kind: 'files', label: 'Attachments' },
    changes: { kind: 'codes', label: 'Change category', options: CHANGES },
    changeComment: area('Change category comment'),
    labTestRequired: { kind: 'select', label: 'Quality lab test required', options: LAB_TESTS },
    modificationDetails: area('Modification done / proposed changes and reason', 1000),
    supportingDocuments: { kind: 'files', label: 'Supporting documents' },
    requestedBy: short('Requestor', 100, {
      readOnly: true,
      server: true,
      placeholder: 'Filled from your account',
    }),
    originatorDate: { kind: 'date', label: 'Originator date' },
    managerDate: { kind: 'date', label: 'Department manager date' },
    specMaterial: short('Material'),
    specAssignee: short('Task assigned to'),
    specReceivedDate: { kind: 'date', label: 'Quality received date' },
    specStandardWeight: { kind: 'decimal', label: 'Standard weight (g)' },
    specComments: area('Reason / comments'),
    specFiles: { kind: 'files', label: 'Documents' },
    plannedDate: { kind: 'date', label: 'Allotted date of trial' },
    plannedMachine: machine('Allotted M/C number'),
    planningComments: area('Comments'),
    machine: machine('Machine'),
    sprueWeight: short('Sprue weight', 100, { hint: 'Not applicable for a full hot runner mold.' }),
    additiveGrade: short('MB / additive grade'),
    existingCycleTime: short('Existing running cycle time'),
    extraDayReason: short('Reason for an additional day', 200),
    samplesProduced: { kind: 'integer', label: 'Number of samples produced' },
    rmUsed: { kind: 'decimal', label: 'Total RM used for trial' },
    rmWaste: { kind: 'decimal', label: 'Total RM wastage (KG)' },
    productionAssignee: short('Task assigned to', 200),
    productWeight: short('Actual product weight'),
    rmMaterial: short('Name of RM material'),
    trialDate: { kind: 'date', label: 'Trial date' },
    additivePercent: short('MB / additive percentage'),
    regrindPercent: short('Regrind percentage'),
    cavities: { kind: 'integer', label: 'Number of cavities' },
    hoursTrialed: { kind: 'decimal', label: 'Total hours trialed' },
    mbUsed: { kind: 'decimal', label: 'Total MB used for trial' },
    cycleTime: short('New cycle time (if applicable)'),
    existingDocuments: { kind: 'files', label: 'Existing process parameter documents' },
    newDocuments: { kind: 'files', label: 'New process parameter documents' },
    observations: area('Trial observation / feedback / comments', 200),
    visualResult: passFail('Visual inspection'),
    visualInspection: area('Visual inspection remarks'),
    dimensionalResult: passFail('Dimensional inspection'),
    dimensionalInspection: area('Dimensional inspection remarks'),
    functionalResult: passFail('Functional inspection'),
    functionalInspection: area('Functional inspection remarks'),
    qualityDocuments: { kind: 'files', label: 'Quality documents' },
    trialResult: passFail('Trial result'),
    resultComments: area('Comments'),
  },
  steps: [
    {
      title: 'Product',
      sections: [
        {
          key: 'product',
          title: 'Product details',
          icon: 'package',
          phase: 'request',
          rows: [
            { cols: 4, names: ['division', 'priority', 'technician', 'trialOwner'] },
            {
              cols: 4,
              names: ['productCode', 'productDescription', 'productType', 'customerName'],
            },
            { cols: 3, names: ['jobOrder', 'cost', 'consumptionWeight'] },
            { cols: 3, names: ['labSamples', 'customerSamples', 'totalSamples'] },
            { cols: 1, names: ['attachments'] },
          ],
        },
      ],
    },
    {
      title: 'Changes',
      sections: [
        {
          key: 'changes',
          title: 'Change category and reason',
          icon: 'flask-conical',
          tone: 'amber',
          phase: 'request',
          rows: [
            { cols: 1, names: ['changes', 'changeComment'] },
            { cols: 4, names: ['labTestRequired', 'requestedBy', 'originatorDate', 'managerDate'] },
            { cols: 1, names: ['modificationDetails', 'supportingDocuments'] },
          ],
        },
      ],
    },
    {
      title: 'Specification',
      sections: [
        {
          key: 'specification',
          title: 'Existing product specification',
          icon: 'layers',
          tone: 'mint',
          owner: 'QUALITY',
          phase: 'department',
          rows: [
            {
              cols: 4,
              names: ['specMaterial', 'specAssignee', 'specReceivedDate', 'specStandardWeight'],
            },
            { cols: 1, names: ['specComments', 'specFiles'] },
          ],
        },
      ],
    },
    {
      title: 'Planning',
      sections: [
        {
          key: 'planning',
          title: 'Planning',
          icon: 'calendar-clock',
          tone: 'mint',
          owner: 'PLANNING',
          phase: 'department',
          rows: [
            { cols: 2, names: ['plannedDate', 'plannedMachine'] },
            { cols: 1, names: ['planningComments'] },
          ],
        },
      ],
    },
    {
      title: 'Production',
      sections: [
        {
          key: 'production',
          title: 'Highlights of trials',
          icon: 'factory',
          tone: 'amber',
          owner: 'PRODUCTION',
          phase: 'department',
          rows: [
            { cols: 3, names: ['machine', 'trialDate', 'productionAssignee'] },
            { cols: 4, names: ['productWeight', 'sprueWeight', 'cavities', 'samplesProduced'] },
            { cols: 3, names: ['existingCycleTime', 'cycleTime', 'hoursTrialed'] },
            { cols: 3, names: ['rmMaterial', 'rmUsed', 'rmWaste'] },
            { cols: 4, names: ['additiveGrade', 'additivePercent', 'mbUsed', 'regrindPercent'] },
            { cols: 1, names: ['extraDayReason'] },
            { cols: 2, names: ['existingDocuments', 'newDocuments'] },
            { cols: 1, names: ['observations'] },
          ],
        },
      ],
    },
    {
      title: 'Quality & result',
      sections: [
        {
          key: 'quality',
          title: 'Quality comment',
          icon: 'badge-check',
          owner: 'QUALITY',
          phase: 'department',
          rows: [
            { cols: 2, names: ['visualResult', 'visualInspection'] },
            { cols: 2, names: ['dimensionalResult', 'dimensionalInspection'] },
            { cols: 2, names: ['functionalResult', 'functionalInspection'] },
            { cols: 1, names: ['qualityDocuments'] },
          ],
        },
        {
          key: 'result',
          title: 'Trial result',
          icon: 'clipboard-check',
          tone: 'mint',
          owner: 'TECHNICAL',
          phase: 'department',
          rows: [{ cols: 1, names: ['trialResult', 'resultComments'] }],
        },
      ],
    },
  ],
})
