// Warning Letter print sheet — approved design with refinements.
// Print-only document rendered through a portal only while printing, so
// the application screen (form, preview aside, language switch and
// navigation) is never the print target. Every value comes from the same
// props the on-screen preview receives (form, record, employee,
// warningNo, language) and reads exactly as the preview reads them: the
// official policy statement (English and Arabic) verbatim, the ticked
// reasons with their Arabic labels, the action/others texts, the chosen
// letters with their comments, and the signature/acknowledgement labels.
// The approval label keeps the application's own "Approved By (Admin
// Manager)", and missing values stay an honest placeholder. Nothing is
// invented: no signature, acknowledgement or approved status is shown
// unless the saved record itself carries it.

import { enDate, arDate } from '@/features/hr/recruitment/shared/hrFormat.js'
import { REASONS } from './warningLetterService.js'

const EMERALD = '#28634F'
const GREEN = '#3D8B6D'
const SAGE = '#A8BFB2'
const MINT = '#E7F1EB'
const RED = '#C0392B'
const GOLD = '#C9A227'

// The official warning statement, verbatim from the on-screen preview.
const POLICY_EN =
  'Due to not following company rules and regulations, this warning letter is issued as per the policy for the reason(s) ticked below:'
const POLICY_AR =
  'نظراً لعدم الالتزام بقوانين وأنظمة الشركة، تم إصدار هذا الإنذار حسب السياسة للأسباب الموضحة أدناه:'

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
    title: 'Warning Letter',
    titleAr: 'إنذار خطي',
    subtitle: 'Official warning for policy non-compliance',
    refNo: 'Ref. No.',
    date: 'Date',
    warningNo: 'Warning No.',
    status: 'Status',
    notSaved: 'Not saved yet',
    employeeInfo: 'Employee Information',
    name: 'Name',
    employeeNo: 'Employee No.',
    position: 'Position',
    division: 'Division',
    reasons: 'Reasons',
    noReason: 'No reason ticked yet.',
    action: 'Action',
    others: 'Others',
    letters: 'Letters',
    noLetter: 'No letter selected.',
    notedBy: 'Noted By',
    preparedBy: 'Prepared By',
    approvedBy: 'Approved By (Admin Manager)',
    acknowledgement: 'Acknowledgement',
    receivedOn: 'Received On',
    signature: 'Signature',
  }),
  ar: Object.freeze({
    brandMain: 'زامل للبلاستيك',
    brandSub: 'DIGITALIZATION',
    orgMain: 'الموارد البشرية',
    orgSub: 'خدمات الموظفين',
    title: 'إنذار خطي',
    titleAr: 'Warning Letter',
    subtitle: 'تحذير رسمي لعدم الالتزام بالسياسات',
    refNo: 'رقم المرجع',
    date: 'التاريخ',
    warningNo: 'رقم الإنذار',
    status: 'الحالة',
    notSaved: 'لم يُحفظ بعد',
    employeeInfo: 'بيانات الموظف',
    name: 'الاسم',
    employeeNo: 'رقم الموظف',
    position: 'المنصب',
    division: 'القسم',
    reasons: 'الأسباب',
    noReason: 'لم يتم اختيار سبب بعد.',
    action: 'الإجراء',
    others: 'أخرى',
    letters: 'الخطابات',
    noLetter: 'لم يتم اختيار خطاب.',
    notedBy: 'ملاحظة',
    preparedBy: 'إعداد',
    approvedBy: 'اعتماد',
    acknowledgement: 'لتوقيع بالاستلام',
    receivedOn: 'تاريخ الاستلام',
    signature: 'التوقيع',
  }),
})

