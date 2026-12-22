import { LetterReportActions } from '../../employee-services/shared/LetterReportActions.jsx'
import { LetterReportPreview } from '../../employee-services/shared/LetterReportPreview.jsx'
import { SALARY_CERTIFICATE_PATHS as PATHS } from '../../employee-services/shared/employeeServicesPaths.js'

import { LANGUAGES, salaryCertificateService as service } from './salaryCertificateService.js'

import SalaryCertificatePreview from './SalaryCertificatePreview.jsx'
import SalaryCertificatePrintSheet from './SalaryCertificatePrintSheet.jsx'

import '@/styles/hr-salary-certificate.css'
import '@/styles/hr-salary-certificate-print.css'

// A saved certificate uses its original stored language.
// Preserve the employee names, titles and certificate details.
const formOf = (record) => ({
  language: record.language,
  employee: record.employee,
  certDate: record.certDate,
  toEmpName: record.toEmpName,
  approvalName: record.approvalName,
})

// Standard on-screen preview.
function Paper({ record, language }) {
  return (
    <SalaryCertificatePreview
      form={formOf(record)}
      record={record}
      lang={LANGUAGES[record.language]}
      employee={record.employee}
      language={language}
      approver={{
        position: record.approvalPosition,
      }}
    />
  )
}

// Dedicated print/PDF document.
function PrintPaper({ record, language }) {
  return (
    <div className="zrv-hr-sc-print-cover">
      <SalaryCertificatePrintSheet
        form={formOf(record)}
        record={record}
        language={language}
        employee={record.employee}
        approver={{
          position: record.approvalPosition,
        }}
      />
    </div>
  )
}

// Salary Certificate report preview.
export function SalaryCertificateReportPreview({ row, onClose }) {
  const language = LANGUAGES[row.language]

  return (
    <LetterReportPreview
      key={row.certificateId}
      row={row}
      recordKey={row.certificateId}
      onClose={onClose}
      label="Salary certificate preview"
      loading="Loading the salary certificate…"
      failed="The salary certificate could not be loaded."
      languageSwitch={false}
      initialLanguage={row.language}
      moduleClass="zrv-hr--salary-certificate"
      load={(signal) => service.getById(row.certificateId, { signal })}
      paper={(record, previewLanguage) => <Paper record={record} language={previewLanguage} />}
      actions={({ record, language: previewLanguage }) => (
        <LetterReportActions
          row={row}
          reference={row.refNo || row.certificateId}
          editPath={`${PATHS.form}/${encodeURIComponent(row.certificateId)}`}
          editPermission={`${language.permission}:UPDATE`}
          viewPermission={`${language.permission}:VIEW`}
          canEdit={(saved) => saved?.status === 'DRAFT'}
          loadRecord={() => service.getById(row.certificateId)}
          paper={(saved, printLanguage) => <PrintPaper record={saved} language={printLanguage} />}
          moduleClass="zrv-hr--salary-certificate"
          printNoun="salary certificate"
          language={previewLanguage}
          previewRecord={record}
        />
      )}
    />
  )
}
