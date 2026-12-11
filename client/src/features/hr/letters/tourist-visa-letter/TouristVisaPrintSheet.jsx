// Tourist Visa Letter print sheet — approved design with refinements.
// Print-only document rendered through a portal only while printing, so
// the application screen (form, preview aside, language switch and
// navigation) is never the print target. Every value comes from the same
// props the on-screen preview receives (form, record, employee, approver,
// language) and reads exactly as the preview reads them: the addressee is
// the preview's `The Consul General of <country>`, the Hijri date and the
// Arabic country names are the preview's saved-stored values (shown only
// while their English value is unchanged), the salary amount and the
// stored salary-words are the preview's, and the closing plus the
// approver name/position match its wording verbatim. The reference's
// illustrative visit dates, duration and salary are never used — the
// overview shows the letter date, Hijri date and saved/unsaved state that
// this letter actually stores. Missing values stay an honest placeholder;
// nothing is invented.

import { enDate, arDate } from '@/features/hr/recruitment/shared/hrFormat.js'
import { DATE_FIELDS } from './touristVisaService.js'

const EMERALD = '#28634F'
const GREEN = '#3D8B6D'
const SAGE = '#A8BFB2'
const MINT = '#E7F1EB'

// Same readings as the on-screen preview: money, dates, stored Arabic.
const money = (value) => {
  const number = Number(String(value ?? '').replace(/,/g, ''))
  return value === '' || !Number.isFinite(number)
    ? String(value ?? '')
    : new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(number)
}
const arabicOf = (record, key, current, saved) =>
  record && current === saved ? record[key] || '' : ''
// A filled value, or an honest placeholder where the letter has none.
const v = (value) => {
  const text = String(value ?? '').trim()
  return text || '—'
}
const dateText = (value, ar) => {
  const rendered = ar ? arDate(value) : enDate(value)
  return rendered || '—'
}

const TEXT = Object.freeze({
  en: Object.freeze({
    brandMain: 'ZAMIL PLASTIC',
    brandSub: 'DIGITALIZATION',
    orgMain: 'HUMAN RESOURCES',
    orgSub: 'EMPLOYEE SERVICES',
    title: 'Tourist Visa Letter',
    subtitle: 'Visa support letter for tourism purpose',
    letterDate: 'Letter Date',
    hijriDate: 'Hijri Date',
    refNo: 'Ref. No.',
    division: 'Division',
    status: 'Document Status',
    notSaved: 'Not saved yet',
    saved: 'Saved',
    to: 'To',
    applicant: 'Applicant Information',
    name: 'Name',
    nationality: 'Nationality',
    passport: 'Passport No.',
    nationalId: 'National ID',
    position: 'Position',
    contract: 'Contract',
    employment: 'Employment Details',
    passIssue: 'Passport Issue Date',
    idIssue: 'National ID Issue Date',
    positionStart: 'Position Start Date',
    contractExpiry: 'Contract Expiry Date',
    travel: 'Travel Information',
    from: 'From',
    toCountry: 'To',
    salary: 'Salary',
    totalSalary: 'Total Salary',
    closing: 'Anticipating your assistance in this regard.',
    closingTitle: 'Closing and Approval',
  }),
  ar: Object.freeze({
    brandMain: 'زامل للبلاستيك',
    brandSub: 'DIGITALIZATION',
    orgMain: 'الموارد البشرية',
    orgSub: 'خدمات الموظفين',
    title: 'خطاب تأشيرة سياحية',
    subtitle: 'خطاب دعم لتأشيرة السياحة',
    letterDate: 'تاريخ الخطاب',
    hijriDate: 'التاريخ الهجري',
    refNo: 'رقم المرجع',
    division: 'القسم',
    status: 'حالة المستند',
    notSaved: 'لم يُحفظ بعد',
    saved: 'محفوظ',
    to: 'إلى',
    applicant: 'بيانات المتقدم',
    name: 'الاسم',
    nationality: 'الجنسية',
    passport: 'رقم الجواز',
    nationalId: 'الهوية الوطنية',
    position: 'المنصب',
    contract: 'العقد',
    employment: 'تفاصيل التوظيف',
    passIssue: 'تاريخ إصدار الجواز',
    idIssue: 'تاريخ إصدار الهوية الوطنية',
    positionStart: 'تاريخ بدء الوظيفة',
    contractExpiry: 'انتهاء العقد في',
    travel: 'معلومات السفر',
    from: 'من',
    toCountry: 'إلى',
    salary: 'الراتب',
    totalSalary: 'إجمالي الراتب',
    closing: 'وتفضلوا بقبول فائق الاحترام ،،،',
    closingTitle: 'الختام والاعتماد',
  }),
})

