// Salary Certificate print sheet — approved Emerald Green Edition design.
// Print-only document rendered through a portal only while printing, so
// the application screen (form, preview aside, language switch and
// navigation) is never the print target. Every value comes from the same
// props the on-screen preview receives (form, record, lang, employee,
// approver) and reads exactly as the preview reads them: employee fields
// from the master employee object, salary rows from SALARY_ROWS, the
// approver name plus position, and the declaration notes are the
// preview's verbatim. Missing values stay an honest placeholder.

import { enDate } from '@/features/hr/recruitment/shared/hrFormat.js'
import { SALARY_ROWS } from './salaryCertificateRows.js'

const EMERALD = '#28634F'
const GREEN = '#3D8B6D'
const SAGE = '#A8BFB2'
const MINT = '#E7F1EB'

const money = (value) =>
  value == null ? '—' : new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value)
const v = (value) => {
  const text = String(value ?? '').trim()
  return text || '—'
}
const dateText = (value) => (value ? enDate(value) : '—')

const TEXT = Object.freeze({
  en: Object.freeze({
    brandMain: 'ZAMIL PLASTIC',
    brandSub: 'DIGITALIZATION',
    orgMain: 'HUMAN RESOURCES',
    orgSub: 'EMPLOYEE SERVICES',
    title: 'Salary Certificate',
    subtitle: 'Official salary certificate for employee verification',
    date: 'Date',
    refNo: 'Ref. No.',
    status: 'Document Status',
    notSaved: 'Not saved yet',
    saved: 'Saved',
    applicant: 'Employee Information',
    name: 'Employee Name',
    no: 'Employee No.',
    nationality: 'Nationality',
    id: 'ID / Passport No.',
    titleField: 'Job Title',
    joined: 'Joining Date',
    division: 'Division',
    salary: 'Salary Details',
    total: 'Total Salary',
    certificateDetails: 'Certificate Details',
    to: 'To',
    approvedBy: 'Approved By',
    declaration: 'Official Declaration',
    notes: Object.freeze([
      'This certificate is issued at the employee’s request, without any legal liability on the company or its affiliates.',
      'Valid for one month from the issue date; any alteration cancels it.',
    ]),
    currency: 'SAR',
  }),
  ar: Object.freeze({
    brandMain: 'زامل للبلاستيك',
    brandSub: 'DIGITALIZATION',
    orgMain: 'الموارد البشرية',
    orgSub: 'خدمات الموظفين',
    title: 'شهادة راتب',
    subtitle: 'شهادة راتب رسمية للتحقق من بيانات الموظف',
    date: 'التاريخ',
    refNo: 'رقم المرجع',
    status: 'حالة المستند',
    notSaved: 'لم يُحفظ بعد',
    saved: 'محفوظ',
    applicant: 'بيانات الموظف',
    name: 'اسم الموظف',
    no: 'رقم الموظف',
    nationality: 'الجنسية',
    id: 'رقم الهوية',
    titleField: 'المسمى الوظيفي',
    joined: 'تاريخ التعيين',
    division: 'القسم',
    salary: 'تفاصيل الراتب',
    total: 'إجمالي الراتب',
    certificateDetails: 'تفاصيل الشهادة',
    to: 'إلى',
    approvedBy: 'اعتماد',
    declaration: 'إقرار رسمي',
    notes: Object.freeze([
      'تم إصدار هذه الشهادة بناءً على طلبه، دون أي مسؤولية قانونية على الشركة أو الشركات التابعة لها.',
      'هذه الشهادة صالحة لمدة شهر واحد من تاريخ الإصدار، وأي تعديل يلغيها.',
    ]),
    currency: 'ريال',
  }),
})

