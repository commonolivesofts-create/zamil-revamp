import QtFormPage from '../shared/QtFormPage.jsx'
import { CodesField } from '../shared/QtInputs.jsx'
import { TRIAL } from './trialModel.js'
import { trialService } from './trialService.js'

const RENDERERS = Object.freeze({ codes: CodesField })

export default function TrialPage() {
  return <QtFormPage spec={TRIAL} service={trialService} renderers={RENDERERS} />
}
