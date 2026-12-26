import QtReportPage from '../shared/QtReportPage.jsx'
import { VALIDATION } from './validationModel.js'
import { validationService } from './validationService.js'

export default function ValidationReportPage() {
  return <QtReportPage spec={VALIDATION} service={validationService} />
}