const iconProps = {
  viewBox: '0 0 24 24',
  fill: 'none',
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
}
const icon = (cls, children) => (
  <svg {...iconProps} className={cls}>
    {children}
  </svg>
)
const PEOPLE_ICON = icon(
  'zrv-hr-sc-print__org-icon',
  <g stroke={EMERALD} strokeWidth="1.8">
    <circle cx="9" cy="8" r="3.2" />
    <path d="M3.5 20c1-3.6 3-5.2 5.5-5.2s4.5 1.6 5.5 5.2M16 5.5a3.2 3.2 0 0 1 0 5.8M17.5 14.9c1.7.7 2.7 2.3 3.2 5.1" />
  </g>,
)
const USER_ICON = icon(
  'zrv-hr-sc-print__head-icon',
  <g stroke="#FFFFFF" strokeWidth="1.8">
    <circle cx="12" cy="8" r="3.6" />
    <path d="M4.5 20c1.2-3.8 4-5.4 7.5-5.4s6.3 1.6 7.5 5.4" />
  </g>,
)
const DOC_ICON = icon(
  'zrv-hr-sc-print__head-icon',
  <g stroke={EMERALD} strokeWidth="1.8">
    <path d="M6 3h8l4 4v14H6z" />
    <path d="M14 3v4h4M9 12h6M9 16h6" />
  </g>,
)
const COINS_ICON = icon(
  'zrv-hr-sc-print__head-icon',
  <g stroke="#FFFFFF" strokeWidth="1.7">
    <ellipse cx="9" cy="6.5" rx="5.5" ry="2.4" />
    <path d="M3.5 6.5v5c0 1.3 2.5 2.4 5.5 2.4s5.5-1.1 5.5-2.4v-5M3.5 11.5v5c0 1.3 2.5 2.4 5.5 2.4s5.5-1.1 5.5-2.4v-5" />
    <path d="M17.5 14.5a3.8 3.8 0 1 1-3.4-5" />
  </g>,
)
const CAL_ICON = icon(
  'zrv-hr-sc-print__date-icon',
  <g stroke={EMERALD} strokeWidth="1.8">
    <rect x="3.5" y="5" width="17" height="16" rx="2.5" />
    <path d="M3.5 10h17M8 2.8V7M16 2.8V7" />
  </g>,
)
const CHECK_ICON = icon(
  'zrv-hr-sc-print__head-icon',
  <g stroke={EMERALD} strokeWidth="1.8">
    <circle cx="12" cy="12" r="8.5" />
    <path d="M8.5 12.5l2.5 2.5 4.5-5" />
  </g>,
)

// Compact salary illustration: document, calculator and coin stacks over
// light-green flowing curves (local SVG only — modelled on the approved
// reference's salary artwork).
const ILLUSTRATION = (
  <svg viewBox="0 0 440 150" className="zrv-hr-sc-print__illustration" aria-hidden="true">
    <path d="M6 34C140 8 300 6 434 30" fill="none" stroke={SAGE} strokeWidth="2" strokeDasharray="1 6" strokeLinecap="round" />
    <path d="M4 116C130 140 300 138 436 108" fill="none" stroke={EMERALD} strokeWidth="1.8" opacity="0.5" />
    <path d="M20 132C150 150 310 146 428 122" fill="none" stroke={SAGE} strokeWidth="1.6" />
    {/* coin stacks */}
    <g fill={MINT} stroke={GREEN} strokeWidth="1.6">
      <ellipse cx="72" cy="104" rx="26" ry="8" />
      <path d="M46 104v10c0 4.4 11.6 8 26 8s26-3.6 26-8v-10" />
      <path d="M46 114v10c0 4.4 11.6 8 26 8s26-3.6 26-8v-10" />
      <ellipse cx="72" cy="92" rx="26" ry="8" />
      <ellipse cx="368" cy="110" rx="22" ry="7" />
      <path d="M346 110v9c0 3.9 9.8 7 22 7s22-3.1 22-7v-9" />
      <ellipse cx="368" cy="99" rx="22" ry="7" />
    </g>
    {/* certificate document */}
    <g>
      <rect x="168" y="30" width="104" height="98" rx="9" fill="#FFFFFF" stroke={EMERALD} strokeWidth="2.4" />
      <rect x="168" y="30" width="104" height="26" rx="9" fill={EMERALD} />
      <text x="220" y="48" textAnchor="middle" fontSize="11" fontWeight="700" letterSpacing="2" fill="#FFFFFF">SALARY</text>
      <path d="M184 70h72M184 82h52M184 94h62" stroke={SAGE} strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="250" cy="112" r="10" fill={EMERALD} />
      <path d="M245.5 112l3.2 3.2 6-6.5" fill="none" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </g>
    {/* calculator */}
    <g>
      <rect x="284" y="56" width="62" height="72" rx="8" fill={GREEN} />
      <rect x="294" y="66" width="42" height="16" rx="3" fill="#FFFFFF" />
      <g fill="#FFFFFF">
        <circle cx="302" cy="94" r="3.4" />
        <circle cx="315" cy="94" r="3.4" />
        <circle cx="328" cy="94" r="3.4" />
        <circle cx="302" cy="106" r="3.4" />
        <circle cx="315" cy="106" r="3.4" />
        <circle cx="328" cy="106" r="3.4" />
      </g>
    </g>
    {/* coin with currency mark */}
    <g>
      <circle cx="130" cy="76" r="18" fill={EMERALD} />
      <circle cx="130" cy="76" r="13" fill="none" stroke={MINT} strokeWidth="1.6" />
      <path d="M130 66v20M123 72c2-3 12-3 14 0M123 79c2 3 12 3 14 0" fill="none" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
    </g>
    <circle cx="150" cy="58" r="2.4" fill={EMERALD} />
    <circle cx="368" cy="42" r="2.2" fill={SAGE} />
  </svg>
)

