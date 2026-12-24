// New Tool Trial Request (CI3 views/ttr.php, form ZPI.TCN.FM.02, number "IM N001-26").
import { businessToday } from '../../hr/recruitment/shared/hrFormat.js'
import { QT_PATHS } from '../shared/qtConfig.js'
import { defineForm, toOptions } from '../shared/qtSpec.js'

export const PLANTS = toOptions(['ZPI', 'Z3P'])
export const OWNERSHIP = Object.freeze([
  { value: 'Zamil', label: 'Zamil Plastic', icon: 'factory' },
  { value: 'Customer', label: 'Customer', icon: 'handshake' },
])

export const TOOL_TRIAL = defineForm({
  key: 'qt-tool-trial',
  base: '/quality-technical/tool-trials',
  path: QT_PATHS.toolTrial,
  title: 'New Tool Trial Request',
  noun: 'Tool trial',
  short: 'NTTR',
  formCode: 'ZPI.TCN.FM.02',
  unitField: 'plant',
  facet: 'ownership',
  filters: ['q', 'status', 'plant', 'ownership', 'waitingOn'],
  search: ['productDescription', 'toolDetails', 'customer', 'toolMaker', 'requestedBy'],
  columns: ['plant', 'requestedBy', 'ownership'],
  headline: (form) => ({
    title: form.productDescription,
    sub: form.customer,
    facts: ['toolMaker', 'machineType', 'samples', 'trialResult'],
  }),
  defaults: () => ({ plant: 'ZPI', originatorDate: businessToday() }),
  fields: {
    plant: { kind: 'select', label: 'Plant', required: true, options: PLANTS },
    requestedBy: {
      kind: 'lookup',
      label: 'From',
      noun: 'who the request is from',
      required: true,
      lookup: 'employees',
    },
    customer: { kind: 'text', label: 'Customer', required: true },
    toolMaker: { kind: 'text', label: 'Tool maker' },
    productDescription: { kind: 'text', label: 'Product description', required: true },
    toolDetails: {
      kind: 'area',
      label: 'Tool type, number of impressions and relevant details',
      noun: 'the tool details',
      required: true,
    },
    trialHistory: {
      kind: 'text',
      label: 'New / after correction',
      hint: 'Trial history: if trials were already conducted at a different location, give the details.',
    },
    machineType: { kind: 'lookup', label: 'M/C type / tonnage', lookup: 'machines' },
    shotWeight: { kind: 'decimal', label: 'Est. shot weight' },
    shotWeightUom: { kind: 'text', label: 'Weight UOM', max: 20, placeholder: 'g' },
    cycleTime: { kind: 'decimal', label: 'Est. cycle time' },
    cycleTimeUom: { kind: 'text', label: 'Time UOM', max: 20, placeholder: 'sec' },
    ownership: { kind: 'choice', label: 'Tool ownership', required: true, options: OWNERSHIP },
    attachments: { kind: 'files', label: 'Drawings and samples' },
    materials: { kind: 'text', label: 'Material(s)', required: true },
    colorants: { kind: 'text', label: 'Colorant(s)' },
    additives: { kind: 'text', label: 'Additive(s)' },
    // Two unlabelled boxes under "Tool Temperature" in CI3; their meaning is still open.
    toolTemperature1: { kind: 'text', label: 'Tool temperature 1', max: 40 },
    toolTemperature2: { kind: 'text', label: 'Tool temperature 2', max: 40 },
    samples: { kind: 'integer', label: 'Number of samples', required: true },
    originatorDate: { kind: 'date', label: 'Originator date', required: true },
    managerDate: { kind: 'date', label: 'Dept. manager date' },
    toolRoomComments: { kind: 'area', label: 'Tool room comments' },
    readyForTrial: { kind: 'check', label: 'Prepared and ready for trial' },
    trialMachine: { kind: 'lookup', label: 'Machine', lookup: 'machines' },
    trialMaterial: { kind: 'text', label: 'Material' },
    trialAdditive: { kind: 'text', label: 'Additive' },
    cycleMode: { kind: 'text', label: 'Mode of cycle', max: 60 },
    actualCycleTime: { kind: 'text', label: 'Actual cycle time', max: 60 },
    actualProductWeight: { kind: 'text', label: 'Actual product weight', max: 60 },
    sprueWeight: { kind: 'text', label: 'Sprue weight', max: 60 },
    trialDate: { kind: 'date', label: 'Trial date' },
    trialDuration: { kind: 'text', label: 'Trial duration', max: 60 },
    productionComments: { kind: 'area', label: 'Comments' },
    visualInspection: { kind: 'text', label: 'Visual inspection' },
    dimensionalInspection: { kind: 'text', label: 'Dimensional inspection' },
    functionalInspection: { kind: 'text', label: 'Functional inspection' },
    qualityOutcome: {
      kind: 'choice',
      label: 'Quality comment',
      options: [
        { value: 'passed', label: 'Passed', icon: 'check' },
        { value: 'failed', label: 'Failed', icon: 'x', tone: 'fail' },
      ],
    },
    trialResult: {
      kind: 'choice',
      label: 'Trial result',
      options: [
        { value: 'Accepted', label: 'Accepted', icon: 'circle-check' },
        { value: 'Rejected', label: 'Rejected', icon: 'circle-x', tone: 'fail' },
      ],
    },
    resultRemarks: { kind: 'area', label: 'Result remarks' },
  },
  steps: [
    {
      title: 'Request',
      sections: [
        {
          key: 'request',
          title: 'Tool and product',
          icon: 'clipboard-list',
          phase: 'request',
          rows: [
            { cols: 4, names: ['plant', 'requestedBy', 'customer', 'toolMaker'] },
            { cols: 2, names: ['productDescription', 'trialHistory'] },
            { cols: 1, names: ['toolDetails'] },
          ],
        },
        {
          key: 'estimates',
          title: 'Machine and estimates',
          icon: 'gauge',
          tone: 'mint',
          phase: 'request',
          rows: [
            { cols: 3, names: ['machineType', 'shotWeight', 'shotWeightUom'] },
            { cols: 2, names: ['cycleTime', 'cycleTimeUom'] },
            { cols: 1, names: ['ownership', 'attachments'] },
          ],
        },
      ],
    },
    {
      title: 'Requirements',
      sections: [
        {
          key: 'requirements',
          title: 'Requirements',
          icon: 'list-checks',
          tone: 'amber',
          phase: 'request',
          rows: [
            { cols: 3, names: ['materials', 'colorants', 'additives'] },
            { cols: 3, names: ['toolTemperature1', 'toolTemperature2', 'samples'] },
            { cols: 2, names: ['originatorDate', 'managerDate'] },
          ],
        },
      ],
    },
    {
      title: 'Tool room',
      sections: [
        {
          key: 'toolRoom',
          title: 'Tool room comments',
          icon: 'wrench',
          owner: 'TOOL_ROOM',
          phase: 'department',
          rows: [{ cols: 1, names: ['toolRoomComments', 'readyForTrial'] }],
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
          tone: 'mint',
          owner: 'PRODUCTION',
          phase: 'department',
          rows: [
            { cols: 3, names: ['trialMachine', 'trialMaterial', 'trialAdditive'] },
            { cols: 3, names: ['cycleMode', 'actualCycleTime', 'actualProductWeight'] },
            { cols: 3, names: ['sprueWeight', 'trialDate', 'trialDuration'] },
            { cols: 1, names: ['productionComments'] },
          ],
        },
      ],
    },
    {
      title: 'Quality & result',
      sections: [
        {
          key: 'quality',
          title: 'Quality comment and trial result',
          icon: 'badge-check',
          tone: 'amber',
          owner: 'QUALITY',
          phase: 'department',
          rows: [
            {
              cols: 3,
              names: ['visualInspection', 'dimensionalInspection', 'functionalInspection'],
            },
            { cols: 2, names: ['qualityOutcome', 'trialResult'] },
            { cols: 1, names: ['resultRemarks'] },
          ],
        },
      ],
    },
  ],
})
