// New Tool Trial Request (CI3 views/New_Trial/new_trial.php, workflow type TTRNEW).
import { DIVISIONS, QT_PATHS } from '../shared/qtConfig.js'
import { textLimitError } from '../../hr/recruitment/shared/formValidation.js'
import { decimalError, defineForm, notFuture, toOptions } from '../shared/qtSpec.js'

export const TRIAL_REASONS = toOptions([
  'Mold Modified',
  'Material Change',
  'Colorant / Additive Change',
  'Process Param. Changed',
  'Packaging Change',
  'Print / Artwork / IML Change',
  'Alternate Supplier',
])
export const INSPECTIONS = Object.freeze([
  { value: 'DIMENSIONAL', label: 'Dimensional' },
  { value: 'FUNCTIONAL', label: 'Functional' },
  { value: 'VISUAL', label: 'Visual' },
  { value: 'OTHER', label: 'Other' },
])
export const LAB_TESTS = Object.freeze([
  { value: 'ETEST', label: 'E Test (Color)' },
  { value: 'DROP_TEST', label: 'Drop Test' },
  { value: 'LEAK_TEST', label: 'Leak Test' },
  { value: 'COMPRESSION_TEST', label: 'Compression Test' },
  { value: 'IMPACT_TEST', label: 'Impact Test' },
  { value: 'STATIC_TEST', label: 'Static Test' },
  { value: 'LOAD_TEST', label: 'Load Test' },
  { value: 'HANGING_TEST', label: 'Hanging Test' },
  { value: 'WALL_TEST', label: 'Wall Thickness Test' },
  { value: 'MFI_TEST', label: 'MFI Test' },
  { value: 'PEEL_TEST', label: 'Peel Off Test' },
  { value: 'GSM_TEST', label: 'GSM Test' },
])
export const LINE_TYPES = Object.freeze(['RM', 'MB', 'Additive', 'Recycle', 'IL'])
export const REASON = 'TRIAL_REASON'
// As in CI3, "Other" has its own text and takes no remarks or files.
export const evidenceRows = (form) => [
  ...(form.trialReason ? [{ value: REASON, label: `Trial reason (${form.trialReason})` }] : []),
  ...[...INSPECTIONS, ...LAB_TESTS].filter(
    (test) => test.value !== 'OTHER' && form.tests.includes(test.value),
  ),
]

export const blankLine = (type) => ({ type, item: '', description: '', dosage: '', kg: '' })
export const addLine = (lines, type) => {
  const last = lines.findLastIndex((line) => line.type === type)
  return [...lines.slice(0, last + 1), blankLine(type), ...lines.slice(last + 1)]
}
// The first line of each type stays.
export const canRemoveLine = (lines, index) =>
  lines.findIndex((line) => line.type === lines[index]?.type) !== index
export const removeLine = (lines, index) =>
  canRemoveLine(lines, index) ? lines.filter((_, position) => position !== index) : lines

export const totalSamples = (form) =>
  String((Number(form.labSamples) || 0) + (Number(form.customerSamples) || 0))

const PRICED = Object.freeze(['Finished Good', 'Semi Finished Good', 'IML Label'])
const WEIGHED = Object.freeze(['Raw Material', 'Master Batch'])
// CI3's calculation: list price × samples, or for raw material and master batch
// samples × standard weight in KG (a weight, not money, hence the label).
export function trialCost(form, products = []) {
  const samples = Number(totalSamples(form))
  if (!form.productType || !(samples > 0)) return ''
  if (WEIGHED.includes(form.productType))
    return ((samples * (Number(form.standardWeight) || 0)) / 1000).toFixed(2)
  if (!PRICED.includes(form.productType)) return ''
  const price = products.find((item) => item.value === form.productCode)?.price
  return price === undefined ? '' : (samples * price).toFixed(2)
}
export const costLabel = (form) =>
  WEIGHED.includes(form.productType) ? 'Total weight (KG)' : 'Cost'

// The problems of each line, by cell. `item` is reported once the line was left.
export const lineErrors = (lines) =>
  lines.map((line) => ({
    item: !line.item && (line.dosage || line.kg) ? 'Choose the item for this line.' : '',
    description: textLimitError(line.description, 500, 'Description'),
    dosage: decimalError(line.dosage, { max: 100 }),
    kg: decimalError(line.kg),
  }))
const firstProblem = (errors) => errors.flatMap((line) => Object.values(line)).find(Boolean)

