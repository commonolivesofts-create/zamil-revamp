import { createRoot } from 'react-dom/client'
import '@/styles/hr-idea-print.css'
import IdeaPrintSheet from '@/features/hr/employee-services/share-an-idea/IdeaPrintSheet.jsx'

const params = new URLSearchParams(location.search)
const scenario = params.get('scenario') || 'normal'

const lookups = {
  divisions: [
    { value: '300000003618177', label: 'IPP BU' },
    { value: '300000003618190', label: 'FPP BU' },
  ],
  projectTypes: [
    { value: 'innovation', label: 'Innovation' },
    { value: 'development', label: 'Development' },
    { value: 'environmental', label: 'Environmental' },
    { value: 'automation', label: 'Automation' },
  ],
  investmentCategories: [
    { value: 'auxiliary', label: 'Auxiliary', depreciationYears: 5 },
    { value: 'material', label: 'Material', depreciationYears: 0 },
    { value: 'computer', label: 'Computer', depreciationYears: 4 },
  ],
}

const long = scenario === 'long'
const employee = {
  employeeId: '3275',
  employeeNumber: '3275',
  name: long
    ? 'AL-MANSOURI, ABDULRAHMAN MOHAMMED SALEH AL-HARBI'
    : 'SAYYED, ZAID',
  departmentName: long
    ? 'Information Technology Infrastructure and Digital Transformation Department'
    : 'IT Department',
  position: 'IT Department',
  divisionId: '300000003618177',
}

const form = {
  employee,
  division: '300000003618177',
  investmentCategory: scenario === 'noinvest' ? 'material' : 'auxiliary',
  projectType: 'innovation',
  title: long
    ? 'Introduce a simplified and fully automated IT service request process across every business unit to reduce turnaround time and improve the overall employee experience'
    : 'Improve IT Service Request Process',
  idea:
    scenario === 'unsaved'
      ? ''
      : long
        ? 'Introduce a simplified and automated IT service request process to reduce turnaround time and improve user experience.\n\nThe current process requires employees to email several teams and follow up manually. A single intake form with automatic routing, clear ownership and status notifications would remove duplicate work, shorten the average resolution time and make the service measurable.\n\nPhase one covers incident and service requests for the head office. Phase two extends the same flow to the plants, with a dashboard for the IT manager and a monthly service review.'
        : 'Introduce a simplified and automated IT service request process to reduce turnaround time and improve user experience.',
  hasInvestment: scenario === 'noinvest' ? 'no' : 'yes',
  investmentValue: scenario === 'noinvest' ? '' : '12000',
  saving: scenario === 'noinvest' ? '' : '15000',
}

const record =
  scenario === 'unsaved'
    ? null
    : {
        ideaId: '3',
        idNo: 'SI-2026-0012',
        employee,
        division: form.division,
        divisionName: 'IPP BU',
        title: form.title,
        idea: form.idea,
        projectType: form.projectType,
        investmentCategory: form.investmentCategory,
        hasInvestment: form.hasInvestment,
        investmentValue: scenario === 'noinvest' ? 0 : 12000,
        saving: scenario === 'noinvest' ? 0 : 15000,
        feasibility:
          scenario === 'nofinance'
            ? null
            : { depreciation: 2400, irr: 42.5, npv: 18000, roi: 525 },
        status: scenario === 'approved' ? 'APPROVED' : 'DRAFT',
        creationDate: '2026-12-09',
        attachments: [],
      }

const preview = params.get('preview') === '1'

createRoot(document.getElementById('root')).render(
  <div>
    {preview && (
      <style>{`.zrv-hr-idea-print-cover{display:block!important} .screen-only{display:none!important} body{margin:0;background:#fff}`}</style>
    )}
    <div className="screen-only" style={{ padding: 20 }}>
      <h1>ZRV_SCREEN_SECRET_APP_SHELL_SIDEBAR_SHOULD_NOT_PRINT_42</h1>
      <p>SCREEN_FORM_ONLY_TEXT_SHOULD_NOT_PRINT</p>
      <button type="button">SCREEN_BUTTON_DO_NOT_PRINT</button>
    </div>
    <div className="zrv-hr-idea-print-cover">
      <IdeaPrintSheet form={form} record={record} lookups={lookups} />
    </div>
  </div>,
)
