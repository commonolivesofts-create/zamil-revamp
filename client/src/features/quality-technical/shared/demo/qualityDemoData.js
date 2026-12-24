// DEMO DATA ONLY: fictional people, customers, products and assets. Dates are relative to
// today, so the reports and the dashboard always show recent activity.
import { addDays } from '../../../hr/recruitment/shared/insightDates.js'
import { blankForm } from '../qtSpec.js'
import { TOOL_TRIAL } from '../../new-tool-trial/toolTrialModel.js'
import {
  REASON,
  TRIAL,
  TRIAL_REASONS,
  trialCost,
  totalSamples,
} from '../../trial-request/trialModel.js'
import { VALIDATION } from '../../validation-request/validationModel.js'
import { STAGES, answerKey, questionsOf } from '../../validation-request/checklists.js'

const option = (value, label, unit, extra) => ({
  value,
  label: label ?? value,
  ...(unit && { unit }),
  ...extra,
})
const EMPLOYEES = ['001', '002', '003', '004', '005', '006'].map((n) =>
  option(`Sample Employee ${n}`),
)
const CUSTOMERS = ['Sample Dairy Co.', 'Sample Beverages', 'Sample Paints', 'Sample Home Care'].map(
  (name) => option(name),
)
const MACHINES = [
  option('IM-080', 'IM-080 · 80 T', 'AAP'),
  option('IM-250', 'IM-250 · 250 T', 'AAP'),
  option('IM-450', 'IM-450 · 450 T', 'AAP'),
  option('BM-120', 'BM-120 · 120 T', 'PKG'),
  option('IM-320', 'IM-320 · 320 T', 'PKG'),
]
const product = (code, description, unit, price, weight) =>
  option(code, `${code} · ${description}`, unit, { description, price, weight })
const PRODUCTS = [
  product('DEMO-CR-01', 'Bottle crate 24', 'AAP', 9.5, 1450),
  product('DEMO-PL-02', 'Paint pail 18 L', 'AAP', 6.25, 780),
  product('DEMO-BN-03', 'Waste bin 120 L', 'AAP', 41, 6200),
  product('DEMO-CP-04', 'Yoghurt cup 170 g', 'PKG', 0.12, 6.8),
  product('DEMO-TB-05', 'Food tub 1 kg', 'PKG', 0.62, 34),
  product('DEMO-LD-06', 'Tub lid 1 kg', 'PKG', 0.21, 12),
]
const item = (code, description, type, unit) =>
  option(code, `${code} · ${description}`, unit, { description, type })
const ITEMS = [
  item('RM-PP-01', 'PP random copolymer', 'RM', 'PKG'),
  item('RM-PP-02', 'PP block copolymer', 'RM', 'PKG'),
  item('RM-HD-01', 'HDPE injection grade', 'RM', 'AAP'),
  item('RM-HD-02', 'HDPE crate grade', 'RM', 'AAP'),
  item('MB-WH-01', 'White master batch', 'MB'),
  item('MB-BL-02', 'Blue master batch', 'MB'),
  item('AD-UV-01', 'UV stabiliser', 'Additive'),
  item('AD-AS-02', 'Antistatic agent', 'Additive'),
  item('RC-HD-01', 'Recycled HDPE', 'Recycle'),
  item('IL-LB-01', 'In-mould label set', 'IL'),
]
const ofType = (type) => ITEMS.filter((entry) => entry.type === type)
const ASSETS = [
  option('A-1001', 'A-1001 · Crate mold, 1 cavity', 'AAP'),
  option('A-1002', 'A-1002 · Injection machine 450 T', 'AAP'),
  option('A-1003', 'A-1003 · Pick-and-place robot', 'AAP'),
  option('A-2001', 'A-2001 · Cup mold, 8 cavities', 'PKG'),
  option('A-2002', 'A-2002 · Injection machine 320 T', 'PKG'),
  option('A-2003', 'A-2003 · IML robot', 'PKG'),
]
const JOB_ORDERS = [
  option('JO-50011', null, 'AAP'),
  option('JO-50012', null, 'AAP'),
  option('JO-60021', null, 'PKG'),
  option('JO-60022', null, 'PKG'),
]
export const DEMO_LOOKUPS = Object.freeze({
  employees: EMPLOYEES,
  customers: CUSTOMERS,
  machines: MACHINES,
  products: PRODUCTS,
  items: ITEMS,
  assets: ASSETS,
  jobOrders: JOB_ORDERS,
  rawMaterials: ofType('RM'),
  masterBatches: ofType('MB'),
  additives: ofType('Additive'),
})

