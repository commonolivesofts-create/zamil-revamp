import { LetterReportActions } from '../../employee-services/shared/LetterReportActions.jsx'
import { LetterReportPreview } from '../../employee-services/shared/LetterReportPreview.jsx'
import { BUSINESS_VISA_LETTER_PATHS as PATHS } from '../../employee-services/shared/employeeServicesPaths.js'
import {
  RESOURCE,
  businessVisaLetterService as service,
} from './businessVisaLetterService.js'

import BusinessVisaLetterPreview from './BusinessVisaLetterPreview.jsx'
import BusinessVisaLetterPrintSheet from './BusinessVisaLetterPrintSheet.jsx'

import '@/styles/hr-business-visa-letter.css'
import '@/styles/hr-business-visa-letter-print.css'

// On-screen report preview.
function Paper({ record, language, lookups }) {
  return (
    <BusinessVisaLetterPreview
      form={record.form}
      language={language}
      lookups={lookups}
    />
  )
}

// Dedicated printable document.
function PrintPaper({ record, language, lookups }) {
  return (
    <div className="zrv-hr-vvl-print-cover">
      <BusinessVisaLetterPrintSheet
        form={record.form}
        language={language}
        lookups={lookups}
      />
    </div>
  )
}

// Business visa letter report preview.
export function BusinessVisaLetterReportPreview({
  row,
  onClose,
  lookups = null,
}) {
  return (
    <LetterReportPreview
      row={row}
      recordKey={row.letterId}
      onClose={onClose}
      label="Business visa letter preview"
      loading="Loading the business visa letter…"
      failed="The business visa letter could not be loaded."
      moduleClass="zrv-hr--business-visa-letter"
      load={(signal) =>
        service.getById(row.letterId, { signal })
      }
      paper={(record, language) => (
        <Paper
          record={record}
          language={language}
          lookups={lookups}
        />
      )}
      actions={({ record, language }) => (
        <LetterReportActions
          row={row}
          reference={row.form?.ref_no || row.letterId}
          editPath={`${PATHS.form}/${encodeURIComponent(
            row.letterId,
          )}`}
          editPermission={`${RESOURCE}:UPDATE`}
          viewPermission={`${RESOURCE}:VIEW`}
          loadRecord={() => service.getById(row.letterId)}
          paper={(saved, previewLanguage) => (
            <PrintPaper
              record={saved}
              language={previewLanguage}
              lookups={lookups}
            />
          )}
          moduleClass="zrv-hr--business-visa-letter"
          printNoun="business visa letter"
          language={language}
          previewRecord={record}
        />
      )}
    />
  )
}