export const TOOL_TRIAL = defineForm({
  key: 'qt-tool-trial',
  base: '/quality-technical/tool-trials',
  resource: 'TOOL_TRIAL_REQUESTS',
  path: QT_PATHS.toolTrial,
  title: 'New Tool Trial Request',
  noun: 'Tool trial request',
  short: 'NTTR',
  formCode: 'New tool trial',
  ownerField: 'trialOwner',
  unitField: 'division',
  facet: 'trialReason',
  filters: ['q', 'status', 'division', 'trialReason', 'passRedo', 'waitingOn'],
  columns: ['division', 'trialReason', 'trialOwner', 'passRedo'],
  headline: (form) => ({
    title: form.productDescription || form.productCode,
    sub: form.customerName,
    facts: ['trialReason', 'totalSamples', 'machine', 'passRedo'],
  }),
  // Actual quantities are recorded on the material lines.
  consumption: 'lines',
  revise: {
    label: 'Redo trial',
    title: 'Redo this trial?',
    body: 'A new draft is created with the same number and the next version. The request, material lines and recorded results are copied; the actual quantities and the Pass / Redo answer start empty.',
  },
  defaults: () => ({ materials: LINE_TYPES.map(blankLine), totalSamples: '0' }),
  derive: (form, lookups) => ({
    totalSamples: totalSamples(form),
    cost: trialCost(form, lookups?.products),
  }),
  labelOf: (name, form) => (name === 'cost' ? costLabel(form) : undefined),
  // Lists depend on the division; a picked product fills its description and weight.
  react(name, value, form, lookups) {
    if (name === 'division')
      return {
        machine: '',
        allottedMachine: '',
        jobOrder: '',
        productCode: '',
        productDescription: '',
        materials: form.materials.map((line) => ({ ...line, item: '', description: '' })),
      }
    if (name === 'productCode') {
      const product = lookups.products.find((item) => item.value === value)
      return {
        productDescription: product?.description ?? '',
        // The item master holds more decimals than the form.
        standardWeight: product?.weight ? String(Number(product.weight.toFixed(3))) : '',
      }
    }
    if (name === 'trialReason' && value) return { otherReason: '' }
    return name === 'otherReason' && value ? { trialReason: '' } : {}
  },
  hides: (name, form) => name === 'evidence' && !evidenceRows(form).length,
  // Remarks of a test that is no longer required are not saved.
  prepare: (form) => ({
    ...form,
    evidence: Object.fromEntries(
      evidenceRows(form)
        .filter((row) => form.evidence[row.value])
        .map((row) => [row.value, form.evidence[row.value]]),
    ),
  }),
  check(form) {
    const problem = firstProblem(lineErrors(form.materials))
    const early = notFuture(form.trialDate)
    return {
      ...(problem ? { materials: problem } : {}),
      ...(!form.trialReason && !form.otherReason.trim()
        ? { trialReason: 'Choose the trial reason or describe another one.' }
        : {}),
      ...(Number(totalSamples(form)) <= 0 && form.labSamples !== '' && form.customerSamples !== ''
        ? { labSamples: 'Request at least one sample.' }
        : {}),
      ...(early ? { trialDate: early } : {}),
    }
  },
  // The other reason is typed in the next field; both sample counts make the total.
  checkAfter: { trialReason: 'otherReason', labSamples: 'customerSamples' },
  // The lines are fixed once submitted, and Production cannot approve without one.
  submitCheck: (form) =>
    form.materials.some((line) => line.item)
      ? null
      : {
          name: 'materials',
          message: 'Add at least one material before you submit: Production records what was used.',
        },
  tables: (form) => ({
    tests: [
      {
        title: 'Tests required',
        columns: ['Test'],
        rows: [...INSPECTIONS, ...LAB_TESTS]
          .filter((test) => form.tests.includes(test.value))
          .map((test) => [test.label]),
      },
    ],
    evidence: [
      {
        title: 'Remarks and attachments',
        columns: ['For', 'Remarks', 'Files'],
        rows: evidenceRows(form)
          .map((row) => [row, form.evidence[row.value]])
          .filter(([, item]) => item?.remarks || item?.files.length)
          .map(([row, item]) => [
            row.label,
            item.remarks || '—',
            item.files.map((file) => file.fileName).join(', ') || '—',
          ]),
      },
    ],
    materials: [
      {
        title: 'Material lines',
        columns: ['Type', 'Item', 'Description', 'Dosage %', 'KG'],
        rows: form.materials
          .filter((line) => line.item)
          .map((line) => [
            line.type,
            line.item,
            line.description,
            line.dosage || '—',
            line.kg || '—',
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
    machine: {
      kind: 'lookup',
      label: 'Machine',
      required: true,
      lookup: 'machines',
      filterBy: 'division',
    },
    trialOwner: {
      kind: 'text',
      label: 'Trial owner',
      readOnly: true,
      server: true,
      placeholder: 'Filled from your account',
    },
    productCode: {
      kind: 'lookup',
      label: 'Product code',
      required: true,
      lookup: 'products',
      filterBy: 'division',
    },
    productDescription: { kind: 'text', label: 'Product description', max: 1000 },
    productType: {
      kind: 'select',
      label: 'Product type',
      required: true,
      options: toOptions([...PRICED.slice(0, 2), ...WEIGHED, 'IML Label']),
    },
    customerName: { kind: 'text', label: 'Customer name', required: true },
    unitWeight: { kind: 'decimal', label: 'Unit weight (g)' },
    standardWeight: { kind: 'decimal', label: 'Standard weight (g)' },
    labSamples: { kind: 'integer', label: 'Samples for lab test', required: true },
    customerSamples: { kind: 'integer', label: 'Samples for customer approval', required: true },
    totalSamples: { kind: 'integer', label: 'Total samples', readOnly: true, server: true },
    cost: { kind: 'decimal', label: 'Cost', readOnly: true, placeholder: 'Calculated' },
    attachments: { kind: 'files', label: 'Attachments' },
    trialReason: { kind: 'choice', label: 'Trial reason', options: TRIAL_REASONS },
    otherReason: { kind: 'text', label: 'Other reason' },
    tests: { kind: 'codes', label: 'Tests required', options: [...INSPECTIONS, ...LAB_TESTS] },
    evidence: { kind: 'evidence', label: 'Remarks and attachments' },
    reasonComments: { kind: 'area', label: 'Reason / comments' },
    materials: { kind: 'lines', label: 'Material specification' },
    plannedDate: { kind: 'date', label: 'Planned date of trial' },
    allottedMachine: {
      kind: 'lookup',
      label: 'Allotted M/C number',
      lookup: 'machines',
      filterBy: 'division',
    },
    jobOrder: { kind: 'lookup', label: 'Job order', lookup: 'jobOrders', filterBy: 'division' },
    planningComments: { kind: 'area', label: 'Comments' },
    sprueWeight: {
      kind: 'text',
      label: 'Sprue weight',
      max: 60,
      hint: 'Not applicable for a full hot runner.',
    },
    existingCycleTime: { kind: 'text', label: 'Existing running cycle time', max: 60 },
    samplesProduced: { kind: 'integer', label: 'Number of samples produced' },
    actualProductWeight: { kind: 'text', label: 'Actual product weight', max: 60 },
    trialDate: { kind: 'date', label: 'Trial date' },
    hoursTrialed: { kind: 'decimal', label: 'Total hours trialed' },
    processDocuments: { kind: 'files', label: 'Process parameter documents' },
    observations: { kind: 'area', label: 'Trial observation / feedback / comments' },
    qualityComments: { kind: 'area', label: 'Quality comments' },
    qualityImages: { kind: 'files', label: 'Quality images', imagesOnly: true },
    passRedo: {
      kind: 'choice',
      label: 'Technical result',
      options: [
        { value: 'pass', label: 'Pass', icon: 'circle-check' },
        { value: 'redo', label: 'Redo trial', icon: 'rotate-ccw', tone: 'hold' },
      ],
    },
    technicalComments: { kind: 'area', label: 'Technical comments' },
  },
  steps: [
    {
      title: 'Product',
      sections: [
        {
          key: 'product',
          title: 'Product details',
          icon: 'package',
          owner: 'TECHNICAL',
          phase: 'request',
          rows: [
            { cols: 4, names: ['division', 'priority', 'machine', 'trialOwner'] },
            {
              cols: 4,
              names: ['productCode', 'productDescription', 'productType', 'customerName'],
            },
          ],
        },
        {
          key: 'samples',
          title: 'Weight, samples and cost',
          icon: 'weight',
          tone: 'mint',
          owner: 'TECHNICAL',
          phase: 'request',
          rows: [
            { cols: 3, names: ['unitWeight', 'standardWeight', 'labSamples'] },
            { cols: 3, names: ['customerSamples', 'totalSamples', 'cost'] },
            { cols: 1, names: ['attachments'] },
          ],
        },
      ],
    },
    {
      title: 'Reason & tests',
      sections: [
        {
          key: 'reason',
          title: 'Trial reason and tests',
          icon: 'flask-conical',
          tone: 'amber',
          owner: 'TECHNICAL',
          phase: 'request',
          rows: [
            {
              cols: 1,
              names: ['trialReason', 'otherReason', 'tests', 'evidence', 'reasonComments'],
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
          title: 'Material specification',
          icon: 'layers',
          owner: 'TECHNICAL',
          phase: 'request',
          rows: [{ cols: 1, names: ['materials'] }],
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
            { cols: 3, names: ['plannedDate', 'allottedMachine', 'jobOrder'] },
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
            { cols: 3, names: ['sprueWeight', 'existingCycleTime', 'samplesProduced'] },
            { cols: 3, names: ['actualProductWeight', 'trialDate', 'hoursTrialed'] },
            { cols: 1, names: ['processDocuments', 'observations'] },
          ],
        },
      ],
    },
    {
      title: 'Quality & technical',
      sections: [
        {
          key: 'quality',
          title: 'Quality comment',
          icon: 'badge-check',
          owner: 'QUALITY',
          phase: 'department',
          rows: [{ cols: 1, names: ['qualityComments', 'qualityImages'] }],
        },
        {
          key: 'technical',
          title: 'Technical comment',
          icon: 'clipboard-check',
          tone: 'mint',
          owner: 'TECHNICAL',
          phase: 'department',
          rows: [{ cols: 1, names: ['passRedo', 'technicalComments'] }],
        },
      ],
    },
  ],
})