const SIGN_AR = Object.freeze({
  notedBy: 'ملاحظة',
  preparedBy: 'إعداد',
  approvedBy: 'اعتماد',
  acknowledgement: 'لتوقيع بالاستلام',
  name: 'الاسم',
  receivedOn: 'تاريخ الاستلام',
  signature: 'التوقيع',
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
  'zrv-hr-wl-print__org-icon',
  <g stroke={EMERALD} strokeWidth="1.8">
    <circle cx="9" cy="8" r="3.2" />
    <path d="M3.5 20c1-3.6 3-5.2 5.5-5.2s4.5 1.6 5.5 5.2M16 5.5a3.2 3.2 0 0 1 0 5.8M17.5 14.9c1.7.7 2.7 2.3 3.2 5.1" />
  </g>,
)
const DOC_ICON = icon(
  'zrv-hr-wl-print__meta-icon',
  <g stroke={EMERALD} strokeWidth="1.8">
    <path d="M6 3h8l4 4v14H6z" />
    <path d="M14 3v4h4M9 12h6M9 16h6" />
  </g>,
)
const CAL_ICON = icon(
  'zrv-hr-wl-print__meta-icon',
  <g stroke={EMERALD} strokeWidth="1.8">
    <rect x="3.5" y="5" width="17" height="16" rx="2.5" />
    <path d="M3.5 10h17M8 2.8V7M16 2.8V7" />
  </g>,
)
const TRIANGLE_ICON = icon(
  'zrv-hr-wl-print__meta-icon',
  <g stroke={EMERALD} strokeWidth="1.8">
    <path d="M12 4L21 20H3z" />
    <path d="M12 10v4.5M12 17.2v.3" />
  </g>,
)
const ALERT_ICON = icon(
  'zrv-hr-wl-print__notice-icon',
  <g stroke={RED} strokeWidth="1.9">
    <circle cx="12" cy="12" r="8.6" />
    <path d="M12 7.5V13M12 16v.3" />
  </g>,
)
const signIcon = (path) =>
  icon(
    'zrv-hr-wl-print__sign-icon',
    <g stroke={EMERALD} strokeWidth="1.7">
      {path}
    </g>,
  )
const PENCIL_ICON = signIcon(<path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19zM14.5 6.5l3 3" />)
const CHECK_ICON = signIcon(
  <>,
    <circle cx="12" cy="12" r="8.6" />
    <path d="M8.3 12.4l2.6 2.6 4.8-5.2" />
  </>,
)
const BOOKMARK_ICON = signIcon(<path d="M6 3.5h12V21l-6-4.2L6 21z" />)
const FILE_ICON = signIcon(
  <>,
    <path d="M6 3h8l4 4v14H6z" />
    <path d="M14 3v4h4M9 12h6M9 16h6" />
  </>,
)
const SIGN_USER_ICON = signIcon(
  <>,
    <circle cx="12" cy="8" r="3.6" />
    <path d="M4.5 20c1.2-3.8 4-5.4 7.5-5.4s6.3 1.6 7.5 5.4" />
  </>,
)
const SIGNATURE_ICON = signIcon(<path d="M3 18c4-8 6-12 8-12 3 0 1 6-2 8 3 1 7-2 9-2M3 21h18" />)

// Compact warning illustration: the Zamil building, trees, and a slanted
// document carrying the red warning mark with a pen (local SVG only —
// modelled on the approved reference's artwork).
const ILLUSTRATION = (
  <svg viewBox="0 0 440 152" className="zrv-hr-wl-print__illustration" aria-hidden="true">
    <path d="M6 128C140 144 300 142 434 116" fill="none" stroke={EMERALD} strokeWidth="1.8" opacity="0.5" />
    <path d="M20 140C150 152 310 148 428 128" fill="none" stroke={SAGE} strokeWidth="1.6" />
    {/* trees */}
    <g fill="none" stroke={GREEN} strokeWidth="2" strokeLinecap="round">
      <path d="M52 128c-1-12 1-22 6-29" />
      <path d="M58 99c-5-5-11-7-17-6M58 99c-2-7-6-11-12-13M58 99c0-6 3-12 8-15M58 99c6-4 12-5 18-3" />
      <path d="M386 124c1-11-1-20-5-26" />
      <path d="M381 98c4-5 10-6 15-5M381 98c1-6 5-10 10-12M381 98c0-5-3-10-7-13" />
    </g>
    {/* building */}
    <g>
      <rect x="128" y="34" width="118" height="96" rx="6" fill={MINT} stroke={SAGE} strokeWidth="1.6" />
      <rect x="128" y="34" width="118" height="24" rx="6" fill={EMERALD} />
      <text x="187" y="51" textAnchor="middle" fontSize="11" fontWeight="800" letterSpacing="1.5" fill="#FFFFFF">
        ZAMIL PLASTIC
      </text>
      <g fill="#FFFFFF" stroke={SAGE} strokeWidth="1.1">
        <rect x="142" y="68" width="16" height="13" rx="1.5" />
        <rect x="168" y="68" width="16" height="13" rx="1.5" />
        <rect x="194" y="68" width="16" height="13" rx="1.5" />
        <rect x="220" y="68" width="16" height="13" rx="1.5" />
        <rect x="142" y="90" width="16" height="13" rx="1.5" />
        <rect x="168" y="90" width="16" height="13" rx="1.5" />
        <rect x="194" y="90" width="16" height="13" rx="1.5" />
        <rect x="220" y="90" width="16" height="13" rx="1.5" />
      </g>
      <rect x="178" y="108" width="18" height="22" rx="2" fill={EMERALD} />
    </g>
    {/* warning document with pen */}
    <g transform="rotate(7 318 86)">
      <rect x="268" y="34" width="100" height="104" rx="8" fill="#FFFFFF" stroke={EMERALD} strokeWidth="2.4" />
      <path d="M284 62h68M284 76h68M284 90h48" stroke={SAGE} strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="346" cy="120" r="14" fill={RED} />
      <path d="M346 111v9M346 126v.6" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" />
    </g>
    <g transform="rotate(38 372 118)">
      <rect x="366" y="84" width="11" height="58" rx="5" fill="#154B3B" />
      <path d="M366 89h11" stroke={GOLD} strokeWidth="3" />
    </g>
    <circle cx="96" cy="52" r="2.4" fill={SAGE} />
    <circle cx="330" cy="26" r="2.2" fill={GOLD} />
  </svg>
)

const FOOTER_WAVE = (
  <svg viewBox="0 0 600 44" preserveAspectRatio="none" className="zrv-hr-wl-print__footer-wave" aria-hidden="true">
    <path d="M0 26C120 6 260 40 400 20S560 8 600 16v28H0z" fill={EMERALD} opacity="0.45" />
    <path d="M0 34C140 16 300 44 440 26S580 16 600 22v22H0z" fill="#154B3B" opacity="0.95" />
    <path d="M0 26C120 6 260 40 400 20S560 8 600 16" fill="none" stroke={GOLD} strokeWidth="1.8" />
    <path d="M0 12C160 0 320 20 600 4" fill="none" stroke={MINT} strokeWidth="1.4" />
  </svg>
)

const MetaItem = ({ iconNode, label, value, ltr, badge }) => (
  <span className="zrv-hr-wl-print__meta-item">
    {iconNode}
    <span>
      <small>{label}</small>
      {badge ? (
        <b className="zrv-hr-wl-print__status-badge" dir={ltr ? 'ltr' : undefined}>
          {value || '—'}
        </b>
      ) : (
        <b dir={ltr ? 'ltr' : undefined}>{value || '—'}</b>
      )}
    </span>
  </span>
)

// Section head with improved typography and decorative divider.
const SectionHead = ({ children }) => (
  <header className="zrv-hr-wl-print__section-head" style={{ margin: '16px 0 12px', paddingBottom: '6px', borderBottom: '1px solid #CDEBDD', color: '#087A50' }}>
    <h2 className="zrv-hr-wl-print__section-title" style={{ fontWeight: 600, fontSize: '1rem', letterSpacing: '-0.01em', color: '#087A50', margin: '0', display: 'flex', alignItems: 'center' }}>
      {children}
    </h2>
  </header>
)

// Label/value row: improved spacing, consistent font weights, better alignment.
const Row = ({ label, value }) => (
  <div className="zrv-hr-wl-print__row" style={{ marginBottom: '6px' }}>
    <dt
      style={{ fontWeight: 500, color: '#064E35', fontSize: '0.875rem', marginRight: '8px' }}
    >
      {label} <span style={{ color: '#064E35' }}>:</span>
    </dt>
    <dd style={{ fontWeight: 400, color: '#202B26', fontSize: '0.875rem' }}>{value || '—'}</dd>
  </div>
)

// One signature row: icon, label and the blank line to sign on.
const SignRow = ({ iconNode, label, labelAr, mode }) => (
  <div className="zrv-hr-wl-print__sign-row" style={{ display: 'flex', alignItems: 'center', marginBottom: '8px' }}>
    {iconNode}
    <span className="zrv-hr-wl-print__sign-label" style={{ fontWeight: 500, color: '#087A50', fontSize: '0.875rem' }}>
      {label}
    </span>
    <span className="zrv-hr-wl-print__sign-line" aria-hidden="true" style={{ width: '100%', height: '24px', borderBottom: '1px solid #ccc', margin: '0 8px' }} />
  </div>
)

// Official policy statement banner.
const PolicyBanner = ({ mode }) => (
  <div
    style={{
      margin: '16px 0',
      padding: '12px 16px',
      background: '#FFF8F0',
      borderLeft: '4px solid #C0392B',
      borderRadius: '4px 0 0 4px',
      color: '#202B26',
      fontSize: '0.875rem',
      lineHeight: '1.5',
    }}
  >
    {mode !== 'ar' && <p>{POLICY_EN}</p>}
    {mode !== 'en' && (
      <p lang="ar" dir="rtl" style={{ margin: '0' }}>
        {POLICY_AR}
      </p>
    )}
  </div>
)

// A stored text in the sheet's language mode, as the preview's Line reads
// it; an empty action/others box keeps the reference's honest dash.
const TextBlock = ({ en, ar, mode, empty = '-' }) => {
  const enText = String(en ?? '').trim()
  const arText = String(ar ?? '').trim()
  if (mode === 'ar')
    return (
      <p lang="ar" dir="rtl" style={{ margin: '0' }}>
        {arText || enText || empty}
      </p>
    )
  if (mode === 'en') return <p style={{ margin: '0' }}>{enText || empty}</p>
  if (!enText && !arText) return <p style={{ margin: '0' }}>{empty}</p>
  return (
    <p style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '8px 0' }}>
      {enText || '—'}
      {arText ? (
        <>
          <br />
          <small lang="ar" dir="rtl" style={{ color: '#064E35' }}>
            {arText}
          </small>
        </>
      ) : null}
    </p>
  )
}

