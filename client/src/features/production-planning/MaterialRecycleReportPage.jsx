import MaterialDisposalReportPage from './MaterialDisposalReportPage.jsx'
import { MATERIAL_FORMS } from './disposalDraft.js'

// Material Recycle (Re-grind) Form: the disposal page with the recycle form definition (CI3 "sof").
export default function MaterialRecycleReportPage() {
  return <MaterialDisposalReportPage form={MATERIAL_FORMS.recycle} />
}
