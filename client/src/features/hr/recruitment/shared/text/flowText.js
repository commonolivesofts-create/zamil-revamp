// FLOW_TEXT: part of the HR recruitment screen text, split per screen so each page downloads only
// its own strings. See ../hrRecruitmentText.js for the conventions.

export const FLOW_TEXT = Object.freeze({
  label: 'Recruitment forms',
  requisition: Object.freeze({
    name: 'Personnel Requisition',
    hint: 'Request the position',
  }),
  interview: Object.freeze({
    name: 'Interview Assessment',
    hint: 'Assess the candidate',
  }),
  offer: Object.freeze({ name: 'Employment Offer', hint: 'Make the offer' }),
  orientation: Object.freeze({
    name: 'Orientation',
    hint: 'Plan the first days',
  }),
  probation: Object.freeze({
    name: 'Probation Evaluation',
    hint: 'Review the probation',
  }),
})
