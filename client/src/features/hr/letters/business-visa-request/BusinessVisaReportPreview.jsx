import { LetterReportActions } from '../../employee-services/shared/LetterReportActions.jsx'
import { LetterReportPreview } from '../../employee-services/shared/LetterReportPreview.jsx'
import { BUSINESS_VISA_PATHS as PATHS } from '../../employee-services/shared/employeeServicesPaths.js'

import { NATIONALITIES } from './nationalities.js'
import {
  RESOURCE,
  blankRequest,
  businessVisaService as service,
} from './businessVisaService.js'

import BusinessVisaRequestPreview from './BusinessVisaRequestPreview.jsx'
import BusinessVisaRequestPrintSheet from './BusinessVisaRequestPrintSheet.jsx'

import '@/styles/hr-business-visa.css'
import '@/styles/hr-business-visa-print.css'

const EMPTY = blankRequest('')

const nationality = (value) =>
  NATIONALITIES.find((item) => item.value === value)?.label ?? value

// Convert the saved request into the form structure.
const formOf = (record) =>
  Object.fromEntries(
    Object.keys(EMPTY).map((key) => [
      key,
      record[key] ?? EMPTY[key],
    ]),
  )

// Standard on-screen preview.
function Paper({ record, language }) {
  return (
    <BusinessVisaRequestPreview
      form={formOf(record)}
      record={record}
      divisionName={record.divisionName}
      nationality={nationality(record.nationality)}
      attachments={record.documents}
      language={language}
    />
  )
}

// Dedicated print/PDF document.
function PrintPaper({ record, language }) {
  return (
    <div className="zrv-hr-bv-print-cover">
      <BusinessVisaRequestPrintSheet
        form={formOf(record)}
        record={record}
        divisionName={record.divisionName}
        nationality={nationality(record.nationality)}
        attachments={record.documents}
        language={language}
      />
    </div>
  )
}

export function BusinessVisaReportPreview({ row, onClose }) {
  return (
    <LetterReportPreview
      row={row}
      recordKey={row.requestId}
      onClose={onClose}
      label="Business visa request preview"
      loading="Loading the business visa request…"
      failed="The business visa request could not be loaded."
      moduleClass="zrv-hr--business-visa"
      load={(signal) =>
        service.getById(row.requestId, { signal })
      }
      paper={(record, language) => (
        <Paper
          record={record}
          language={language}
        />
      )}
      actions={({ record, language }) => (
        <LetterReportActions
          row={row}
          reference={row.requestNo || row.requestId}
          editPath={`${PATHS.form}/${encodeURIComponent(row.requestId)}`}
          editPermission={`${RESOURCE}:UPDATE`}
          viewPermission={`${RESOURCE}:VIEW`}
          canEdit={(saved) => saved?.editable === true}
          loadRecord={() => service.getById(row.requestId)}
          paper={(saved, previewLanguage) => (
            <PrintPaper
              record={saved}
              language={previewLanguage}
            />
          )}
          moduleClass="zrv-hr--business-visa"
          printNoun="business visa request"
          language={language}
          previewRecord={record}
        />
      )}
    />
  )
}