import QtFormPage from '../shared/QtFormPage.jsx'
import { EvidenceField, MaterialLines, TestsField } from './TrialFields.jsx'
import { TRIAL } from './trialModel.js'
import { trialService } from './trialService.js'

const RENDERERS = Object.freeze({
  codes: TestsField,
  evidence: EvidenceField,
  lines: MaterialLines,
})

export default function TrialPage() {
  return <QtFormPage spec={TRIAL} service={trialService} renderers={RENDERERS} />
}
