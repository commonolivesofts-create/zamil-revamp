// Pagination audit harness (dev-only, not routed).
// Mounts every HR print sheet inside a realistic app shell (sidebar + drawer
// + a clock widget) so that the body:has(...) isolation reproduces exactly as
// in the application. window.__AUDIT__ is set when mounted. Fixtures use the
// same props the pages pass; scenario=normal|long|short, lang=en|ar.
import { createRoot } from 'react-dom/client'

// Global print collision surface: the app loads these on the HR routes.
import '@/index.css'
import '@/styles/hr-recruitment.css'
import '@/styles/hr-employee-services.css'
import '@/styles/hr-employee-services-forms.css'
import '@/styles/hr-appraisal-print.css'
import '@/styles/hr-business-visa-letter-print.css'
import '@/styles/hr-business-visa-print.css'
import '@/styles/hr-clearance-print.css'
import '@/styles/hr-employee-report-print.css'
import '@/styles/hr-idea-print.css'
import '@/styles/hr-project-charter-print.css'
import '@/styles/hr-record-change-print.css'
import '@/styles/hr-reward-print.css'
import '@/styles/hr-salary-certificate-print.css'
import '@/styles/hr-sick-leave-print.css'
import '@/styles/hr-survey-report-print.css'
import '@/styles/hr-tourist-visa-print.css'
import '@/styles/hr-transfer-print.css'
import '@/styles/hr-warning-letter-print.css'

import AppraisalPrintSheet from '@/features/hr/talent-management/performance-appraisal/AppraisalPrintSheet.jsx'
import SalaryCertificatePrintSheet from '@/features/hr/letters/salary-certificate/SalaryCertificatePrintSheet.jsx'
import BusinessVisaRequestPrintSheet from '@/features/hr/letters/business-visa-request/BusinessVisaRequestPrintSheet.jsx'
import BusinessVisaLetterPrintSheet from '@/features/hr/letters/business-visa-letter/BusinessVisaLetterPrintSheet.jsx'
import TouristVisaPrintSheet from '@/features/hr/letters/tourist-visa-letter/TouristVisaPrintSheet.jsx'
import WarningLetterPrintSheet from '@/features/hr/letters/warning-letter/WarningLetterPrintSheet.jsx'
import ClearancePrintSheet from '@/features/hr/employee-services/employee-clearance/ClearancePrintSheet.jsx'
import RecordChangePrintSheet from '@/features/hr/employee-services/personal-status-change/RecordChangePrintSheet.jsx'
import CharterPrintSheet from '@/features/hr/employee-services/project-charter/CharterPrintSheet.jsx'
import IdeaPrintSheet from '@/features/hr/employee-services/share-an-idea/IdeaPrintSheet.jsx'
import SickLeavePrintSheet from '@/features/hr/employee-services/sick-leave/SickLeavePrintSheet.jsx'
import TransferPrintSheet from '@/features/hr/employee-services/transfer-request/TransferPrintSheet.jsx'
import InterviewPrintSheet from '@/features/hr/recruitment/interview-assessment/InterviewPrintSheet.jsx'
import OrientationPrintSheet from '@/features/hr/recruitment/orientation-training/OrientationPrintSheet.jsx'
import RequisitionPrintSheet from '@/features/hr/recruitment/personnel-requisition/RequisitionPrintSheet.jsx'
import ProbationPrintSheet from '@/features/hr/recruitment/probation-evaluation/ProbationPrintSheet.jsx'
import EmployeeReportPrintSheet from '@/features/hr/reports/employee-report/EmployeeReportPrintSheet.jsx'
import SurveyReportPrintSheet from '@/features/hr/reports/survey-report/SurveyReportPrintSheet.jsx'
import RewardPrintSheet from '@/features/hr/talent-management/reward-nomination/RewardPrintSheet.jsx'
import { OfferLetter } from '@/features/hr/recruitment/employment-offer/OfferLetter.jsx'
import { blankOffer } from '@/features/hr/recruitment/employment-offer/offerModel.js'

import { APPRAISAL_TEXT } from '@/features/hr/employee-services/shared/hrEmployeeServicesText.js'
import {
  APPRAISAL_CRITERIA_AR,
  blankAppraisal,
} from '@/features/hr/talent-management/performance-appraisal/appraisalModel.js'

const params = new URLSearchParams(location.search)
const doc = params.get('doc') || 'appraisal'
const scenario = params.get('scenario') || 'normal'
const lang = params.get('lang') || 'en'
const long = scenario === 'long'
const short = scenario === 'short'

