import MaterialDisposalRecordPage from './MaterialDisposalRecordPage.jsx'
import { MATERIAL_FORMS } from './disposalDraft.js'

// Material Recycle (Re-grind) Form: the disposal page with the recycle form definition (CI3 "sof").
export default function MaterialRecycleRecordPage() {
  return <MaterialDisposalRecordPage form={MATERIAL_FORMS.recycle} />
}
