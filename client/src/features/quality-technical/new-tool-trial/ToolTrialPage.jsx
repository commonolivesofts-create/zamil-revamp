import QtFormPage from '../shared/QtFormPage.jsx'
import { EvidenceField, MaterialLines, TestsField } from './ToolTrialFields.jsx'
import { TOOL_TRIAL } from './toolTrialModel.js'
import { toolTrialService } from './toolTrialService.js'

const RENDERERS = Object.freeze({
  codes: TestsField,
  evidence: EvidenceField,
  lines: MaterialLines,
})

export default function ToolTrialPage() {
  return <QtFormPage spec={TOOL_TRIAL} service={toolTrialService} renderers={RENDERERS} />
}
