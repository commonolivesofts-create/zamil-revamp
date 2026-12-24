import QtConsumptionPage from '../shared/QtConsumptionPage.jsx'
import { TOOL_TRIAL } from './toolTrialModel.js'
import { toolTrialService } from './toolTrialService.js'

export default function ToolTrialConsumptionPage() {
  return <QtConsumptionPage spec={TOOL_TRIAL} service={toolTrialService} />
}
