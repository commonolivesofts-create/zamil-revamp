// Business Visa Request print sheet — approved Emerald Green Edition design.
// Print-only document rendered through a portal only while printing, so
// the application screen (form, preview aside, language switch and
// navigation) is never the print target. Every value comes from the same
// props the on-screen preview receives (form, record, divisionName,
// nationality, attachments, files, language) and reads exactly as the
// preview reads them: visitor/passport, company line, trip line with
// `via <route>` and `Visa sent to <city>`, expenses as `Travel: ... ·
// Hotel: ...`, attachment names and the requested-by line. Missing
// values stay an honest placeholder; nothing is invented.

import { enDate } from '@/features/hr/recruitment/shared/hrFormat.js'

const EMERALD = '#28634F'
const GREEN = '#3D8B6D'
const SAGE = '#A8BFB2'
const MINT = '#E7F1EB'

const v = (value) => {
  const text = String(value ?? '').trim()
  return text || '—'
}
const dateText = (value) => (value ? enDate(value) : '—')
const line = (...parts) => parts.filter(Boolean).join(' · ') || '—'
const namesOf = (value) =>
  (Array.isArray(value) ? value : [])
    .map((item) => (typeof item === 'string' ? item : item?.fileName))
    .filter(Boolean)

const TEXT = Object.freeze({
  en: Object.freeze({
    brandMain: 'ZAMIL PLASTIC',
    brandSub: 'DIGITALIZATION',
    orgMain: 'HUMAN RESOURCES',
    orgSub: 'EMPLOYEE SERVICES',
    title: 'Business Visa Request',
    subtitle: 'Business visit visa request for a visitor',
    refNo: 'Ref. No.',
    statusLabel: 'Document Status',
    draft: 'Draft',
    notSaved: 'Not saved yet',
    status: 'Status',
    visitor: 'Visitor',
    nationality: 'Nationality',
    profession: 'Profession',
    passport: 'Passport No.',
    expiry: 'Passport Expiry',
    arrival: 'Arrival',
    visa: 'Visa',
    company: 'Company',
    address: 'Address',
    tel: 'Tel',
    fax: 'Fax',
    trip: 'Trip',
    comingFrom: 'Coming From',
    route: 'Travelling Route',
    purpose: 'Purpose of Visit',
    expenses: 'Expenses',
    documents: 'Documents',
    requestedBy: 'Requested By',
    date: 'Date',
    travel: 'Travel',
    hotel: 'Hotel',
    noDocuments: 'No documents attached yet.',
    embassyNotSet: 'Saudi embassy not set',
    visaSentTo: (city) => `Visa sent to ${city}`,
    via: (route) => `via ${route}`,
    single: 'Single',
    multiple: 'Multiple for 1 year',
    companyPaid: 'Company',
    personal: 'Personal',
    others: 'Others',
    page: 'Form',
  }),
  ar: Object.freeze({
    brandMain: 'زامل للبلاستيك',
    brandSub: 'DIGITALIZATION',
    orgMain: 'الموارد البشرية',
    orgSub: 'خدمات الموظفين',
    title: 'طلب تأشيرة زيارة عمل',
    subtitle: 'طلب تأشيرة زيارة عمل لزائر',
    refNo: 'رقم المرجع',
    statusLabel: 'حالة المستند',
    draft: 'مسودة',
    notSaved: 'لم يُحفظ بعد',
    status: 'الحالة',
    visitor: 'الزائر',
    nationality: 'الجنسية',
    profession: 'المهنة',
    passport: 'رقم الجواز',
    expiry: 'انتهاء الجواز',
    arrival: 'تاريخ الوصول',
    visa: 'التأشيرة',
    company: 'الشركة',
    address: 'العنوان',
    tel: 'الهاتف',
    fax: 'الفاكس',
    trip: 'الرحلة',
    comingFrom: 'قادم من',
    route: 'مسار السفر',
    purpose: 'الغرض من الزيارة',
    expenses: 'المصاريف',
    documents: 'المستندات',
    requestedBy: 'مقدم الطلب',
    date: 'التاريخ',
    travel: 'السفر',
    hotel: 'الفندق',
    noDocuments: 'لا توجد مستندات مرفقة بعد.',
    embassyNotSet: 'لم تُحدَّد السفارة',
    visaSentTo: (city) => `تُرسل التأشيرة إلى ${city}`,
    via: (route) => `عبر ${route}`,
    single: 'زيارة واحدة',
    multiple: 'متعددة لمدة سنة',
    companyPaid: 'الشركة',
    personal: 'شخصي',
    others: 'أخرى',
    page: 'النموذج',
  }),
})