const pick = (list, index) => list[index % list.length]
const file = (fileName) => ({ fileName, sizeBytes: 184000 })
// status, days ago, department sections already filled (in-process records only).
const PLAN = [
  ['DRAFT', 1, 0],
  ['INPROCESS', 3, 0],
  ['INPROCESS', 5, 1],
  ['APPROVED', 9, 9],
  ['INPROCESS', 13, 2],
  ['REJECTED', 18, 9],
  ['APPROVED', 24, 9],
  ['INPROCESS', 31, 9],
  ['APPROVED', 38, 9],
  ['DRAFT', 45, 0],
  ['APPROVED', 52, 9],
  ['APPROVED', 66, 9],
]
const record = (today, index, form, extra = {}) => {
  const [status, ago] = PLAN[index]
  const createdAt = addDays(today, -ago)
  return {
    sequence: PLAN.length - index,
    version: 1,
    status,
    createdBy: pick(EMPLOYEES, index).value,
    createdAt,
    updatedAt: status === 'DRAFT' ? createdAt : addDays(createdAt, 1),
    consumption: [],
    ...form,
    ...extra,
  }
}

function toolTrials(today) {
  const products = ['Bottle crate, 24 cells', 'Food tub 1 kg', 'Paint pail 18 L', 'Closure 38 mm']
  return PLAN.map(([, ago, filled], index) => {
    const date = addDays(today, -ago)
    return record(today, index, {
      ...blankForm(TOOL_TRIAL),
      plant: index % 3 === 2 ? 'Z3P' : 'ZPI',
      requestedBy: pick(EMPLOYEES, index).value,
      customer: pick(CUSTOMERS, index).value,
      toolMaker: pick(['Sample Tooling A', 'Sample Tooling B'], index),
      productDescription: pick(products, index),
      toolDetails: `${pick([1, 4, 2, 8], index)}-cavity injection mold with hot runner.`,
      trialHistory: index % 2 ? 'After correction of the gate' : 'New',
      machineType: pick(MACHINES, index).value,
      shotWeight: pick([1450, 136, 780, 24], index),
      shotWeightUom: 'g',
      cycleTime: pick([48, 9.5, 32, 7], index),
      cycleTimeUom: 'sec',
      ownership: index % 3 === 1 ? 'Customer' : 'Zamil',
      attachments: [file('tool-drawing.pdf')],
      materials: pick(['HDPE', 'PP'], index),
      colorants: pick(['White', 'Blue'], index),
      samples: pick([20, 50, 100], index),
      originatorDate: date,
      ...(filled > 0 && {
        toolRoomComments: 'Mold cleaned, water lines checked.',
        readyForTrial: true,
      }),
      ...(filled > 1 && {
        trialMachine: pick(MACHINES, index).value,
        trialMaterial: pick(['HDPE', 'PP'], index),
        cycleMode: 'Automatic',
        actualCycleTime: '34 sec',
        actualProductWeight: '782 g',
        trialDate: addDays(date, 1),
        trialDuration: '3 hours',
        productionComments: 'Stable after the first 40 shots.',
      }),
      ...(filled > 2 && {
        visualInspection: 'No flash or short shots',
        dimensionalInspection: 'Within tolerance',
        functionalInspection: 'Stacking test done',
        qualityOutcome: index === 5 ? 'failed' : 'passed',
        trialResult: index === 5 ? 'Rejected' : 'Accepted',
        resultRemarks: index === 5 ? 'Sink marks at the handle.' : 'Tool released for production.',
      }),
    })
  })
}

