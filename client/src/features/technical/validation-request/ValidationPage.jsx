import QtFormPage from '../shared/QtFormPage.jsx'
import { ChecklistPanel } from './ChecklistPanel.jsx'
import { VALIDATION } from './validationModel.js'
import { validationService } from './validationService.js'

const RENDERERS = Object.freeze({ answers: ChecklistPanel })

export default function ValidationPage() {
  return <QtFormPage spec={VALIDATION} service={validationService} renderers={RENDERERS} />
}