const EXPENSES = [
  ['Company', 'companyPaid'],
  ['Personal', 'personal'],
  ['Other', 'others'],
]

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
  'zrv-hr-bv-print__org-icon',
  <g stroke={EMERALD} strokeWidth="1.8">
    <circle cx="9" cy="8" r="3.2" />
    <path d="M3.5 20c1-3.6 3-5.2 5.5-5.2s4.5 1.6 5.5 5.2M16 5.5a3.2 3.2 0 0 1 0 5.8M17.5 14.9c1.7.7 2.7 2.3 3.2 5.1" />
  </g>,
)
const USER_ICON = icon(
  'zrv-hr-bv-print__head-icon',
  <g stroke="#FFFFFF" strokeWidth="1.8">
    <circle cx="12" cy="8" r="3.6" />
    <path d="M4.5 20c1.2-3.8 4-5.4 7.5-5.4s6.3 1.6 7.5 5.4" />
  </g>,
)
const BUILDING_ICON = icon(
  'zrv-hr-bv-print__head-icon',
  <g stroke="#FFFFFF" strokeWidth="1.8">
    <path d="M4 21V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v16M14 9h5a1 1 0 0 1 1 1v11M3 21h18M7.5 8h3M7.5 12h3M7.5 16h3" />
  </g>,
)
const PLANE_ICON = icon(
  'zrv-hr-bv-print__head-icon',
  <g stroke="#FFFFFF" strokeWidth="1.8">
    <path d="M21 3L10.5 13.5M21 3l-6.5 18-3.8-7.2L3 10z" />
  </g>,
)
const WALLET_ICON = icon(
  'zrv-hr-bv-print__head-icon',
  <g stroke="#FFFFFF" strokeWidth="1.8">
    <rect x="3" y="6" width="18" height="13" rx="2.5" />
    <path d="M3 10h18M16.5 14.5h.01" />
  </g>,
)
const DOC_ICON = icon(
  'zrv-hr-bv-print__head-icon',
  <g stroke="#FFFFFF" strokeWidth="1.8">
    <path d="M6 3h8l4 4v14H6z" />
    <path d="M14 3v4h4M9 12h6M9 16h6" />
  </g>,
)
const META_DOC_ICON = icon(
  'zrv-hr-bv-print__meta-icon',
  <g stroke={EMERALD} strokeWidth="1.8">
    <path d="M6 3h8l4 4v14H6z" />
    <path d="M14 3v4h4M9 12h6M9 16h6" />
  </g>,
)
const CAL_ICON = icon(
  'zrv-hr-bv-print__meta-icon',
  <g stroke={EMERALD} strokeWidth="1.8">
    <rect x="3.5" y="5" width="17" height="16" rx="2.5" />
    <path d="M3.5 10h17M8 2.8V7M16 2.8V7" />
  </g>,
)
const STATUS_ICON = icon(
  'zrv-hr-bv-print__meta-icon',
  <g stroke={EMERALD} strokeWidth="1.8">
    <circle cx="12" cy="12" r="8.5" />
    <path d="M8.5 12.5l2.5 2.5 4.5-5" />
  </g>,
)

// Compact passport/visa illustration over light-green flowing curves
// (local SVG only — modelled on the approved reference's visa artwork).
const ILLUSTRATION = (
  <svg viewBox="0 0 440 150" className="zrv-hr-bv-print__illustration" aria-hidden="true">
    <path d="M6 34C140 8 300 6 434 30" fill="none" stroke={SAGE} strokeWidth="2" strokeDasharray="1 6" strokeLinecap="round" />
    <path d="M4 116C130 140 300 138 436 108" fill="none" stroke={EMERALD} strokeWidth="1.8" opacity="0.5" />
    <path d="M20 132C150 150 310 146 428 122" fill="none" stroke={SAGE} strokeWidth="1.6" />
    <g fill={MINT} stroke={SAGE} strokeWidth="1.2">
      <rect x="18" y="76" width="20" height="42" rx="2" />
      <rect x="44" y="62" width="22" height="56" rx="2" />
      <rect x="386" y="70" width="20" height="48" rx="2" />
      <rect x="412" y="84" width="18" height="34" rx="2" />
    </g>
    <g transform="translate(70 16) rotate(-8)">
      <path d="M6 22C38 8 74 2 104 6c-22 12-48 22-78 24-8 1-16-1-20-8z" fill={EMERALD} />
      <path d="M34 28l-14 16h12l10-13z" fill={GREEN} />
      <path d="M52 12l10-10 3 12z" fill={GREEN} />
      <circle cx="78" cy="10" r="3" fill="#FFFFFF" />
      <circle cx="90" cy="9" r="3" fill="#FFFFFF" />
    </g>
    <g>
      <rect x="168" y="34" width="104" height="94" rx="9" fill="#154B3B" />
      <rect x="168" y="34" width="14" height="94" rx="7" fill={EMERALD} />
      <circle cx="220" cy="66" r="15" fill="none" stroke={MINT} strokeWidth="2" />
      <path d="M205 66h30M220 51c5 5 5 25 0 30M220 51c-5 5-5 25 0 30" fill="none" stroke={MINT} strokeWidth="1.6" />
      <text x="220" y="102" textAnchor="middle" fontSize="11" fontWeight="700" letterSpacing="2" fill="#FFFFFF">VISA</text>
      <path d="M198 112h44" stroke={SAGE} strokeWidth="2" strokeLinecap="round" />
    </g>
    <g>
      <rect x="248" y="52" width="96" height="76" rx="8" fill="#FFFFFF" stroke={EMERALD} strokeWidth="2.4" />
      <text x="296" y="76" textAnchor="middle" fontSize="13" fontWeight="800" letterSpacing="3" fill={EMERALD}>ENTRY</text>
      <path d="M262 88h68M262 99h52" stroke={SAGE} strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="330" cy="122" r="10" fill={EMERALD} />
      <path d="M325.5 122l3.2 3.2 6-6.5" fill="none" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </g>
    <circle cx="150" cy="58" r="2.4" fill={EMERALD} />
    <circle cx="368" cy="42" r="2.2" fill={SAGE} />
  </svg>
)