const line = (code, dosage, kg) => {
  const found = ITEMS.find((entry) => entry.value === code)
  return { type: found.type, item: code, description: found.description, dosage, kg }
}
function trials(today) {
  return PLAN.map(([, ago, filled], index) => {
    const division = index % 2 ? 'PKG' : 'AAP'
    const item = pick(
      PRODUCTS.filter((entry) => entry.unit === division),
      index,
    )
    const machine = pick(
      MACHINES.filter((entry) => entry.unit === division),
      index,
    ).value
    const date = addDays(today, -ago)
    const form = {
      ...blankForm(TRIAL),
      division,
      priority: index % 4 === 1 ? 'High' : 'Normal',
      machine,
      trialOwner: pick(EMPLOYEES, index).value,
      productCode: item.value,
      productDescription: item.description,
      productType: 'Finished Good',
      customerName: pick(CUSTOMERS, index).value,
      unitWeight: item.weight,
      standardWeight: item.weight,
      labSamples: 10,
      customerSamples: pick([5, 20, 40], index),
      trialReason: pick(TRIAL_REASONS, [0, 1, 2, 1, 3, 1, 4, 2, 5, 6, 1, 3][index]).value,
      tests: ['VISUAL', 'DIMENSIONAL', pick(['DROP_TEST', 'MFI_TEST', 'WALL_TEST'], index)],
      evidence: { [REASON]: { remarks: 'Requested after the last production review.', files: [] } },
      reasonComments: 'Compare the samples with the approved reference.',
      materials: [
        line(division === 'AAP' ? 'RM-HD-01' : 'RM-PP-01', 96, 120),
        line('MB-WH-01', 3, 3.75),
        line('AD-UV-01', 1, 1.25),
        { type: 'Recycle', item: '', description: '', dosage: null, kg: null },
        { type: 'IL', item: '', description: '', dosage: null, kg: null },
      ],
      ...(filled > 0 && {
        plannedDate: addDays(date, 2),
        allottedMachine: machine,
        jobOrder: JOB_ORDERS.find((entry) => entry.unit === division).value,
        planningComments: 'Planned for the morning shift.',
      }),
      ...(filled > 1 && {
        existingCycleTime: '32 sec',
        samplesProduced: 60,
        actualProductWeight: `${item.weight} g`,
        trialDate: addDays(date, 2),
        hoursTrialed: 4,
        processDocuments: [file('process-parameters.pdf')],
        observations: 'Parameters were stable for the full run.',
      }),
      ...(filled > 2 && {
        qualityComments: 'Samples checked against the reference.',
        qualityImages: [file('sample-front.jpg')],
        passRedo: [5, 7].includes(index) ? 'redo' : 'pass',
        technicalComments: [5, 7].includes(index)
          ? 'Repeat with a lower mold temperature.'
          : 'Accepted for production.',
      }),
    }
    return record(today, index, {
      ...form,
      totalSamples: Number(totalSamples(form)),
      cost: Number(trialCost(form, PRODUCTS)),
    })
  })
}

const answers = (stage, equipment, share) => ({
  [answerKey(stage, equipment)]: Object.fromEntries(
    questionsOf(stage, equipment)
      .slice(0, Math.ceil(questionsOf(stage, equipment).length * share))
      .map((_, index) => [
        index,
        index === 5 && STAGES[stage].answers.includes('N/A') ? 'N/A' : 'Y',
      ]),
  ),
})
function validations(today) {
  return PLAN.map(([status, ago, filled], index) => {
    const division = index % 2 ? 'PKG' : 'AAP'
    const equipment = ['Mold', 'Mold', 'Machine', 'Robot', 'Mold', 'Machine'][index % 6]
    const assets = ASSETS.filter((entry) => entry.unit === division)
    const date = addDays(today, -ago)
    const done = status !== 'DRAFT' && filled > 2
    return record(today, index, {
      ...blankForm(VALIDATION),
      division,
      priority: pick(['Medium', 'High', 'Low'], index),
      equipment,
      requestDate: date,
      asset: assets[['Mold', 'Machine', 'Robot'].indexOf(equipment)].value,
      customerName: pick(CUSTOMERS, index).value,
      machineType: MACHINES.find((entry) => entry.unit === division).value,
      description: `${equipment} validation before release to production.`,
      partWeight: 34,
      sprueWeight: 2,
      shotWeight: 274,
      cavities: 8,
      cycleTime: 9.5,
      rm1Material: division === 'AAP' ? 'RM-HD-01' : 'RM-PP-01',
      rm1Dosage: '97 %',
      rm1Tds: [file('rm1-tds.pdf')],
      mbMaterial: 'MB-WH-01',
      mbDosage: '3 %',
      expectedWeight: 50000,
      ...(filled > 0 && {
        iqProcedure: 'Y',
        iqSafety: 'Y',
        iqAnswers: answers('IQ', equipment, done ? 1 : 0.4),
      }),
      ...(filled > 1 && { iqComplete: 'Y', oqAnswers: answers('OQ', equipment, done ? 1 : 0.5) }),
      ...(done && {
        oqComplete: 'Y',
        pqEvaluation: 'Y',
        pqProcess: 'Y',
        pqDrawings: 'Y',
        pqSuccess: 'Y',
        pqComplete: 'Y',
        pqAnswers: answers('PQ', equipment, 1),
        validationMachine: MACHINES.find((entry) => entry.unit === division).value,
        validationDate: addDays(date, 1),
        validationResult: status === 'REJECTED' ? 'N' : 'Y',
        actualProductWeight: '34.1 g',
        actualSprueWeight: '2 g',
        actualCavities: '8',
        resultComments:
          status === 'REJECTED' ? 'Weight variation between cavities.' : 'Results accepted.',
      }),
    })
  })
}

export const createDemoRecords = (today) => ({
  [TOOL_TRIAL.key]: toolTrials(today),
  [TRIAL.key]: trials(today),
  [VALIDATION.key]: validations(today),
})