const employee = long
  ? {
      employeeNumber: '3275', employeeNo: '3275', name: 'AL-MANSOURI, ABDULRAHMAN MOHAMMED SALEH AL-HARBI AND FAMILY',
      jobTitle: 'Senior Mechanical Engineer', position: 'Senior Mechanical Engineer', grade: 'G7',
      companyName: 'Zamil Plastic', departmentName: 'Information Technology Infrastructure and Digital Transformation Department',
      department: 'IT Department', joinedDate: '2018-03-01', positionDate: '2021-06-15', joiningDate: '2018-03-01',
      yearsInCompany: 7.8, yearsInPosition: 4.5, division: 'IPP BU', divisionName: 'IPP BU',
      nationality: 'Saudi', nationalIdentifier: '1012345678',
      basicSalary: 12000, housingAllowance: 3000, transportAllowance: 500, commAllowance: 200, carAllowance: 0, totalSalary: 15700,
    }
  : {
      employeeNumber: '3275', employeeNo: '3275', name: 'SAYYED, ZAID', jobTitle: 'IT Engineer', position: 'IT Engineer', grade: 'G5',
      companyName: 'Zamil Plastic', departmentName: 'IT Department', department: 'IT Department',
      joinedDate: '2020-01-15', positionDate: '2022-02-01', joiningDate: '2020-01-15',
      yearsInCompany: 5.9, yearsInPosition: 3.8, division: 'IPP BU', divisionName: 'IPP BU',
      nationality: 'Saudi', nationalIdentifier: '1012345678',
      basicSalary: 9000, housingAllowance: 2250, transportAllowance: 400, commAllowance: 150, carAllowance: 0, totalSalary: 11800,
    }
const appraiser = { ...employee, name: 'AHMED AL-SAUD', employeeNumber: '1109' }

// ---------- Appraisal ----------
const criteria = APPRAISAL_CRITERIA_AR.map((label, i) => ({ code: `c${i + 1}`, label }))
const appraisalForm = () => {
  const f = blankAppraisal('annual')
  f.ratings = {}
  criteria.forEach((c, i) => {
    f.ratings[c.code] = {
      rating: short ? null : (i % 5) + 1,
      explanation: short ? '' : long && i === 0 ? 'A'.repeat(400) : `Explanation for criterion ${i + 1}`,
    }
  })
  f.goals = long ? ['Improve documentation.\n'.repeat(8), 'Reduce turnaround time.'] : ['Goal one']
  f.training = long ? ['Advanced Excel.\n'.repeat(5)] : ['Excel basics']
  f.employeeRemarks = long ? 'Employee remarks. '.repeat(30) : 'Employee remarks here'
  f.appraiserRemarks = long ? 'Appraiser remarks. '.repeat(30) : 'Appraiser remarks here'
  f.signatures = { employee: { image: null, date: '2026-12-01' }, appraiser: { image: null, date: null } }
  return f
}
const scale = [
  { grade: 'A', title: 'Outstanding', range: '4.25 – 5.00', description: 'Consistently exceeds expectations in every respect.' },
  { grade: 'B', title: 'Excellent', range: '3.50 – 4.24', description: 'Exceeds expectations in most respects.' },
  { grade: 'C', title: 'Good', range: '2.50 – 3.49', description: 'Meets expectations with occasional exceeding.' },
  { grade: 'D', title: 'Needs Improvement', range: '1.60 – 2.49', description: 'Partially meets expectations; improvement plan required.' },
  { grade: 'E', title: 'Unacceptable', range: 'Below 1.60', description: 'Does not meet expectations; immediate action required.' },
]
const result = { band: scale[2], quotas: { A: 1, B: 1, C: 2, D: 1, E: 1 }, allocation: { A: 0, B: 0, C: 1, D: 0, E: 0 } }
const distribution = { A: 15, B: 30, C: 40, D: 10, E: 5 }

// ---------- Salary Certificate ----------
const salaryForm = { language: lang === 'ar' ? 'ar' : 'en', employee, certDate: '2026-12-10', toEmpName: employee.name, approvalName: 'AHMED AL-SAUD' }
const salaryRecord = { language: salaryForm.language, approvalName: 'AHMED AL-SAUD', approvalPosition: 'HR Director' }

