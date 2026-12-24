import QtFormPage from '../shared/QtFormPage.jsx'
import { TOOL_TRIAL } from './toolTrialModel.js'
import { toolTrialService } from './toolTrialService.js'

export default function ToolTrialPage() {
  return <QtFormPage spec={TOOL_TRIAL} service={toolTrialService} />
}
