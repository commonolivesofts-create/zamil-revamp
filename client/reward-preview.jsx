import { createRoot } from 'react-dom/client'
import '@/styles/hr-reward-print.css'
import RewardPrintSheet from '@/features/hr/talent-management/reward-nomination/RewardPrintSheet.jsx'

const scenario = new URLSearchParams(location.search).get('scenario') || 'normal'
const long = scenario === 'long'

const criteria = [
  { lineNumber: 0, criterion: 'Adherence to Core Values' },
  { lineNumber: 1, criterion: 'Demonstrates Excellence in Production' },
  { lineNumber: 2, criterion: 'Demonstrate Excellence in Quality - Production' },
  { lineNumber: 3, criterion: 'Demonstrate Excellence in Overall Work Performance' },
]
const scale = [
  { code: 'A', label: 'At Standard' },
  { code: 'AS', label: 'Above Standard' },
  { code: 'BS', label: 'Below Standard' },
  { code: 'CS', label: 'Close to Standard' },
]

const employee = {
  employeeId: '2509',
  employeeNumber: '2509',
  name: long ? 'AL-MANSOURI, ABDULRAHMAN MOHAMMED SALEH AL-HARBI' : 'ALBOQAMI AZAA',
  email: 'a.boqami@zamilplastic.com',
  position: long
    ? 'Senior Production Planning and Quality Assurance Supervisor'
    : 'Receptionist',
  departmentName: long
    ? 'Production Planning and Quality Control Department'
    : 'Administration',
}

const remark = long
  ? 'The employee consistently exceeded the expectations of the section throughout the nomination period. He coordinated the daily production plan with the maintenance, quality and warehouse teams, kept the line running through two unplanned stoppages and covered a colleague’s shift during the annual stock count. His documentation was complete, and every handover he prepared was used as the reference example for the rest of the team during the quarter.'
  : 'The employee consistently exceeded the expectations of the section and supported the team throughout the nomination period.'

const lines = long
  ? [
      {
        rating: 'AS',
        remark:
          'Upheld the core values in every interaction with the plant teams, escalated two compliance issues before they affected the line and coached three new joiners on the reporting standard.',
      },
      {
        rating: 'AS',
        remark:
          'Improved the changeover sequence on the packaging line, shortening the average setup time and keeping the shift output above target for eleven consecutive weeks.',
      },
      {
        rating: 'A',
        remark: 'Maintained the required quality records with no findings in the monthly audit.',
      },
      {
        rating: 'AS',
        remark:
          'Covered an absent supervisor at short notice and completed every handover without interrupting production.',
      },
    ]
  : [
      { rating: 'AS', remark: 'Upheld the core values in every interaction with the plant teams.' },
      { rating: 'AS', remark: 'Improved the changeover sequence on the packaging line.' },
      { rating: 'A', remark: 'Maintained the required quality records with no audit findings.' },
      { rating: 'AS', remark: 'Covered an absent supervisor at short notice.' },
    ]

const form = {
  department: 'production',
  employee,
  activityDate: '2026-12-08',
  overallRating: 'AS',
  remark,
  lines,
}

const record =
  scenario === 'unsaved'
    ? null
    : {
        nominationId: '4417',
        requestNo: 'PROD-2026-0041',
        department: 'production',
        employee,
        activityDate: '2026-12-08',
        overallRating: 'AS',
        remark,
        status: scenario === 'approved' ? 'APPROVED' : 'DRAFT',
        lines,
      }

const printedForm = scenario === 'unsaved' ? { ...form, employee: null, department: '', remark: '', lines: [] } : form

setTimeout(() => {
  const rect = (selector) => {
    const node = document.querySelector(selector)
    if (!node) return null
    const box = node.getBoundingClientRect()
    return { top: Math.round(box.top), height: Math.round(box.height) }
  }
  const article = document.querySelector('.zrv-hr-rwd-print')
  document.body.dataset.measure = JSON.stringify({
    mm: 3.7795,
    pageHeightPx: Math.round(297 * 3.7795),
    total: Math.round(article.getBoundingClientRect().height),
    masthead: rect('.zrv-hr-rwd-print__masthead'),
    banner: rect('.zrv-hr-rwd-print__banner'),
    spotlight: rect('.zrv-hr-rwd-print__spotlight'),
    strip: rect('.zrv-hr-rwd-print__details-bar'),
    section1: rect('.zrv-hr-rwd-print__section'),
    ribbon: rect('.zrv-hr-rwd-print__ribbon'),
    quote: rect('.zrv-hr-rwd-print__quote-box'),
    signatures: rect('.zrv-hr-rwd-print__signatures'),
    footer: rect('.zrv-hr-rwd-print__footer'),
  })
}, 400)

createRoot(document.getElementById('root')).render(
  <div className="zrv-hr-rwd-print-cover">
    <RewardPrintSheet
      form={printedForm}
      record={record}
      requestor={{ employeeNumber: '3275', name: 'SAYYED, ZAID' }}
      criteria={scenario === 'unsaved' ? [] : criteria}
      scale={scale}
    />
  </div>,
)