const DATE_LABEL = Object.freeze({
  pass_issue_date: 'passIssue',
  nati_issue_date: 'idIssue',
  position_start_date: 'positionStart',
  contract_expired: 'contractExpiry',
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
  'zrv-hr-tv-print__org-icon',
  <g stroke={EMERALD} strokeWidth="1.8">
    <circle cx="9" cy="8" r="3.2" />
    <path d="M3.5 20c1-3.6 3-5.2 5.5-5.2s4.5 1.6 5.5 5.2M16 5.5a3.2 3.2 0 0 1 0 5.8M17.5 14.9c1.7.7 2.7 2.3 3.2 5.1" />
  </g>,
)
const USER_ICON = icon(
  'zrv-hr-tv-print__head-icon',
  <g stroke="#FFFFFF" strokeWidth="1.8">
    <circle cx="12" cy="8" r="3.6" />
    <path d="M4.5 20c1.2-3.8 4-5.4 7.5-5.4s6.3 1.6 7.5 5.4" />
  </g>,
)
const ROUTE_PLANE_ICON = icon(
  'zrv-hr-tv-print__route-icon',
  <g stroke={EMERALD} strokeWidth="1.7">
    <path d="M21 3L10.5 13.5M21 3l-6.5 18-3.8-7.2L3 10z" />
  </g>,
)
const DOC_ICON = icon(
  'zrv-hr-tv-print__meta-icon',
  <g stroke={EMERALD} strokeWidth="1.8">
    <path d="M6 3h8l4 4v14H6z" />
    <path d="M14 3v4h4M9 12h6M9 16h6" />
  </g>,
)
const GRID_ICON = icon(
  'zrv-hr-tv-print__meta-icon',
  <g stroke={EMERALD} strokeWidth="1.8">
    <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
    <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
    <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
    <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
  </g>,
)
const COINS_ICON = icon(
  'zrv-hr-tv-print__head-icon',
  <g stroke="#FFFFFF" strokeWidth="1.7">
    <ellipse cx="9" cy="6.5" rx="5.5" ry="2.4" />
    <path d="M3.5 6.5v5c0 1.3 2.5 2.4 5.5 2.4s5.5-1.1 5.5-2.4v-5M3.5 11.5v5c0 1.3 2.5 2.4 5.5 2.4s5.5-1.1 5.5-2.4v-5" />
    <path d="M17.5 14.5a3.8 3.8 0 1 1-3.4-5" />
  </g>,
)
const CAL_ICON = icon(
  'zrv-hr-tv-print__meta-icon',
  <g stroke={EMERALD} strokeWidth="1.8">
    <rect x="3.5" y="5" width="17" height="16" rx="2.5" />
    <path d="M3.5 10h17M8 2.8V7M16 2.8V7" />
  </g>,
)
const STATUS_ICON = icon(
  'zrv-hr-tv-print__meta-icon',
  <g stroke={EMERALD} strokeWidth="1.8">
    <circle cx="12" cy="12" r="8.5" />
    <path d="M8.5 12.5l2.5 2.5 4.5-5" />
  </g>,
)

// Compact travel illustration: skyline, palms, aircraft, passport, visa
// document and suitcase over light-green flowing curves (local SVG only —
// modelled on the approved reference's tourism artwork).
const ILLUSTRATION = (
  <svg viewBox="0 0 440 150" className="zrv-hr-tv-print__illustration" aria-hidden="true">
    <path d="M6 34C140 8 300 6 434 30" fill="none" stroke={SAGE} strokeWidth="2" strokeDasharray="1 6" strokeLinecap="round" />
    <path d="M4 116C130 140 300 138 436 108" fill="none" stroke={EMERALD} strokeWidth="1.8" opacity="0.5" />
    <path d="M20 132C150 150 310 146 428 122" fill="none" stroke={SAGE} strokeWidth="1.6" />
    {/* skyline */}
    <g fill={MINT} stroke={SAGE} strokeWidth="1.2">
      <rect x="18" y="76" width="20" height="42" rx="2" />
      <rect x="44" y="62" width="22" height="56" rx="2" />
      <rect x="72" y="84" width="18" height="34" rx="2" />
      <rect x="386" y="70" width="20" height="48" rx="2" />
      <rect x="412" y="84" width="18" height="34" rx="2" />
    </g>
    {/* palm trees */}
    <g fill="none" stroke={GREEN} strokeWidth="2" strokeLinecap="round">
      <path d="M104 118c-2-14 1-26 7-34" />
      <path d="M111 84c-6-6-13-8-20-7M111 84c-3-8-8-13-15-16M111 84c1-8 5-15 11-19M111 84c7-5 14-6 21-4" />
      <path d="M330 118c2-12-1-22-6-29" />
      <path d="M324 89c5-5 11-7 17-6M324 89c2-7 6-11 12-13M324 89c0-6-3-12-9-15" />
    </g>
    {/* aircraft */}
    <g transform="translate(70 16) rotate(-8)">
      <path d="M6 22C38 8 74 2 104 6c-22 12-48 22-78 24-8 1-16-1-20-8z" fill={EMERALD} />
      <path d="M34 28l-14 16h12l10-13z" fill={GREEN} />
      <path d="M52 12l10-10 3 12z" fill={GREEN} />
      <circle cx="78" cy="10" r="3" fill="#FFFFFF" />
      <circle cx="90" cy="9" r="3" fill="#FFFFFF" />
    </g>
    {/* passport */}
    <g>
      <rect x="168" y="34" width="104" height="94" rx="9" fill="#154B3B" />
      <rect x="168" y="34" width="14" height="94" rx="7" fill={EMERALD} />
      <circle cx="220" cy="66" r="15" fill="none" stroke={MINT} strokeWidth="2" />
      <path d="M205 66h30M220 51c5 5 5 25 0 30M220 51c-5 5-5 25 0 30" fill="none" stroke={MINT} strokeWidth="1.6" />
      <text x="220" y="102" textAnchor="middle" fontSize="11" fontWeight="700" letterSpacing="2" fill="#FFFFFF">PASSPORT</text>
      <path d="M198 112h44" stroke={SAGE} strokeWidth="2" strokeLinecap="round" />
    </g>
    {/* visa document */}
    <g>
      <rect x="248" y="52" width="96" height="76" rx="8" fill="#FFFFFF" stroke={EMERALD} strokeWidth="2.4" />
      <text x="296" y="76" textAnchor="middle" fontSize="13" fontWeight="800" letterSpacing="3" fill={EMERALD}>VISA</text>
      <path d="M262 88h68M262 99h52" stroke={SAGE} strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="330" cy="122" r="10" fill={EMERALD} />
      <path d="M325.5 122l3.2 3.2 6-6.5" fill="none" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </g>
    {/* suitcase with a hat */}
    <g>
      <rect x="128" y="86" width="34" height="32" rx="5" fill={GREEN} />
      <path d="M138 86v-4a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v4" fill="none" stroke={GREEN} strokeWidth="2.4" />
      <path d="M132 86c2-7 6-11 13-11s11 4 13 11z" fill="#C9A227" />
      <path d="M128 88h38" stroke={GREEN} strokeWidth="2.4" />
    </g>
    <circle cx="150" cy="58" r="2.4" fill={EMERALD} />
    <circle cx="368" cy="42" r="2.2" fill={SAGE} />
  </svg>
)

const FOOTER_WAVE = (
  <svg viewBox="0 0 600 44" preserveAspectRatio="none" className="zrv-hr-tv-print__footer-wave" aria-hidden="true">
    <path d="M0 26C120 6 260 40 400 20S560 8 600 16v28H0z" fill={EMERALD} opacity="0.45" />
    <path d="M0 34C140 16 300 44 440 26S580 16 600 22v22H0z" fill={EMERALD} opacity="0.9" />
    <path d="M0 26C120 6 260 40 400 20S560 8 600 16" fill="none" stroke={SAGE} strokeWidth="1.6" />
    <path d="M0 12C160 0 320 20 600 4" fill="none" stroke={MINT} strokeWidth="1.4" />
  </svg>
)

const MetaItem = ({ iconNode, label, value, ltr }) => (
  <span className="zrv-hr-tv-print__meta-item">
    {iconNode}
    <span>
      <small>{label}</small>
      <b dir={ltr ? 'ltr' : undefined}>{value || '—'}</b>
    </span>
  </span>
)

const SectionHead = ({ children }) => (
  <header className="zrv-hr-tv-print__section-head" style={{ margin: '16px 0 12px', paddingBottom: '6px', borderBottom: '1px solid #CDEBDD', color: '#087A50' }}>
    <h2 className="zrv-hr-tv-print__section-title" style={{ fontWeight: 600, fontSize: '1rem', letterSpacing: '-0.01em', color: '#087A50', margin: '0', display: 'flex', alignItems: 'center' }}>
      {children}
    </h2>
  </header>
)

// Label/value row: improved spacing, consistent font weights, better alignment.
const Row = ({ label, value, ltr }) => (
  <div className="zrv-hr-tv-print__row" style={{ marginBottom: '6px' }}>
    <dt className="zrv-hr-tv-print__label" style={{ fontWeight: 500, color: '#064E35', fontSize: '0.875rem', marginRight: '8px' }}>{label}</dt>
    <dd className="zrv-hr-tv-print__value" dir={ltr ? 'ltr' : undefined} style={{ fontWeight: 400, color: '#202B26', fontSize: '0.875rem' }}>{value || '—'}</dd>
  </div>
)

function Sheet({ form: f, record, employee, approver, text, ar }) {
  const countryAr = arabicOf(record, 'countryAr', f.country, record?.country)
  const fromAr = arabicOf(record, 'tourismFromAr', f.tourismFrom, record?.tourismFrom)
  const toAr = arabicOf(record, 'tourismToAr', f.tourismTo, record?.tourismTo)
  const hijri = arabicOf(record, 'curDateAr', f.curDate, record?.curDate)
  const countryLine = f.country ? `The Consul General of ${f.country}` : ''
  const salaryAmount = employee ? `${money(employee.salary)} SAR` : ''
  const salaryWords = ar ? record?.salaryWordAr || record?.salaryWord || '' : record?.salaryWord || ''
  const approverLine = [f.approvalName, approver?.position].filter(Boolean).join(' · ')
  const empName = ar ? employee?.employee_name_ar || employee?.employee_name : employee?.employee_name
  const empNationality = ar ? employee?.nationality_ar || employee?.nationality : employee?.nationality
  const empPosition = ar ? employee?.position_ar || employee?.position : employee?.position
  const empContract = ar ? employee?.contract_ar || employee?.contract : employee?.contract

  return (
    <article className="zrv-hr-tv-print__sheet" lang={ar ? 'ar' : 'en'} dir={ar ? 'rtl' : undefined} style={{ fontFamily: 'system-ui, sans-serif', lineHeight: '1.5' }}>
      <header style={{ padding: '20px 0', background: '#FFFFFF' }}>
        <div className="zrv-hr-tv-print__brandrow" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <div className="zrv-hr-tv-print__brand" style={{ display: 'flex', alignItems: 'center' }}>
            <span className="zrv-hr-tv-print__brand-main" style={{ fontWeight: 600, color: '#087A50', fontSize: '1.25rem' }}>{text.brandMain}</span>
            <span className="zrv-hr-tv-print__brand-sub" style={{ fontWeight: 600, color: '#064E35', fontSize: '1.25rem', marginLeft: '12px' }}>DIGITALIZATION</span>
          </div>
          <div className="zrv-hr-tv-print__org" style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            {PEOPLE_ICON}
            <span style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span className="zrv-hr-tv-print__org-main" style={{ fontWeight: 600, color: '#087A50', fontSize: '1rem' }}>{text.orgMain}</span>
              <span className="zrv-hr-tv-print__org-sub" style={{ fontWeight: 500, color: '#064E35', fontSize: '0.875rem' }}>EMPLOYEE SERVICES</span>
            </span>
          </div>
        </div>
        <div className="zrv-hr-tv-print__titleblock" style={{ marginBottom: '24px' }}>
          <div className="zrv-hr-tv-print__title" style={{ textAlign: 'center', marginBottom: '12px' }}>
            <h1 className="zrv-hr-tv-print__title-h1" style={{ fontWeight: 700, color: '#087A50', fontSize: '2rem', letterSpacing: '-0.02em', margin: '0' }}>{text.title}</h1>
            <p className="zrv-hr-tv-print__subtitle" style={{ fontWeight: 500, color: '#064E35', fontSize: '0.875rem', margin: '0' }}>{text.subtitle}</p>
          </div>
          {ILLUSTRATION}
        </div>
        <div className="zrv-hr-tv-print__meta" aria-label={text.status} style={{ marginBottom: '20px', display: 'flex', gap: '16px', alignItems: 'center' }}>
          <MetaItem iconNode={CAL_ICON} label={text.letterDate} value={dateText(f.curDate, ar)} ltr={!ar} style={{ fontSize: '0.8125rem' }} />
          <MetaItem iconNode={CAL_ICON} label={text.hijriDate} value={hijri} ltr style={{ fontSize: '0.8125rem' }} />
          <MetaItem iconNode={DOC_ICON} label={text.refNo} value={record?.refNo} ltr style={{ fontSize: '0.8125rem' }} />
          <MetaItem iconNode={GRID_ICON} label={text.division} value={f.division} ltr style={{ fontSize: '0.8125rem' }} />
          <MetaItem iconNode={STATUS_ICON} label={text.status} value={record ? text.saved : text.notSaved} style={{ fontSize: '0.8125rem' }} />
        </div>
      </header>

      <section className="zrv-hr-tv-print__recipient" aria-label={text.to} style={{ marginBottom: '20px' }}>
        <span className="zrv-hr-tv-print__recipient-banner" style={{ marginRight: '8px' }}>{USER_ICON}</span>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <small className="zrv-hr-tv-print__recipient-small" style={{ fontSize: '0.75rem', color: '#064E35' }}>{text.to}</small>
          <p dir={ar ? 'rtl' : undefined} style={{ fontSize: '0.875rem', color: '#202B26', margin: '0' }}>
            {ar ? v(countryAr || countryLine) : v(countryLine)}
          </p>
        </div>
      </section>

      <section style={{ marginBottom: '24px' }}>
        <SectionHead>{text.applicant}</SectionHead>
        <dl className="zrv-hr-tv-print__rows" style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '16px 24px', margin: '0' }}>
          <Row label={text.name} value={v(empName)} />
          <Row label={text.nationality} value={v(empNationality)} />
          <Row label={text.passport} value={v(employee?.passport_no)} ltr />
          <Row label={text.nationalId} value={v(employee?.national_id)} ltr />
          <Row label={text.position} value={v(empPosition)} />
          <Row label={text.contract} value={v(empContract)} />
        </dl>
      </section>

      <section style={{ marginBottom: '24px' }}>
        <SectionHead>{text.employment}</SectionHead>
        <dl className="zrv-hr-tv-print__rows" style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '16px 24px', margin: '0' }}>
          {DATE_FIELDS.map((item) => (
            <Row
              key={item.key}
              label={text[DATE_LABEL[item.key]]}
              value={dateText(f.dates[item.key], ar)}
              ltr={!ar}
            />
          ))}
        </dl>
      </section>

      <section style={{ marginBottom: '24px' }}>
        <SectionHead>{text.travel}</SectionHead>
        <div className="zrv-hr-tv-print__travel" style={{ display: 'flex', alignItems: 'center', gap: '12px', margin: '8px 0' }}>
          <span className="zrv-hr-tv-print__route-flag" style={{ fontSize: '0.75rem', color: '#064E35' }}>
            <small>{text.from}</small>
            <b style={{ color: '#202B26', fontWeight: 400 }}>{v(ar ? fromAr || f.tourismFrom : f.tourismFrom)}</b>
          </span>
          <span className="zrv-hr-tv-print__route-line" aria-hidden="true" style={{ width: '24px', height: '24px', display: 'inline-block' }}>
            {ROUTE_PLANE_ICON}
          </span>
          <span className="zrv-hr-tv-print__route-flag" style={{ fontSize: '0.75rem', color: '#064E35' }}>
            <small>{text.toCountry}</small>
            <b style={{ color: '#202B26', fontWeight: 400 }}>{v(ar ? toAr || f.tourismTo : f.tourismTo)}</b>
          </span>
        </div>
      </section>

      <section className="zrv-hr-tv-print__salary" aria-label={text.salary} style={{ marginBottom: '24px', borderTop: '1px solid #CDEBDD', borderBottom: '1px solid #CDEBDD', padding: '12px 0' }}>
        <span className="zrv-hr-tv-print__salary-tag" style={{ display: 'flex', alignItems: 'center', color: '#087A50', fontSize: '0.875rem', fontWeight: 500, marginBottom: '8px' }}>
          {COINS_ICON}
          <span>{text.salary}</span>
        </span>
        <span className="zrv-hr-tv-print__salary-body" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#202B26', fontSize: '0.875rem' }}>
          <b style={{ color: '#087A50', fontWeight: 600 }}>
            {text.totalSalary} : {v(salaryAmount)}
          </b>
          {salaryWords ? <span style={{ color: '#064E35', fontSize: '0.75rem' }}>({salaryWords})</span> : null}
        </span>
      </section>

      <section style={{ marginBottom: '24px' }}>
        <SectionHead>{text.closingTitle}</SectionHead>
        <div className="zrv-hr-tv-print__closing" style={{ lineHeight: '1.6', color: '#202B26' }}>
          <p style={{ margin: '0 0 12px', fontSize: '0.875rem' }}>{text.closing}</p>
          <p className="zrv-hr-tv-print__approver" style={{ fontSize: '0.875rem', color: '#064E35', margin: '0' }}>
            <b style={{ color: '#087A50' }}>{v(approverLine)}</b>
          </p>
        </div>
      </section>

      <footer className="zrv-hr-tv-print__footer" style={{ padding: '20px 0', borderTop: '2px solid #087A50', marginTop: '24px' }}>
        {FOOTER_WAVE}
        <div className="zrv-hr-tv-print__footer-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#202B26', fontSize: '0.875rem' }}>
          <span>ZAMIL DIGITALIZATION / HUMAN RESOURCES</span>
          <span style={{ color: '#087A50' }}>Page 01 / 01</span>
        </div>
      </footer>
    </article>
  )
}

/**
 * Props mirror the on-screen preview: form (the letter fields), record
 * (the saved letter or null), employee, approver ({ position }) and
 * language ('en' | 'ar' | 'bi').
 */
export default function TouristVisaPrintSheet({
  form,
  record = null,
  employee,
  approver,
  language = 'en',
}) {
  const shared = { form, record, employee, approver }
  return (
    <div className="zrv-hr-tv-print" style={{ background: '#FFFFFF', minHeight: '1123px' }}>
      {language !== 'ar' && <Sheet {...shared} text={TEXT.en} ar={false} />}
      {language !== 'en' && <Sheet {...shared} text={TEXT.ar} ar />}
    </div>
  )
}