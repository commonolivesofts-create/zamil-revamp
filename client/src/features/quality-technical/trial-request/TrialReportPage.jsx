import QtReportPage from '../shared/QtReportPage.jsx'
import { TRIAL } from './trialModel.js'
import { trialService } from './trialService.js'

export default function TrialReportPage() {
  return <QtReportPage spec={TRIAL} service={trialService} />
}
