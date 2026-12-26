import QtReportPage from '../shared/QtReportPage.jsx'
import { TOOL_TRIAL } from './toolTrialModel.js'
import { toolTrialService } from './toolTrialService.js'

export default function ToolTrialReportPage() {
  return <QtReportPage spec={TOOL_TRIAL} service={toolTrialService} />
}