// ---------- Business Visa Request ----------
const bvForm = {
  language: lang === 'ar' ? 'ar' : lang === 'en' ? 'en' : 'bi',
  visitor: employee.name, nationality: 'Saudi', passportNo: 'A12345678', passportExpiry: '2028-05-01',
  arrivalDate: '2026-12-20', visaType: 'Business', company: 'Zamil Plastic', acceptance: 'Visit port',
  inviteeAddress: 'Industrial City, Dammam', telephone: '+966 13 000 0000', fax: '',
  comingFrom: 'Riyadh', via: 'Dammam Airport', travelRoute: 'Route 1', visitPurpose: 'Business meeting',
  saudiEmbassy: 'Riyadh', dept: 'IT Department', travelOther: false, hotelOther: false,
  purpose: long
    ? 'To inspect the production line and attend a series of meetings with the operations and quality teams regarding the new packaging programme and upcoming audit of the plant facilities across two sites.'
    : 'Business meeting',
  embassy: 'Saudi Embassy – Riyadh', expensesPaidBy: 'Company', hotelPaidBy: 'Company',
  expenses: 'Travel and hotel paid by company per policy.',
  otherDetails: long ? 'Other details. '.repeat(16) : '',
  documents: [], docs: [],
}
const bvRecord = { ...bvForm, requestNo: 'BVR-2026-0042', status: 'APPROVED', requestedBy: 'MOHAMMED ALI', divisionName: 'IPP BU', department: 'IT Department', requestDate: '2026-12-09', documents: [] }

// ---------- Letters / visa (Tourist/Warning letter-forms) ----------
const letterEmployee = {
  employee_number: '3275', employeeNumber: '3275', employee_no: '3275', name: employee.name,
  employee_name: employee.name, employee_name_ar: 'زيد السيد',
  nationality: 'Saudi', nationality_ar: 'سعودي', position: 'IT Engineer', position_ar: 'مهندس تقنية المعلومات',
  contract: 'Permanent', contract_ar: 'دائم', salary: 11800, division: 'IPP BU', divisionName: 'IPP BU',
}
const tvDates = { pass_issue_date: '2019-05-01', nati_issue_date: '2019-05-02', position_start_date: '2020-01-15', contract_expired: '2027-01-14' }
const tvForm = {
  curDate: '2026-12-10', division: 'IPP BU', country: 'United Kingdom', employee: letterEmployee,
  tourismTo: long ? 'United Kingdom for an extended business inspection programme across two sites with repeated sentences. '.repeat(4) : 'United Kingdom',
  tourismFrom: 'Saudi Arabia', approvalName: 'AHMED AL-SAUD', dates: tvDates,
}
const tvRecord = { ...tvForm, salaryWord: 'Eleven thousand eight hundred Saudi Riyals only', salaryWordAr: 'أحد عشر ألف وثمانمائة ريال سعودي فقط', status: 'DRAFT', countryAr: 'المملكة المتحدة', tourismFromAr: 'المملكة العربية السعودية', tourismToAr: 'المملكة المتحدة', curDateAr: '١٤ جمادى الآخرة ١٤٤٨ هـ' }
const wlFormLong = {
  warDate: '2026-12-10', irregular: true, absent: true, eating: true, delaying: true, makeProblems: true,
  othersText: long ? 'Others detail. '.repeat(20) : 'Others detail', othersTextAr: '',
  actionText: long ? 'Action taken detail. '.repeat(10) : 'Verbal warning', actionTextAr: '',
  warningLetter: true, warningComment: long ? 'Comment. '.repeat(16) : 'First warning', otherLetter: true, otherComment: '',
}
const wlForm = { ...wlFormLong, warDate: '2026-12-10' }
const wlEmployee = { employeeNo: '3275', name: employee.name, division: 'IPP BU', position: 'IT Engineer' }
// Business Visa Letter snake_case form (as the service returns it).
const bvlForm = {
  employee_name: employee.name, nationality: 'Saudi', nationality_ar: 'سعودي', passport_no: 'A12345678',
  passport_date: '2022-05-01', id_no: '1012345678', id_expiration_date: '2028-01-01', job_title: 'IT Engineer',
  employed_since: '2020-01-15', contract_expiry: '2027-01-14', contract_nature: 'Permanent', monthly_salary: '11800',
  embassy: 'British', embassy_ar: 'البريطانية', visit_place: long ? 'London for a long inspection programme. '.repeat(6) : 'London',
  visit_days: '14', visit_purpose: 'business meetings', expense_employee_name: employee.name, expense_borne_by: 'the company',
  return_employee_name: employee.name, return_statement: 'will return to the Kingdom after completing the visit',
  closing_text: 'Anticipating your assistance in this regard.', division_id: 'div1', request_for: 'business',
}
const bvlLookups = { divisions: [{ value: 'div1', label: 'IPP BU' }], requestFor: [{ value: 'business', en: 'Business' }] }

// ---------- Clearance ----------
const clearanceForm = {
  employee, purpose: long ? 'Resignation clearance. '.repeat(16) : 'Resignation',
  vacationFrom: '2026-12-01', vacationTo: '2026-12-05',
}
const clearanceRecord = { referenceNo: 'CLR-2026-018', status: 'APPROVED', employee, purpose: clearanceForm.purpose, vacationFrom: '2026-12-01', vacationTo: '2026-12-05', receiver: {} }

