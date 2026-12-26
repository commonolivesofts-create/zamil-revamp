import QtConsumptionPage from '../shared/QtConsumptionPage.jsx'
import { VALIDATION } from './validationModel.js'
import { validationService } from './validationService.js'

export default function ValidationConsumptionPage() {
  return <QtConsumptionPage spec={VALIDATION} service={validationService} />
}