const FOOTER_WAVE = (
  <svg viewBox="0 0 600 44" preserveAspectRatio="none" className="zrv-hr-sc-print__footer-wave" aria-hidden="true">
    <path d="M0 26C120 6 260 40 400 20S560 8 600 16v28H0z" fill={EMERALD} opacity="0.45" />
    <path d="M0 34C140 16 300 44 440 26S580 16 600 22v22H0z" fill={EMERALD} opacity="0.9" />
    <path d="M0 26C120 6 260 40 400 20S560 8 600 16" fill="none" stroke={SAGE} strokeWidth="1.6" />
    <path d="M0 12C160 0 320 20 600 4" fill="none" stroke={MINT} strokeWidth="1.4" />
  </svg>
)

const Field = ({ label, value, ltr }) => (
  <div className="zrv-hr-sc-print__field">
    <dt>{label}</dt>
    <dd dir={ltr ? 'ltr' : undefined}>{value || '—'}</dd>
  </div>
)

function Sheet({ form: f, record, employee, approver, lang, text, ar }) {
  const position =
    approver?.position ||
    (f.approvalName === record?.approvalName ? record?.approvalPosition : '')
  const approverLine = [f.approvalName, position].filter(Boolean).join(' · ')
  const status = record ? text.saved : text.notSaved

  return (
    <article className="zrv-hr-sc-print" lang={ar ? 'ar' : 'en'} dir={ar ? 'rtl' : undefined}>
      <header>
        <div className="zrv-hr-sc-print__brandrow">
          <div className="zrv-hr-sc-print__brand">
            <span className="zrv-hr-sc-print__brand-main">{text.brandMain}</span>
            <span className="zrv-hr-sc-print__brand-sub">{text.brandSub}</span>
          </div>
          <div className="zrv-hr-sc-print__org">
            {PEOPLE_ICON}
            <span>
              <span className="zrv-hr-sc-print__org-main">{text.orgMain}</span>
              <span className="zrv-hr-sc-print__org-sub">{text.orgSub}</span>
            </span>
          </div>
        </div>
        <div className="zrv-hr-sc-print__titleblock">
          <div className="zrv-hr-sc-print__title">
            <h1>{text.title}</h1>
            <span className="zrv-hr-sc-print__title-rule" aria-hidden="true" />
            <p className="zrv-hr-sc-print__subtitle">{text.subtitle}</p>
          </div>
          {ILLUSTRATION}
        </div>
        <dl className="zrv-hr-sc-print__dates">
          <div className="zrv-hr-sc-print__date-cell">
            {CAL_ICON}
            <span>
              <small>{text.date}</small>
              <b dir="ltr">{dateText(f.certDate)}</b>
            </span>
          </div>
          <div className="zrv-hr-sc-print__date-cell">
            {DOC_ICON}
            <span>
              <small>{text.refNo}</small>
              <b dir="ltr">{record?.refNo || '—'}</b>
            </span>
          </div>
          <div className="zrv-hr-sc-print__date-cell">
            {CHECK_ICON}
            <span>
              <small>{text.status}</small>
              <b>{status}</b>
            </span>
          </div>
        </dl>
      </header>

      <section aria-label={text.applicant}>
        <header className="zrv-hr-sc-print__section-head">
          {USER_ICON}
          <h2>{text.applicant}</h2>
        </header>
        <dl className="zrv-hr-sc-print__info">
          <div className="zrv-hr-sc-print__info-col">
            <Field label={text.name} value={v(employee?.name)} />
            <Field label={text.no} value={v(employee?.employeeNo)} ltr />
            <Field label={text.nationality} value={v(employee?.nationality)} />
          </div>
          <span className="zrv-hr-sc-print__info-div" aria-hidden="true" />
          <div className="zrv-hr-sc-print__info-col">
            <Field label={text.id} value={v(employee?.nationalIdentifier)} ltr />
            <Field label={text.titleField} value={v(employee?.jobTitle)} />
            <Field label={text.joined} value={employee?.joiningDate ? enDate(employee.joiningDate) : '—'} ltr />
            <Field label={text.division} value={v(employee?.division)} />
          </div>
        </dl>
      </section>

      <section aria-label={text.salary}>
        <header className="zrv-hr-sc-print__section-head">
          {COINS_ICON}
          <h2>{text.salary}</h2>
        </header>
        <div className="zrv-hr-sc-print__salary-table">
          <table className="zrv-hr-sc-print__salary">
            <thead>
              <tr>
                <th scope="col">{text.salary}</th>
                <th scope="col" className="zrv-hr-sc-print__amount-col">{text.currency}</th>
              </tr>
            </thead>
            <tbody>
              {SALARY_ROWS.map(([key, en, arLab]) => (
                <tr key={key}>
                  <th scope="row">{ar ? arLab : en}</th>
                  <td dir="ltr">{employee ? money(employee[key]) : '—'}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">{text.total}</th>
                <td dir="ltr">{employee ? `${money(employee.totalSalary)} ${text.currency}` : '—'}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <section aria-label={text.certificateDetails}>
        <header className="zrv-hr-sc-print__section-head">
          {DOC_ICON}
          <h2>{text.certificateDetails}</h2>
        </header>
        <dl className="zrv-hr-sc-print__meta">
          <Field label={text.to} value={v(f.toEmpName?.trim())} />
          <Field label={text.date} value={dateText(f.certDate)} ltr />
          <Field label={text.refNo} value={record?.refNo || '—'} ltr />
          <Field label={text.approvedBy} value={v(approverLine) || '—'} />
        </dl>
      </section>

      <section aria-label={text.declaration}>
        <header className="zrv-hr-sc-print__section-head">
          {CHECK_ICON}
          <h2>{text.declaration}</h2>
        </header>
        <div className="zrv-hr-sc-print__purpose">
          {text.notes.map((note) => (
            <p key={note}>{note}</p>
          ))}
        </div>
      </section>

      <footer className="zrv-hr-sc-print__footer">
        {FOOTER_WAVE}
        <div className="zrv-hr-sc-print__footer-row">
          <span>{text.brandMain} / HUMAN RESOURCES</span>
          <span>Page 01 / 01</span>
        </div>
      </footer>
    </article>
  )
}

/**
 * Props mirror the on-screen preview: form (the certificate fields), record
 * (the saved certificate or null), lang (the language object), employee and
 * approver ({ position }).
 */
export default function SalaryCertificatePrintSheet({
  form,
  record = null,
  lang,
  employee,
  approver,
  language,
}) {
  const code = language || form.language
  const isAr = code === 'ar'
  const shared = { form, record, lang, employee, approver }
  return (
    <>
      {!isAr && <Sheet {...shared} text={TEXT.en} ar={false} />}
      {isAr && <Sheet {...shared} text={TEXT.ar} ar />}
    </>
  )
}