// ---------- Record Change ----------
const rcCurrent = {
  employeeNumber: '3275', name: employee.name, jobTitleCode: 'IT Engineer', gradeCode: 'G5', levelCode: 'L3',
  familyStatusCode: 'Married', companyCode: 'Zamil Plastic', departmentCode: 'IT Department', divisionCode: 'IPP BU',
  basicSalary: 9000, housingAllowance: 2250, transportAllowance: 400, commAllowance: 150, carAllowance: 0, totalSalary: 11800,
}
const rcRevised = { ...rcCurrent, jobTitleCode: 'Senior IT Engineer', basicSalary: 11000, totalSalary: 13800 }
const rcForm = {
  employee, current: rcCurrent, revised: rcRevised,
  requestDate: '2026-12-02', effectiveDate: '2027-01-01',
  remarks: long ? 'Promotion notes. '.repeat(20) : 'Promotion effective next cycle.',
  views: '', attachments: [],
}
const shown = (key, values) => values?.[key]

// ---------- Charter ----------
const bxEmployee = { ...letterEmployee, employee_name: long ? 'AL-MANSOURI, ABDULRAHMAN MOHAMMED SALEH AL-HARBI AND FAMILY' : employee.name }
const charterForm = {
  idea: { ideaNum: 'SI-2026-0012', title: long ? 'Automate IT service request intake across all business units to reduce turnaround time' : 'Improve IT Service Request Process', businessUnit: 'IPP BU' },
  milestones: {
    formProjectTeam: { start: true, complete: true }, finalizePlan: { start: true, complete: true },
    definePhase: { start: true, complete: false }, analysisPhase: { start: false, complete: false },
    improvementPhase: { start: false, complete: false }, controlPhase: { start: false, complete: false },
    projectSummary: { start: false, complete: false },
  },
  projectManager: employee.name, preparedBy: 'AHMED AL-SAUD',
  expectedStartDate: '2027-01-01', expectedEndDate: long ? '2027-12-31' : '2027-06-30',
  processImpacted: long ? 'Process impacted detail. '.repeat(16) : 'IT service request intake and routing.',
  purpose: long ? 'Purpose statement. '.repeat(14) : 'Reduce turnaround time.',
  expectedDeliverables: long ? 'Deliverables. '.repeat(12) : 'Automated intake form.',
  projectTeam: 'Team members list', supportResources: '', specialNeeds: '',
  processOwner: 'Process owner name', keyStakeholders: '', finalCustomer: bxEmployee.employee_name,
}
const charterRecord = { status: 'APPROVED' }

// ---------- Idea ----------
const ideaForm = {
  employee, division: '300000003618177', investmentCategory: 'auxiliary', projectType: 'innovation',
  title: long ? 'Introduce a simplified and fully automated IT service request process across every business unit to reduce turnaround time and improve the overall employee experience' : 'Improve IT Service Request Process',
  idea: long
    ? 'Introduce a simplified and automated IT service request process to reduce turnaround time and improve user experience.\n\nThe current process requires employees to email several teams and follow up manually. A single intake form with automatic routing, clear ownership and status notifications would remove duplicate work, shorten the average resolution time and make the service measurable.\n\nPhase one covers incident and service requests for the head office. Phase two extends the same flow to the plants.'
    : 'Introduce a simplified and automated IT service request process to reduce turnaround time and improve user experience.',
  hasInvestment: 'yes', investmentValue: '12000', saving: '15000',
}
const ideaRecord = {
  ideaId: '3', idNo: 'SI-2026-0012', employee, division: '300000003618177', divisionName: 'IPP BU',
  title: ideaForm.title, idea: ideaForm.idea, projectType: 'innovation', investmentCategory: 'auxiliary',
  hasInvestment: 'yes', investmentValue: 12000, saving: 15000,
  feasibility: { depreciation: 2400, irr: 42.5, npv: 18000, roi: 525 },
  status: 'DRAFT', creationDate: '2026-12-09', attachments: [],
}
const ideaLookups = {
  divisions: [{ value: '300000003618177', label: 'IPP BU' }],
  projectTypes: [{ value: 'innovation', label: 'Innovation' }],
  investmentCategories: [{ value: 'auxiliary', label: 'Auxiliary', depreciationYears: 5 }],
}

// ---------- Sick Leave ----------
const sickForm = {
  employee, fromDate: '2026-12-01', toDate: '2026-12-03', fromDayType: 'FULL', toDayType: 'FULL',
  comments: long ? 'Sick leave for medical treatment and rest. '.repeat(12) : 'Cold and fever',
}
const sickRecord = { leaveId: 'SL-2026-0091', status: 'APPROVED' }

