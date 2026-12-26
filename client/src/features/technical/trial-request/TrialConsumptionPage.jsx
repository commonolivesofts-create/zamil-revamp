import QtConsumptionPage from '../shared/QtConsumptionPage.jsx'
import { TRIAL } from './trialModel.js'
import { trialService } from './trialService.js'

export default function TrialConsumptionPage() {
  return <QtConsumptionPage spec={TRIAL} service={trialService} />
}