const FOOTER_WAVE = (
  <svg viewBox="0 0 600 44" preserveAspectRatio="none" className="zrv-hr-bv-print__footer-wave" aria-hidden="true">
    <path d="M0 26C120 6 260 40 400 20S560 8 600 16v28H0z" fill={EMERALD} opacity="0.45" />
    <path d="M0 34C140 16 300 44 440 26S580 16 600 22v22H0z" fill={EMERALD} opacity="0.9" />
    <path d="M0 26C120 6 260 40 400 20S560 8 600 16" fill="none" stroke={SAGE} strokeWidth="1.6" />
    <path d="M0 12C160 0 320 20 600 4" fill="none" stroke={MINT} strokeWidth="1.4" />
  </svg>
)

const MetaItem = ({ iconNode, label, value, ltr }) => (
  <span className="zrv-hr-bv-print__meta-item">
    {iconNode}
    <span>
      <small>{label}</small>
      <b dir={ltr ? 'ltr' : undefined}>{value || '—'}</b>
    </span>
  </span>
)

const Row = ({ label, value, ltr }) => (
  <div className="zrv-hr-bv-print__row">
    <dt>{label}</dt>
    <dd dir={ltr ? 'ltr' : undefined}>{value || '—'}</dd>
  </div>
)

const SectionHead = ({ iconNode, children }) => (
  <header className="zrv-hr-bv-print__section-head">
    {iconNode}
    <h2>{children}</h2>
  </header>
)