// ---------- Transfer ----------
const transferProps = {
  employeeName: employee.name, employeeNumber: '3275', jobTitle: 'IT Engineer',
  requestNo: 'TRF-2026-009', statusLabel: 'Approved', requestDate: '2026-12-05', effectiveDate: '2027-01-01',
  current: { jobTitle: 'IT Engineer', section: 'Support', department: 'IT Department', division: 'IPP BU' },
  target: { jobTitle: 'Senior IT Engineer', section: 'Infrastructure', department: 'Operations', division: 'FPP BU' },
  moveLabels: ['Division', 'Department', 'Job title'],
  company: 'Zamil Plastic', bloodType: 'O+',
  director: { name: 'BOSS NAME', title: 'Director' },
  salaryChange: null,
  notes: long ? 'Transfer notes. '.repeat(18) : 'Transfer notes',
}

// ---------- Interview ----------
const interviewForm = {
  candidateName: employee.name, positionId: 'p1', departmentId: 'd1', divisionId: 'div1',
  interviewDate: '2026-12-08', interviewTypeId: 't1', candidateSourceId: 's1', maritalStatusId: 'm1',
  certificateId: 'c1', certificateCheckedId: 'cc1',
  notes: long ? 'Interview notes. '.repeat(24) : 'Sound candidate.',
  questions: Array.from({ length: long ? 18 : 6 }, (_, i) => `Question ${i + 1}`),
  answers: {}, ratings: {}, interviewers: [{ name: 'AHMED AL-SAUD', role: 'Panel' }],
}
const interviewRecord = { ...interviewForm, number: 'INT-2026-077', status: 'COMPLETED' }

// ---------- Orientation ----------
const orientationForm = {
  fromOrient: '2026-12-15', toOrient: '2026-12-19',
  lines: Array.from({ length: long ? 16 : 8 }, (_, i) => ({ activity: `Activity ${i + 1}`, duration: '1 day', trainer: 'Trainer', remarks: '' })),
}
const orientationRecord = { scheduleNumber: 'ORI-2026-021', status: 'SCHEDULED' }

// ---------- Requisition ----------
const requisitionForm = {
  requestDate: '2026-12-02', positionRequired: 'IT Engineer', jobTitle: 'IT Engineer',
  departmentId: 'd1', divisionId: 'div1', headcount: '2',
  justification: long ? 'Justification for the additional headcount. '.repeat(18) : 'Additional engineer needed for support.',
  educationId: 'e1', experience: '3-5 years', salaryRange: '9000-12000', location: 'Dammam HQ',
  requiredDate: '2027-01-15', notes: long ? 'Notes. '.repeat(14) : 'Notes',
}
const requisitionRecord = { requisitionNumber: 'REQ-2026-031', requestDate: '2026-12-02', status: 'APPROVED' }

// ---------- Probation ----------
const probationCriteriaLabels = [
  'Quality / Accuracy of Work', 'Quantity of Work', 'Dependability',
  'Attendance / Punctuality', 'Professional Communication Skills with co-workers/Supervisors',
  'Customer-focused Communication Skills', 'Ability to work as a member of a team; teamwork',
  'Demonstrates Positive Attitude', 'Ability to work independently', 'Open to feedback',
  'Willingness to take on additional responsibilities', 'Complies with company policies and procedures',
  'Exhibits effective problem-solving skills', 'Eagerness to learn new job-related skills',
  'Ask questions and seek guidance as needed', 'Makes progress towards professional development goals',
  'Demonstrates Zamil Group Core Values', 'Initiative', 'Developing Others',
  'Health Safety & Environment (HSE)',
]
const probationForm = {
  formType: 'TRAINEE',
  formDate: '2023-03-16',
  fromDate: '2023-03-07',
  toDate: '2023-06-07',
  employee: {
    name: long ? 'Al-Rashid, Mohammed Abdulrahman Bin Abdullah Bin Saud' : 'HUSSAIN, SYED',
    employeeNumber: '2444',
    departmentName: long ? 'Information Technology & Digital Transformation Department' : 'IT Department',
    position: long ? 'Senior Network and System Administrator — Infrastructure' : 'Network and System Administrator',
    grade: '0',
  },
  lines: probationCriteriaLabels.map((param, i) => ({
    param,
    rating: long ? String((i % 5) + 1) : '5',
  })),
  comment: long ? 'Strong probation performance. '.repeat(18) : '',
  comments: long ? 'Continue structured mentoring. '.repeat(18) : '',
}
const probationRecord = { evaluationNumber: 'PAF / 1064', status: 'APPROVED', preparedBy: 'SAYYED, ZAID' }
const probationLookups = { probation: { formTypes: [{ code: 'TRAINEE', name: 'Trainee' }] } }