function Sheet({ form: f, record, employee, warningNo, text, mode }) {
  const ar = mode === 'ar'
  const reasons = REASONS.filter((item) => f[item.key])
  const hasOthers = Boolean(f.othersText.trim() || f.othersTextAr.trim())
  const letters = [
    [f.warningLetter, 'Warning letter', 'إنذار كتابي', f.warningComment],
    [f.otherLetter, 'Other letter', 'أخرى', f.otherComment],
  ].filter(([on]) => on)
  const statusValue = record?.status || text.notSaved

  return (
    <article
      className="zrv-hr-wl-print__sheet"
      lang={ar ? 'ar' : 'en'}
      dir={ar ? 'rtl' : undefined}
      style={{ fontFamily: 'system-ui, sans-serif', lineHeight: '1.5' }}
    >
      <header style={{ padding: '20px 0', background: '#FFFFFF' }}>
        <div className="zrv-hr-wl-print__brandrow" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <div className="zrv-hr-wl-print__brand" style={{ display: 'flex', alignItems: 'center' }}>
            <span className="zrv-hr-wl-print__brand-main" style={{ fontWeight: 600, color: '#087A50', fontSize: '1.25rem' }}>{text.brandMain}</span>
            <span className="zrv-hr-tv-print__brand-sub" style={{ fontWeight: 600, color: '#064E35', fontSize: '1.25rem', marginLeft: '12px' }}>DIGITALIZATION</span>
          </div>
          <div className="zrv-hr-wl-print__org" style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            {PEOPLE_ICON}
            <span style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span className="zrv-hr-wl-print__org-main" style={{ fontWeight: 600, color: '#087A50', fontSize: '1rem' }}>{text.orgMain}</span>
              <span className="zrv-hr-wl-print__org-sub" style={{ fontWeight: 500, color: '#064E35', fontSize: '0.875rem' }}>EMPLOYEE SERVICES</span>
            </span>
          </div>
        </div>
        <div className="zrv-hr-wl-print__titleblock" style={{ marginBottom: '24px' }}>
          <div className="zrv-hr-wl-print__title" style={{ textAlign: 'center', marginBottom: '12px' }}>
            <h1 className="zrv-hr-wl-print__title-h1" style={{ fontWeight: 700, color: '#087A50', fontSize: '2rem', letterSpacing: '-0.02em', margin: '0' }}>{text.title}</h1>
            <p className="zrv-hr-wl-print__title-ar" lang={ar ? 'en' : 'ar'} dir={ar ? 'ltr' : 'rtl'} style={{ fontWeight: 600, color: '#064E35', fontSize: '1rem', margin: '8px 0' }}>{text.titleAr}</p>
            <p className="zrv-hr-wl-print__subtitle" style={{ fontWeight: 500, color: '#064E35', fontSize: '0.875rem', margin: '0' }}>{text.subtitle}</p>
          </div>
          {ILLUSTRATION}
        </div>
        <div className="zrv-hr-wl-print__meta" aria-label={text.status} style={{ marginBottom: '20px', display: 'flex', gap: '16px', alignItems: 'center' }}>
          <MetaItem iconNode={DOC_ICON} label={text.refNo} value={record?.referenceNo} ltr style={{ fontSize: '0.8125rem' }} />
          <MetaItem iconNode={CAL_ICON} label={text.date} value={dateText(f.warDate, ar)} ltr={!ar} style={{ fontSize: '0.8125rem' }} />
          <MetaItem iconNode={TRIANGLE_ICON} label={text.warningNo} value={warningNo} ltr style={{ fontSize: '0.8125rem' }} />
          <MetaItem iconNode={CHECK_ICON} label={text.status} value={statusValue} ltr badge style={{ fontSize: '0.8125rem' }} />
        </div>
      </header>

      <section style={{ marginBottom: '24px' }}>
        <SectionHead>{text.employeeInfo}</SectionHead>
        <div className="zrv-hr-wl-print__employee" style={{ display: 'flex', alignItems: 'center', marginBottom: '20px' }}>
          <span className="zrv-hr-wl-print__avatar" aria-hidden="true" style={{ width: '40px', height: '40px', flexShrink: 0 }}>
            {signIcon(
              <>,
                <circle cx="12" cy="8" r="3.6" />
                <path d="M4.5 20c1.2-3.8 4-5.4 7.5-5.4s6.3 1.6 7.5 5.4" />
              </>,
            )}
          </span>
          <dl className="zrv-hr-wl-print__rows" style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '16px 24px', margin: '0' }}>
            <Row label={text.name} value={v(employee?.name)} />
            <Row label={text.employeeNo} value={v(employee?.employeeNo)} />
          </dl>
          <dl className="zrv-hr-wl-print__rows zrv-hr-wl-print__rows--end" style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '16px 24px', margin: '0' }}>
            <Row label={text.position} value={v(employee?.position)} />
            <Row label={text.division} value={v(employee?.division)} />
          </dl>
        </div>
      </section>

      <section className="zrv-hr-wl-print__notice" aria-label={text.reasons} style={{ marginBottom: '24px' }}>
        {ALERT_ICON}
        <div style={{ marginTop: '12px' }}>
          {mode !== 'ar' && <p style={{ margin: '0 0 12px' }}>{POLICY_EN}</p>}
          {mode !== 'en' && (
            <p lang="ar" dir="rtl" style={{ margin: '0' }}>
              {POLICY_AR}
            </p>
          )}
        </div>
      </section>

      <section style={{ marginBottom: '24px' }}>
        <SectionHead>{text.reasons}</SectionHead>
        <div className="zrv-hr-wl-print__body" style={{ margin: '0' }}>
          {reasons.length > 0 ? (
            <ul className="zrv-hr-wl-print__reasons" style={{ listStyle: 'none', padding: '0', margin: '0' }}>
              {reasons.map((item) => (
                <li
                  key={item.key}
                  style={{ display: 'flex', alignItems: 'center', margin: '4px 0' }}
                >
                  <span
                    className="zrv-hr-wl-print__check"
                    aria-hidden="true"
                    style={{ marginRight: '8px', color: '#087A50' }}
                  />
                  {mode === 'ar' ? (
                    <span lang="ar" dir="rtl" style={{ fontSize: '0.875rem' }}>
                      {item.ar || item.en}
                    </span>
                  ) : (
                    <span style={{ fontSize: '0.875rem', color: '#202B26' }}>{item.en}</span>
                  )}
                  {mode === 'bi' && (
                    <small
                      className="zrv-hr-wl-print__reason-ar"
                      lang="ar"
                      dir="rtl"
                      style={{ color: '#064E35', fontSize: '0.75rem' }}
                    >
                      {item.ar}
                    </small>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p style={{ color: '#666', fontSize: '0.875rem', margin: '8px 0' }}>{text.noReason}</p>
          )}
          {hasOthers && (
            <div className="zrv-hr-wl-print__other" style={{ marginTop: '12px' }}>
              <TextBlock
                en={f.othersText}
                ar={f.othersTextAr}
                mode={mode}
                empty=""
              />
            </div>
          )}
        </div>
      </section>

      <div className="zrv-hr-wl-print__grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '24px', margin: '24px 0' }}>
        <section>
          <SectionHead>{text.action}</SectionHead>
          <div className="zrv-hr-wl-print__body" style={{ margin: '0' }}>
            <TextBlock en={f.actionText} ar={f.actionTextAr} mode={mode} />
          </div>
        </section>

        <section>
          <SectionHead>{text.others}</SectionHead>
          <div className="zrv-hr-wl-print__body" style={{ margin: '0' }}>
            <TextBlock en={f.othersText} ar={f.othersTextAr} mode={mode} />
          </div>
        </section>
      </div>

      <section style={{ marginBottom: '24px' }}>
        <SectionHead>{text.letters}</SectionHead>
        <div className="zrv-hr-wl-print__body" style={{ margin: '0' }}>
          {letters.length > 0 ? (
            <ul className="zrv-hr-wl-print__reasons" style={{ listStyle: 'none', padding: '0', margin: '0' }}>
              {letters.map(([, label, labelAr, comment]) => (
                <li
                  key={label}
                  style={{ display: 'flex', alignItems: 'center', margin: '4px 0' }}
                >
                  <span
                    className="zrv-hr-wl-print__check"
                    aria-hidden="true"
                    style={{ marginRight: '8px', color: '#087A50' }}
                  />
                  {ar ? (
                    <span lang="ar" dir="rtl" style={{ fontSize: '0.875rem' }}>{labelAr}</span>
                  ) : (
                    <span style={{ fontSize: '0.875rem', color: '#202B26' }}>
                      {label}{' '}
                      <small lang="ar" dir="rtl" style={{ color: '#064E35', fontSize: '0.75rem' }}>{labelAr}</small>
                    </span>
                  )}
                  {comment?.trim() && <small style={{ color: '#666', fontSize: '0.75rem' }}>{comment}</small>}
                </li>
              ))}
            </ul>
          ) : (
            <p style={{ color: '#666', fontSize: '0.875rem', margin: '8px 0' }}>{text.noLetter}</p>
          )}
        </div>
      </section>

      <div className="zrv-hr-wl-print__grid zrv-hr-wl-print__signs" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '24px', margin: '24px 0' }}>
        <section className="zrv-hr-wl-print__sign-box" aria-label={text.notedBy} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <SignRow iconNode={PENCIL_ICON} label={text.notedBy} labelAr={SIGN_AR.notedBy} mode={mode} />
          <SignRow iconNode={CHECK_ICON} label={text.approvedBy} labelAr={SIGN_AR.approvedBy} mode={mode} />
          <SignRow
            iconNode={BOOKMARK_ICON}
            label={text.acknowledgement}
            labelAr={SIGN_AR.acknowledgement}
            mode={mode}
          />
        </section>

        <section className="zrv-hr-wl-print__sign-box" aria-label={text.preparedBy} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <SignRow iconNode={FILE_ICON} label={text.preparedBy} labelAr={SIGN_AR.preparedBy} mode={mode} />
          <SignRow iconNode={SIGN_USER_ICON} label={text.name} labelAr={SIGN_AR.name} mode={mode} />
          <SignRow iconNode={CAL_ICON} label={text.receivedOn} labelAr={SIGN_AR.receivedOn} mode={mode} />
          <SignRow iconNode={SIGNATURE_ICON} label={text.signature} labelAr={SIGN_AR.signature} mode={mode} />
        </section>
      </div>

      <footer className="zrv-hr-wl-print__footer" style={{ padding: '20px 0', borderTop: '2px solid #087A50', marginTop: '24px' }}>
        {FOOTER_WAVE}
        <div className="zrv-hr-wl-print__footer-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#202B26', fontSize: '0.875rem' }}>
          <span>ZAMIL DIGITALIZATION / HUMAN RESOURCES</span>
          <span style={{ color: '#087A50' }}>Page 01 / 01</span>
        </div>
      </footer>
    </article>
  )
}

/**
 * Props mirror the on-screen preview: form (the letter fields), record
 * (the saved letter or null), employee, warningNo and language
 * ('en' | 'ar' | 'bi'). The bilingual mode is the single combined sheet
 * of the approved reference: English labels with the Arabic statement
 * and reason descriptions alongside.
 */
export default function WarningLetterPrintSheet({
  form,
  record = null,
  employee,
  warningNo,
  language = 'bi',
}) {
  const mode = language === 'ar' ? 'ar' : language === 'en' ? 'en' : 'bi'
  const text = mode === 'ar' ? TEXT.ar : TEXT.en
  return (
    <div className="zrv-hr-wl-print" style={{ background: '#FFFFFF', minHeight: '1200px' }}>
      <Sheet form={form} record={record} employee={employee} warningNo={warningNo} text={text} mode={mode} />
    </div>
  )
}