function Sheet({ form: f, record, divisionName, nationality, attachments, text, ar }) {
  const paidBy = (prefix) =>
    EXPENSES.filter(([suffix]) => f[`${prefix}${suffix}`])
      .map(([, key]) => text[key])
      .join(', ') || '—'
  const visa = [f.visaSingle && text.single, f.visaMultiple && text.multiple]
    .filter(Boolean)
    .join(' · ')
  const otherDetails = f.travelOther || f.hotelOther ? f.otherDetails.trim() : ''
  const embassy = f.saudiEmbassy.trim()
  const status = record ? (record.status === 'DRAFT' ? text.draft : record.status) : text.notSaved
  const attachmentNames = namesOf(attachments)

  return (
    <article className="zrv-hr-bv-print__sheet" lang={ar ? 'ar' : 'en'} dir={ar ? 'rtl' : undefined}>
      <header>
        <div className="zrv-hr-bv-print__brandrow">
          <div className="zrv-hr-bv-print__brand">
            <span className="zrv-hr-bv-print__brand-main">{text.brandMain}</span>
            <span className="zrv-hr-bv-print__brand-sub">{text.brandSub}</span>
          </div>
          <div className="zrv-hr-bv-print__org">
            {PEOPLE_ICON}
            <span>
              <span className="zrv-hr-bv-print__org-main">{text.orgMain}</span>
              <span className="zrv-hr-bv-print__org-sub">{text.orgSub}</span>
            </span>
          </div>
        </div>
        <div className="zrv-hr-bv-print__titleblock">
          <div className="zrv-hr-bv-print__title">
            <h1>{text.title}</h1>
            <p className="zrv-hr-bv-print__subtitle">{text.subtitle}</p>
          </div>
          {ILLUSTRATION}
        </div>
        <div className="zrv-hr-bv-print__meta" aria-label={text.statusLabel}>
          <MetaItem iconNode={META_DOC_ICON} label={text.refNo} value={record?.requestNo} ltr />
          <MetaItem iconNode={CAL_ICON} label={text.date} value={dateText(f.requestDate)} ltr />
          <MetaItem iconNode={STATUS_ICON} label={text.statusLabel} value={record ? status : text.notSaved} />
        </div>
      </header>

      <section aria-label={text.visitor}>
        <SectionHead iconNode={USER_ICON}>{text.visitor}</SectionHead>
        <dl className="zrv-hr-bv-print__rows">
          <Row label={text.visitor} value={v(f.visitorName)} />
          <Row label={text.nationality} value={v(nationality)} />
          <Row label={text.profession} value={v(f.profession)} />
          <Row label={text.passport} value={v(f.passportNo)} ltr />
          <Row label={text.expiry} value={dateText(f.expiryDate)} ltr />
          <Row label={text.arrival} value={dateText(f.arrivalDate)} ltr />
          <Row label={text.visa} value={visa || '—'} />
        </dl>
      </section>

      <section aria-label={text.company}>
        <SectionHead iconNode={BUILDING_ICON}>{text.company}</SectionHead>
        <p className="zrv-hr-bv-print__note">{v(f.companyName)}</p>
        <dl className="zrv-hr-bv-print__company">
          <Row label={text.address} value={v(f.address)} />
          <Row label={text.tel} value={f.tel ? `Tel ${f.tel}` : '—'} ltr />
          <Row label={text.fax} value={f.fax ? `Fax ${f.fax}` : '—'} ltr />
        </dl>
      </section>

      <section aria-label={text.trip}>
        <SectionHead iconNode={PLANE_ICON}>{text.trip}</SectionHead>
        <dl className="zrv-hr-bv-print__rows">
          <Row
            label={text.comingFrom}
            value={line(
              f.comingFrom.trim(),
              f.travelRoute.trim() && text.via(f.travelRoute.trim()),
              f.visitPurpose.trim(),
            )}
          />
          <Row label={text.route} value={v(f.travelRoute)} />
          <Row label={text.purpose} value={v(f.visitPurpose)} />
          <Row label={text.visa} value={embassy ? text.visaSentTo(embassy) : text.embassyNotSet} />
        </dl>
      </section>

      <section aria-label={text.expenses}>
        <SectionHead iconNode={WALLET_ICON}>{text.expenses}</SectionHead>
        <dl className="zrv-hr-bv-print__rows">
          <Row label={text.travel} value={paidBy('travel')} />
          <Row label={text.hotel} value={paidBy('hotel')} />
          {otherDetails && <Row label={text.expenses} value={otherDetails} />}
        </dl>
      </section>

      <section aria-label={text.documents}>
        <SectionHead iconNode={DOC_ICON}>{text.documents}</SectionHead>
        {attachmentNames.length > 0 ? (
          <ul className="zrv-hr-bv-print__files">
            {attachmentNames.map((name, index) => (
              <li key={`${name}-${index}`}>{name}</li>
            ))}
          </ul>
        ) : (
          <p className="zrv-hr-bv-print__note">{text.noDocuments}</p>
        )}
      </section>

      <section aria-label={text.requestedBy}>
        <SectionHead iconNode={USER_ICON}>{text.requestedBy}</SectionHead>
        <p className="zrv-hr-bv-print__note">
          {line(record?.requestedBy, divisionName, f.dept.trim(), f.requestDate && dateText(f.requestDate))}
        </p>
      </section>

      <footer className="zrv-hr-bv-print__footer">
        {FOOTER_WAVE}
        <div className="zrv-hr-bv-print__footer-row">
          <span>{text.brandMain} / HUMAN RESOURCES</span>
          <span>{text.status}: {status} · {text.page} 01 / 01</span>
        </div>
      </footer>
    </article>
  )
}

/**
 * Props mirror the on-screen preview: form (the request fields), record
 * (the saved request or null), divisionName, nationality (label),
 * attachments (names or file items), files and language ('en' | 'ar' | 'bi').
 */
export default function BusinessVisaRequestPrintSheet({
  form,
  record = null,
  divisionName,
  nationality,
  attachments = [],
  files,
  language = 'bi',
}) {
  const resolvedAttachments =
    attachments && attachments.length ? attachments : Array.isArray(files) ? files : []
  const shared = { form, record, divisionName, nationality, attachments: resolvedAttachments }
  return (
    <div className="zrv-hr-bv-print">
      {language !== 'ar' && <Sheet {...shared} text={TEXT.en} ar={false} />}
      {language !== 'en' && <Sheet {...shared} text={TEXT.ar} ar />}
    </div>
  )
}