// ---------- Employee Report ----------
const erRows = Array.from({ length: long ? 46 : 14 }, (_, i) => ({
  empId: `E${3000 + i}`, employeeNumber: `${3000 + i}`, name: bxEmployee.employee_name + ` ${i + 1}`,
  jobTitle: 'Engineer', contractorName: 'Contractor Co', contractorNumber: 'CN-77',
  department: 'IT Department', division: 'IPP BU', productionSection: 'Support',
  startDate: '2020-01-15', endDate: '2027-01-14', status: 'Active', remark: long ? 'Remark. '.repeat(8) : '',
}))

// ---------- Survey Report (real resolved props) ----------
const surveyScore = (responses, wa) => ({ hasData: responses > 0, score: { weightedScore: 3.9, weightedPercent: 78, responses, stronglyAgree: 30, agree: 48, disagree: 15, stronglyDisagree: 7 } })
const surveySections = Array.from({ length: long ? 10 : 6 }, (_, i) => ({
  key: `s${i}`, en: `Section ${i + 1}: Workplace quality and service experience`, weight: 10,
  score: { weightedPercent: 80 - i * 3 },
}))
const segRow = (label, a, b, c, d) => ({ label, values: [a, b, c, d] })
const surveyResult = {
  ...surveyScore(42, 78),
  charts: {
    age: { chart: { rows: [segRow('18-25', 30, 45, 15, 10), segRow('26-35', 25, 50, 20, 5)] } },
    job: { chart: { rows: [segRow('Staff', 30, 45, 15, 10)] } },
    department: { chart: { rows: [segRow('IT Department', 35, 40, 15, 10), segRow('Operations', 20, 50, 20, 10)] } },
    experience: { chart: { rows: [segRow('0-1 years', 30, 45, 15, 10)] } },
  },
}
const surveyOverall = { hasData: true, score: { weightedScore: 3.9, weightedPercent: 78, responses: 42 }, sections: surveySections }

// ---------- Reward ----------
const rewardForm = {
  employee, month: '2026-12', department: 'it',
  criteria: {
    quality: { rating: 5, comments: long ? 'Quality comments. '.repeat(10) : 'Excellent quality' },
    productivity: { rating: 4, comments: '' }, teamwork: { rating: 5, comments: '' },
    initiative: { rating: 4, comments: '' }, attendance: { rating: 5, comments: '' },
  },
  overallRating: 5,
  justification: long ? 'Justification. '.repeat(28) : 'Outstanding performance this month.',
  achievements: long ? 'Achievements. '.repeat(20) : 'Delivered the migration on time.',
}
const rewardRecord = { ...rewardForm, requestNo: 'RWD-2026-010', status: 'APPROVED' }
const rewardCriteria = [
  { key: 'quality', label: 'Quality of work' },
  { key: 'productivity', label: 'Productivity' },
  { key: 'teamwork', label: 'Teamwork' },
  { key: 'initiative', label: 'Initiative' },
  { key: 'attendance', label: 'Attendance' },
]
const rewardScale = [
  { grade: 'A', range: '4.50 – 5.00', label: 'Outstanding' },
  { grade: 'B', range: '3.50 – 4.49', label: 'Excellent' },
  { grade: 'C', range: '2.50 – 3.49', label: 'Good' },
  { grade: 'D', range: '1.50 – 2.49', label: 'Needs Improvement' },
  { grade: 'E', range: 'Below 1.50', label: 'Unacceptable' },
]

// Cover class each sheet mounts under on its form page (verified in source).
const COVER = {
  appraisal: 'zrv-hr-apr-print-cover',
  salary: 'zrv-hr-sc-print-cover',
  bvrequest: 'zrv-hr-bv-print-cover',
  bvletter: 'zrv-hr-vvl-print-cover',
  tourist: 'zrv-hr-tv-print-cover',
  warning: 'zrv-hr-wl-print-cover',
  clearance: 'zrv-hr-ecl-print-cover',
  recordchange: 'zrv-hr-pcr-print-cover',
  charter: 'zrv-hr-pc-print-cover',
  idea: 'zrv-hr-idea-print-cover',
  sickleave: 'zrv-hr-sl-print-cover',
  transfer: 'zrv-hr-trf-print-cover',
  interview: 'zrv-hr--interview zrv-hr--print-cover',
  orientation: 'zrv-hr--orientation zrv-hr--print-cover',
  requisition: 'zrv-hr--requisition zrv-hr--print-cover',
  probation: 'zrv-hr--probation zrv-hr--print-cover',
  employeereport: 'zrv-hr-er-print-cover',
  surveyreport: 'zrv-hr-sv-print-cover',
  reward: 'zrv-hr-rwd-print-cover',
  offer: 'zrv-hr--offer',
}

