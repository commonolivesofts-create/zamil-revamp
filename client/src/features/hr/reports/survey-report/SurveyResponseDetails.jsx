import { COMMON_TEXT } from '@/features/hr/recruitment/shared/text/commonText.js'
import { enDate } from '@/features/hr/recruitment/shared/hrFormat.js'
import {
  DetailFacts,
  DetailSection,
} from '@/features/hr/recruitment/shared/components/ReportDrawer.jsx'

const present = (value) => value !== null && value !== undefined && String(value).trim() !== ''
const date = (value) => (present(value) ? enDate(String(value).slice(0, 10)) : COMMON_TEXT.dash)

// Survey responses are anonymous: only the demographics and the submission
// date are stored, so the drawer shows exactly those facts in two sections
// and states that no employee identity is linked to the response.
export function SurveyResponseDetails({ row }) {
  return (
    <>
      <DetailSection
        label="Response details"
        icon="clipboard-list"
        title="Response details"
        description={`Complete saved response for ${row.responseId}`}
        bare
      >
        <DetailFacts
          columns={3}
          facts={[
            ['Response ID', row.responseId],
            ['Survey year', row.year],
            ['Survey date', date(row.submittedAt)],
            ['Response lines', row.lineCount == null ? COMMON_TEXT.dash : String(row.lineCount)],
          ]}
        />
        <p className="zrv-ir-detail-note">
          Responses are anonymous: the survey stores the demographics and the submission date only.
        </p>
      </DetailSection>

      <DetailSection
        label="Respondent profile"
        icon="user-round"
        title="Respondent profile"
        description="Anonymous demographics of the respondent"
        tone="mint"
      >
        <DetailFacts
          columns={3}
          facts={[
            ['Age', row.ageBand],
            ['Job level', row.jobLevel],
            ['Department', row.department],
            ['Experience', row.experience],
          ]}
        />
      </DetailSection>
    </>
  )
}