function Shell({ children }) {
  return (
    <div style={{ display: 'flex', minHeight: '100vh' }}>
      <aside style={{ width: 240, background: '#0d1512', color: '#fff', padding: 16, position: 'fixed', left: 0, top: 0, bottom: 0 }}>
        <div style={{ fontWeight: 700 }}>ZAMIL DIGITALIZATION</div>
        <div style={{ marginTop: 24, opacity: 0.7 }}>Sidebar home — must not print</div>
        <div style={{ marginTop: 8, opacity: 0.7 }}>SCREEN_BUTTON_DO_NOT_PRINT</div>
      </aside>
      <div id="app-main" data-app-shell="true" style={{ flex: 1, marginLeft: 240, minHeight: '100vh' }}>
        <main id="main-content" className="py-5" style={{ minHeight: 'calc(100vh - 72px)' }}>
          <div className="zrv-main-route-content">
            <h1>SCREEN_FORM_ONLY_TEXT_SHOULD_NOT_PRINT</h1>
            <button type="button">Submit</button>
            <div className="zrv-hr-clock" style={{ position: 'fixed', right: 16, top: 16, background: '#154B3B', color: '#fff', padding: '6px 12px', borderRadius: 999 }}>
              10:24:36
            </div>
            {/* Screen shell stub (RecruitmentShell renders .zrv-hr--<current>).
                Covers are siblings of this shell in the real app, except
                Offer, whose print-source letter lives inside the shell. */}
            {doc === 'offer' ? (
              <div className={COVER[doc]}>{children}</div>
            ) : (
              <>
                <div className={`zrv-hr zrv-hr--${doc}`}>
                  <p>SCREEN_FORM_ONLY_TEXT_SHOULD_NOT_PRINT</p>
                </div>
                {children}
              </>
            )}
          </div>
        </main>
      </div>
    </div>
  )
}

const PORTAL_MODULE = { salary: 'zrv-hr--salary-certificate', bvrequest: 'zrv-hr--business-visa', bvletter: 'zrv-hr--business-visa-letter' }
const renderMode = params.get('mode') || 'form'
function Sheet() {
  switch (doc) {
    case 'appraisal':
      return (
        <AppraisalPrintSheet
          employee={employee}
          appraiser={appraiser}
          period={{ label: '2026 Annual', from: '2026-01-01', to: '2026-12-31' }}
          form={appraisalForm()}
          saved={{ appraisalNumber: 'APR-2026-0042' }}
          criteria={criteria}
          scale={scale}
          distribution={distribution}
          result={result}
          band={scale[2]}
          average={short ? '—' : '3.05'}
          rated={short ? 0 : 20}
          arabic={lang === 'ar'}
          today="2026-12-10"
          statusLabel="Approved"
          T={APPRAISAL_TEXT}
        />
      )
    case 'salary':
      return <SalaryCertificatePrintSheet form={salaryForm} record={salaryRecord} employee={employee} approver={{ position: 'HR Director' }} language={salaryForm.language} />
    case 'bvrequest':
      return <BusinessVisaRequestPrintSheet form={bvForm} record={bvRecord} divisionName="IPP BU" nationality="Saudi" attachments={[]} language={bvForm.language} />
    case 'bvletter':
      return <BusinessVisaLetterPrintSheet form={bvlForm} lookups={bvlLookups} language={lang === 'ar' ? 'ar' : lang === 'en' ? 'en' : 'bi'} />
    case 'touristportal':
      return (
        <div className="zrv-ir-letter-print" aria-hidden="true">
          <TouristVisaPrintSheet form={tvForm} record={tvRecord} employee={bxEmployee} approver={{ position: 'HR Director' }} language={lang === 'ar' ? 'ar' : lang === 'bi' ? 'bi' : 'en'} />
        </div>
      )
    case 'warningportal':
      return (
        <div className="zrv-ir-letter-print" aria-hidden="true">
          <WarningLetterPrintSheet form={wlForm} record={wlForm} employee={wlEmployee} warningNo="WRN-2026-007" language={lang === 'ar' ? 'ar' : lang === 'bi' ? 'bi' : 'en'} />
        </div>
      )
    case 'clearance':
      return <ClearancePrintSheet form={clearanceForm} record={clearanceRecord} receiverLabel="" />
    case 'recordchange':
      return <RecordChangePrintSheet employee={employee} current={rcCurrent} revised={rcRevised} form={rcForm} saved={rcForm} status="APPROVED" hijri={null} approvals={[]} shown={shown} totalNow={11800} totalRevised={13800} />
    case 'charter':
      return <CharterPrintSheet form={charterForm} record={charterRecord} />
    case 'idea':
      return <IdeaPrintSheet form={ideaForm} record={ideaRecord} lookups={ideaLookups} />
    case 'sickleave':
      return <SickLeavePrintSheet form={sickForm} record={sickRecord} days={3} language={lang === 'ar' ? 'ar' : lang === 'bi' ? 'bi' : 'en'} />
    case 'transfer':
      return <TransferPrintSheet {...transferProps} />
    case 'interview':
      return <InterviewPrintSheet form={interviewForm} record={interviewRecord} statusLabel="Completed" position="IT Engineer" divisionName="IPP BU" interviewTypeName="Technical" candidateSourceName="Direct" maritalStatusName="Single" certificateName="Bachelor" certificateCheckedName="Verified" interviewers={formInterviewers()} />
    case 'orientation':
      return <OrientationPrintSheet employee={employee} record={orientationRecord} form={orientationForm} status="SCHEDULED" scheduledBy="Scheduler" />
    case 'requisition':
      return <RequisitionPrintSheet form={requisitionForm} record={requisitionRecord} department="IT Department" statusLabel="Approved" loggedInName="REQUESTER" />
    case 'probation':
      return <ProbationPrintSheet form={probationForm} record={probationRecord} lookups={probationLookups} totalRating={undefined} resultLabel={undefined} preparedBy={probationRecord.preparedBy} approvedBy={long ? 'HR Manager' : ''} />
    case 'employeereport':
      return <EmployeeReportPrintSheet headcount={{ total: 128, active: 120, inactive: 8 }} departments={[{ key: 'it', label: 'IT Department', count: 42 }]} departmentsMore={0} contractors={[{ key: 'c1', label: 'Contractor Co', count: 5 }]} contractorsMore={0} breakdownItems={[{ key: 'started', label: 'Started', count: 30 }]} rows={erRows} sortLabel="Name" sortOrder="Asc" filtersMeta={[{ label: 'Division', value: 'IPP BU' }]} generatedOn="2026-12-10" />
    case 'surveyreport':
      return <SurveyReportPrintSheet overall={surveyOverall} result={surveyResult} question={{ en: 'How would you rate the service quality provided to your department?', sectionEn: 'Workplace quality' }} applied={{}} categoryApplied={null} categoryScore={null} yearsApplied={['2026']} yearChart={{ rows: [segRow('2025', 28, 44, 18, 10)] }} activeFilters={0} />
    case 'offer':
      return <OfferLetter form={offerForm} language={lang === 'ar' ? 'ar' : lang === 'en' ? 'en' : 'bi'} printSource />
    case 'reward':
      return <RewardPrintSheet form={rewardForm} record={rewardRecord} requestor={{ name: 'NOMINATOR' }} criteria={rewardCriteria} scale={rewardScale} />
    default:
      return <div data-testid="missing">Unknown doc: {doc}</div>
  }
}

const offerForm = (() => {
  const base = blankOffer('2026-12-10')
  const b = base.benefits
  return {
    ...base,
    position: 'IT Engineer',
    acceptByDate: '2026-12-25',
    division: 'IPP BU',
    salutation: 'Mr.',
    salutationAr: 'السيد',
    candidateNameEn: 'SAYYED, ZAID',
    candidateNameAr: 'سيد، زيد',
    intNo: 'INT-2026-0011',
    reqNo: 'REQ-2026-0042',
    applicant: 'SAYYED, ZAID',
    candidateEmail: 'zaid@example.com',
    comments: 'Welcome to Zamil Plastic.',
    benefits: {
      ...b,
      start: { en: '2027-01-05', ar: '05/01/2027', linked: false },
      basic: { en: '9000', ar: '', linked: true },
      housing: { en: '2250', ar: '', linked: true },
      transport: { en: '800', ar: '', linked: true },
      contract: { en: 'Two years renewable', ar: '', linked: true },
    },
  }
})()

function formInterviewers() {
  return interviewForm.interviewers || []
}

createRoot(document.getElementById('root')).render(
  renderMode === 'portal' ? (
    <div className={`zrv-hr ${PORTAL_MODULE[doc] || ''} zrv-ir-letter-print`} aria-hidden="true">
      <div className="zrv-hr-body">
        <div className="zrv-hr-side">
          <div className={COVER[doc] || 'unknown-cover'}>
            <Sheet />
          </div>
        </div>
      </div>
    </div>
  ) : (
    <Shell>
      <div className={COVER[doc] || 'unknown-cover'} aria-hidden="true">
        <Sheet />
      </div>
    </Shell>
  ),
)

window.__AUDIT__ = { doc, scenario, lang }
