// Sick Leave Request print sheet — approved design.
//
// Print-only document rendered through a portal when the user prints, so the
// application screen (and the on-screen paper preview) is never the print
// target. Every value comes from the form/record the editor already holds
// (no new fields): the employee, the request number and actual status, the
// leave dates with the existing calculated duration and day types, the
// fixed Sick Leave type, the attachment count and names, the department and
// the entered reason/comments. The application stores no paid status or
// leave balance for sick leave, so those reference cells are omitted rather
// than invented, and no approver names are stored on the record, so the
// reviewed/approved cells show only their role with an unsigned line.
// Printed in the language selected on screen: English, Arabic (right to
// left) or both (Arabic under English).
import { enDate } from '@/features/hr/recruitment/shared/hrFormat.js'
import { leaveDays } from './sickLeaveModel.js'

const clean = (value) =>
  value == null || String(value).trim() === '' ? '' : String(value).trim()
const GOLD = '#C9A227'
const FOREST = '#154B3B'
const EMERALD = '#28634F'
const SAGE = '#A8BFB2'

const TEXT = Object.freeze({
  en: Object.freeze({
    orgMain: 'HUMAN RESOURCES',
    orgSub: 'EMPLOYEE SERVICES',
    titleStrong: 'Sick Leave',
    titleItalic: 'Request',
    subtitle: 'Request for sick leave with medical or personal reason',
    employeeNumber: 'Employee Number',
    requestNo: 'Request No.',
    status: 'Status',
    notSaved: 'Not saved yet',
    leaveFrom: 'Leave From',
    leaveTo: 'Leave To',
    totalDays: 'Total Days',
    fullDay: 'Full day',
    halfDay: 'Half day',
    secDetails: 'Leave Details',
    leaveType: 'Leave Type',
    leaveValue: 'Sick Leave',
    dayType: 'Day Type',
    attachments: 'Attachments',
    department: 'Department',
    secReason: 'Reason',
    reasonHeading: 'REASON FOR SICK LEAVE',
    noReason: 'Not provided.',
    requestedBy: 'Requested by',
    employeeRole: 'Employee',
    reviewedBy: 'Reviewed by',
    lineManager: 'Line Manager',
    approvedBy: 'Approved by',
    hr: 'Human Resources',
    ref: (id) => `SL · ${id}`,
    statusLabel: Object.freeze({
      DRAFT: 'Draft',
      INPROCESS: 'In Process',
      APPROVED: 'Approved',
      REJECTED: 'Rejected',
    }),
  }),
  ar: Object.freeze({
    orgMain: 'الموارد البشرية',
    orgSub: 'خدمات الموظفين',
    titleStrong: 'طلب إجازة',
    titleItalic: 'مرضية',
    subtitle: 'طلب إجازة مرضية لأسباب طبية أو شخصية',
    employeeNumber: 'رقم الموظف',
    requestNo: 'رقم الطلب',
    status: 'الحالة',
    notSaved: 'لم يُحفظ بعد',
    leaveFrom: 'من تاريخ',
    leaveTo: 'إلى تاريخ',
    totalDays: 'إجمالي الأيام',
    fullDay: 'يوم كامل',
    halfDay: 'نصف يوم',
    secDetails: 'تفاصيل الإجازة',
    leaveType: 'نوع الإجازة',
    leaveValue: 'إجازة مرضية',
    dayType: 'نوع اليوم',
    attachments: 'المرفقات',
    department: 'القسم',
    secReason: 'السبب',
    reasonHeading: 'سبب الإجازة المرضية',
    noReason: 'لم يُقدَّم.',
    requestedBy: 'طلب بواسطة',
    employeeRole: 'الموظف',
    reviewedBy: 'راجع بواسطة',
    lineManager: 'المدير المباشر',
    approvedBy: 'اعتمد بواسطة',
    hr: 'الموارد البشرية',
    ref: (id) => `إجازة مرضية · ${id}`,
    statusLabel: Object.freeze({
      DRAFT: 'مسودة',
      INPROCESS: 'قيد المعالجة',
      APPROVED: 'معتمد',
      REJECTED: 'مرفوض',
    }),
  }),
})

const iconProps = {
  viewBox: '0 0 24 24',
  fill: 'none',
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
}
const USER_ICON = (
  <svg viewBox="0 0 24 24" className="zrv-hr-sl-print__avatar-icon" aria-hidden="true">
    <circle cx="12" cy="8" r="3.6" fill={EMERALD} />
    <path d="M5 19.2c1.2-3.4 3.8-5.1 7-5.1s5.8 1.7 7 5.1z" fill={EMERALD} />
  </svg>
)
const DOC_ICON = (
  <svg {...iconProps} className="zrv-hr-sl-print__doc-icon">
    <rect x="6" y="3" width="12" height="18" rx="2" stroke={EMERALD} strokeWidth="1.8" />
    <path d="M9 8h6M9 12h6M9 16h3.5" stroke={EMERALD} strokeWidth="1.8" />
  </svg>
)
const PEOPLE_ICON = (
  <svg {...iconProps} className="zrv-hr-sl-print__org-icon">
    <circle cx="9" cy="8" r="3.2" stroke={EMERALD} strokeWidth="1.8" />
    <path
      d="M3.5 20c1-3.6 3-5.2 5.5-5.2s4.5 1.6 5.5 5.2M16 5.5a3.2 3.2 0 0 1 0 5.8M17.5 14.9c1.7.7 2.7 2.3 3.2 5.1"
      stroke={EMERALD}
      strokeWidth="1.8"
    />
  </svg>
)
const calIcon = (checked) => (
  <svg {...iconProps} className="zrv-hr-sl-print__cal-icon">
    <rect x="3.5" y="5" width="17" height="16" rx="2.5" stroke={EMERALD} strokeWidth="1.8" />
    <path d="M3.5 10h17M8 2.8V7M16 2.8V7" stroke={EMERALD} strokeWidth="1.8" />
    {checked ? (
      <path d="M8.5 15.5l2.4 2.4 4.6-4.9" stroke={GOLD} strokeWidth="2" />
    ) : (
      <>
        <circle cx="8.2" cy="14.5" r="1.1" fill={EMERALD} stroke="none" />
        <circle cx="12" cy="14.5" r="1.1" fill={EMERALD} stroke="none" />
        <circle cx="15.8" cy="14.5" r="1.1" fill={GOLD} stroke="none" />
      </>
    )}
  </svg>
)
const BAG_ICON = (
  <svg {...iconProps} className="zrv-hr-sl-print__info-icon">
    <rect x="3" y="8" width="18" height="12" rx="2.5" stroke={EMERALD} strokeWidth="1.8" />
    <path d="M9 8V6a3 3 0 0 1 6 0v2M12 11v5M9.5 13.5h5" stroke={EMERALD} strokeWidth="1.8" />
  </svg>
)
const CLIP_ICON = (
  <svg {...iconProps} className="zrv-hr-sl-print__info-icon">
    <path
      d="M20 11.5l-7.8 7.8a5 5 0 0 1-7-7L16 1.5a3.4 3.4 0 0 1 4.8 4.8l-9.6 9.6a1.7 1.7 0 0 1-2.4-2.4l8-8"
      stroke={EMERALD}
      strokeWidth="1.8"
      transform="rotate(35 12 12)"
    />
  </svg>
)
const BUILDING_ICON = (
  <svg {...iconProps} className="zrv-hr-sl-print__info-icon">
    <path
      d="M5 21V5l7-2v18M12 21V9l7 3v9M3 21h18"
      stroke={EMERALD}
      strokeWidth="1.8"
    />
    <path d="M8 8h1M8 12h1M8 16h1M15 14h1M15 18h1" stroke={EMERALD} strokeWidth="1.8" />
  </svg>
)
const STETHO_ICON = (
  <svg viewBox="0 0 48 48" className="zrv-hr-sl-print__stetho-icon" aria-hidden="true">
    <path
      d="M14 6v10a8 8 0 0 0 16 0V6M10 6h8M26 6h8M22 24v4a10 10 0 0 0 10 10h2a8 8 0 0 0 8-8v-2"
      fill="none"
      stroke={EMERALD}
      strokeWidth="3"
      strokeLinecap="round"
    />
    <circle cx="38" cy="28" r="5" fill="none" stroke={EMERALD} strokeWidth="3" />
    <circle cx="38" cy="28" r="1.8" fill={GOLD} />
    <path d="M14 2v4M30 2v4" stroke={FOREST} strokeWidth="3" strokeLinecap="round" />
  </svg>
)
const HEART_PULSE_ICON = (
  <svg viewBox="0 0 48 48" className="zrv-hr-sl-print__heart-icon" aria-hidden="true">
    <path
      d="M24 42S6 30.5 6 17a9.5 9.5 0 0 1 18-4.6A9.5 9.5 0 0 1 42 17c0 13.5-18 25-18 25z"
      fill="none"
      stroke={SAGE}
      strokeWidth="2.2"
    />
    <path
      d="M10 22h8l2.5-5 4 9 2.5-4H38"
      fill="none"
      stroke={EMERALD}
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
)
const USER_CHECK_ICON = (
  <svg {...iconProps} className="zrv-hr-sl-print__approval-icon">
    <circle cx="10" cy="8" r="3.4" stroke={EMERALD} strokeWidth="1.8" />
    <path
      d="M4 20c.8-3.4 3-5 6-5 1.6 0 3 .5 4.1 1.4M15.5 18.5l2 2 4-4.2"
      stroke={EMERALD}
      strokeWidth="1.8"
    />
  </svg>
)
const USER_SEARCH_ICON = (
  <svg {...iconProps} className="zrv-hr-sl-print__approval-icon">
    <circle cx="10" cy="8" r="3.4" stroke={EMERALD} strokeWidth="1.8" />
    <path d="M4 20c.8-3.4 3-5 6-5 1.9 0 3.5.8 4.6 2.2" stroke={EMERALD} strokeWidth="1.8" />
    <circle cx="17" cy="17.5" r="2.8" stroke={EMERALD} strokeWidth="1.8" />
    <path d="M19.2 19.7L21.5 22" stroke={EMERALD} strokeWidth="1.8" />
  </svg>
)
const SHIELD_ICON = (
  <svg {...iconProps} className="zrv-hr-sl-print__approval-icon">
    <path
      d="M12 3l7 2.5V11c0 4.8-3 8-7 9.5C8 19 5 15.8 5 11V5.5z"
      stroke={EMERALD}
      strokeWidth="1.8"
    />
    <path d="M9 11.8l2.2 2.2 3.8-4" stroke={GOLD} strokeWidth="1.9" />
  </svg>
)
const ILLUSTRATION = (
  <svg viewBox="0 0 320 124" className="zrv-hr-sl-print__illustration" aria-hidden="true">
    <path
      d="M8 40C80 8 200 2 312 26"
      fill="none"
      stroke={GOLD}
      strokeWidth="2"
      strokeDasharray="1 6"
      strokeLinecap="round"
    />
    <path d="M6 86C90 116 220 114 312 74" fill="none" stroke={SAGE} strokeWidth="2" />
    <path d="M30 104C120 122 230 118 300 96" fill="none" stroke={EMERALD} strokeWidth="1.6" opacity="0.55" />
    {/* heartbeat waveform */}
    <path
      d="M14 66h44l7-16 11 30 8-14h28"
      fill="none"
      stroke={GOLD}
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    {/* medical clipboard */}
    <g>
      <rect x="126" y="20" width="80" height="100" rx="9" fill="#FFFFFF" stroke={EMERALD} strokeWidth="2.6" />
      <rect x="152" y="11" width="28" height="16" rx="6" fill={FOREST} />
      <circle cx="166" cy="19" r="3" fill={GOLD} />
      <circle cx="166" cy="56" r="16" fill="#E7F1EB" stroke={EMERALD} strokeWidth="2.2" />
      <path d="M166 46v20M156 56h20" stroke={FOREST} strokeWidth="4" strokeLinecap="round" />
      <path d="M140 84h52M140 94h52M140 104h32" stroke={SAGE} strokeWidth="2.6" strokeLinecap="round" />
      <path d="M138 84h10" stroke={GOLD} strokeWidth="2.6" strokeLinecap="round" />
    </g>
    {/* gold heart with pulse */}
    <g>
      <path
        d="M262 34c3-6 13-5 13 2 0 5-6 8-13 13-7-5-13-8-13-13 0-7 10-8 13-2z"
        fill={GOLD}
      />
      <path
        d="M252 39h6l1.8-3.4 2.6 6.4 1.8-3h6"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </g>
    {/* stethoscope */}
    <g fill="none" strokeLinecap="round">
      <path d="M224 24v14a16 16 0 0 0 32 0V24" stroke={EMERALD} strokeWidth="3.4" />
      <path d="M218 24h12M250 24h12" stroke={FOREST} strokeWidth="3.4" />
      <path d="M240 54v6c0 12 8 20 20 21h6a14 14 0 0 0 14-14v-4" stroke={EMERALD} strokeWidth="3.4" />
      <circle cx="282" cy="58" r="9" fill="#FFFFFF" stroke={GOLD} strokeWidth="3" />
      <circle cx="282" cy="58" r="3.4" fill={GOLD} stroke="none" />
    </g>
    <path d="M60 26h10M65 21v10" stroke={SAGE} strokeWidth="2.4" strokeLinecap="round" />
    <circle cx="100" cy="108" r="2.4" fill={GOLD} />
    <circle cx="216" cy="104" r="2.4" fill={EMERALD} />
  </svg>
)
const FOOTER_WAVE = (
  <svg
    viewBox="0 0 600 44"
    preserveAspectRatio="none"
    className="zrv-hr-sl-print__footer-wave"
    aria-hidden="true"
  >
    <path d="M0 26C120 6 260 40 400 20S560 8 600 16v28H0z" fill={EMERALD} opacity="0.85" />
    <path d="M0 34C140 16 300 44 440 26S580 16 600 22v22H0z" fill={FOREST} />
    <path
      d="M0 26C120 6 260 40 400 20S560 8 600 16"
      fill="none"
      stroke={GOLD}
      strokeWidth="1.6"
    />
    <path
      d="M0 12C160 0 320 20 600 4"
      fill="none"
      stroke={SAGE}
      strokeWidth="1.2"
      opacity="0.7"
    />
  </svg>
)

/**
 * Props are the resolved values the editor already holds: form
 * ({ employee, fromDate, toDate, fromDayType, toDayType, comments }),
 * record ({ leaveId, status } or null when unsaved), days (the existing
 * calculated duration), single (fromDate === toDate), files (the current
 * attachments) and language ('en' | 'ar' | 'bi').
 */
export default function SickLeavePrintSheet({
  form,
  record = null,
  days = 0,
  single = false,
  files = [],
  language = 'en',
}) {
  const en = TEXT.en
  const ar = TEXT.ar
  const arabicOnly = language === 'ar'
  const both = language === 'bi'
  const text = arabicOnly ? ar : en
  const other = arabicOnly ? en : ar
  // A label in the primary language; in both, the Arabic sits under the English.
  const label = (primary, secondary) =>
    both ? (
      <>
        {primary}
        <span className="zrv-hr-sl-print__l-ar" lang="ar" dir="rtl">
          {secondary}
        </span>
      </>
    ) : (
      primary
    )
  const employee = form?.employee ?? null
  const department = clean(employee?.departmentName)
  const jobTitle =
    clean(employee?.position) && clean(employee?.position) !== department
      ? clean(employee.position)
      : ''
  const subDetail = jobTitle || department
  const dayTypeOf = (t) => (value) => (value === 'HALF' ? t.halfDay : t.fullDay)
  const dayTypesOf = (t) => {
    const f = dayTypeOf(t)
    return single ? f(form?.fromDayType) : `${f(form?.fromDayType)} → ${f(form?.toDayType)}`
  }
  const computedDays = days || leaveDays({ ...form, toDayType: single ? form.fromDayType : form.toDayType })
  const totalDaysText = computedDays ? `${computedDays} (${dayTypesOf(text)})` : '—'
  const statusText = record?.status
    ? (text.statusLabel[record.status] ?? String(record.status))
    : text.notSaved
  const statusOther = record?.status
    ? (other.statusLabel[record.status] ?? String(record.status))
    : other.notSaved
  const employeeName = clean(employee?.name) || '—'
  const reason = clean(form?.comments)
  const fileNames = files.map((file) => clean(file?.fileName)).filter(Boolean)

  const infoItem = (icon, labelNode, value, extra) => (
    <div className="zrv-hr-sl-print__info">
      <span className="zrv-hr-sl-print__info-head">
        {icon}
        <small>{labelNode}</small>
      </span>
      <b>{value}</b>
      {extra}
    </div>
  )

  const approvalCell = (icon, heading, headingAr, name, role, roleAr) => (
    <div className="zrv-hr-sl-print__approval-cell">
      <span className="zrv-hr-sl-print__approval-head">
        {icon}
        <span>{label(heading, headingAr)}</span>
      </span>
      <b className="zrv-hr-sl-print__approval-name">{name}</b>
      <small className="zrv-hr-sl-print__approval-role">{label(role, roleAr)}</small>
      <span className="zrv-hr-sl-print__sign-line" aria-hidden="true" />
    </div>
  )

  return (
    <article
      className="zrv-hr-sl-print"
      dir={arabicOnly ? 'rtl' : 'ltr'}
      lang={arabicOnly ? 'ar' : undefined}
      aria-hidden="true"
    >
      <header>
        <div className="zrv-hr-sl-print__brandrow">
          <div className="zrv-hr-sl-print__brand">
            <span className="zrv-hr-sl-print__brand-main">ZAMIL PLASTIC</span>
            <span className="zrv-hr-sl-print__brand-sub">DIGITALIZATION</span>
          </div>
          <div className="zrv-hr-sl-print__org">
            {PEOPLE_ICON}
            <span>
              <span className="zrv-hr-sl-print__org-main">{text.orgMain}</span>
              <span className="zrv-hr-sl-print__org-sub">{text.orgSub}</span>
              {both && (
                <span className="zrv-hr-sl-print__l-ar" lang="ar" dir="rtl">
                  {other.orgMain} / {other.orgSub}
                </span>
              )}
            </span>
          </div>
        </div>
        <div className="zrv-hr-sl-print__titleblock">
          <div className="zrv-hr-sl-print__title">
            <span className="zrv-hr-sl-print__title-goldbar" aria-hidden="true" />
            <div>
              <h1>
                <span className="zrv-hr-sl-print__title-strong">{text.titleStrong}</span>
                <span className="zrv-hr-sl-print__title-italic">{text.titleItalic}</span>
              </h1>
              <p className="zrv-hr-sl-print__subtitle">{label(text.subtitle, other.subtitle)}</p>
            </div>
          </div>
          {ILLUSTRATION}
        </div>
      </header>

      <section className="zrv-hr-sl-print__summary">
        <span className="zrv-hr-sl-print__avatar">{USER_ICON}</span>
        <div className="zrv-hr-sl-print__summary-emp">
          <h2>{arabicOnly ? employeeName : employeeName.toUpperCase()}</h2>
          <p>
            {`${text.employeeNumber}: ${clean(employee?.employeeNumber) || '—'}`}
            {subDetail ? `  |  ${subDetail}` : ''}
            {both && (
              <span className="zrv-hr-sl-print__l-ar" lang="ar" dir="rtl">
                {`${other.employeeNumber}: ${clean(employee?.employeeNumber) || '—'}`}
                {subDetail ? `  |  ${subDetail}` : ''}
              </span>
            )}
          </p>
        </div>
        <span className="zrv-hr-sl-print__summary-divider" aria-hidden="true" />
        {DOC_ICON}
        <div className="zrv-hr-sl-print__summary-no">
          <small>{label(text.requestNo, other.requestNo)}</small>
          <b>{record?.leaveId ? text.ref(record.leaveId) : text.notSaved}</b>
        </div>
        <span className="zrv-hr-sl-print__summary-divider" aria-hidden="true" />
        <div className="zrv-hr-sl-print__summary-status">
          <small>{label(text.status, other.status)}</small>
          <span className="zrv-hr-sl-print__status-pill">{statusText}</span>
          {both && (
            <span className="zrv-hr-sl-print__status-ar" lang="ar" dir="rtl">
              {statusOther}
            </span>
          )}
        </div>
      </section>

      <section className="zrv-hr-sl-print__duration">
        <div className="zrv-hr-sl-print__duration-cell">
          {calIcon(true)}
          <div>
            <small>{label(text.leaveFrom, other.leaveFrom)}</small>
            <b>{form?.fromDate ? enDate(form.fromDate) : '—'}</b>
          </div>
        </div>
        <div className="zrv-hr-sl-print__duration-cell zrv-hr-sl-print__duration-cell--mid">
          {calIcon(false)}
          <div>
            <small>{label(text.leaveTo, other.leaveTo)}</small>
            <b>{form?.toDate ? enDate(form.toDate) : '—'}</b>
          </div>
        </div>
        <div className="zrv-hr-sl-print__duration-cell">
          {calIcon(true)}
          <div>
            <small>{label(text.totalDays, other.totalDays)}</small>
            <b>
              {totalDaysText}
              {both && computedDays ? (
                <span className="zrv-hr-sl-print__l-ar" lang="ar" dir="rtl">
                  {`${computedDays} (${dayTypesOf(other)})`}
                </span>
              ) : null}
            </b>
          </div>
        </div>
      </section>

      <section className="zrv-hr-sl-print__section">
        <div className="zrv-hr-sl-print__section-head">
          <span className="zrv-hr-sl-print__section-num">01</span>
          <h3>{label(text.secDetails, other.secDetails)}</h3>
        </div>
        <div className="zrv-hr-sl-print__info-grid">
          {infoItem(
            BAG_ICON,
            label(text.leaveType, other.leaveType),
            text.leaveValue,
          )}
          {infoItem(
            calIcon(true),
            label(text.dayType, other.dayType),
            dayTypesOf(text),
            both ? (
              <span className="zrv-hr-sl-print__info-ar" lang="ar" dir="rtl">
                {dayTypesOf(other)}
              </span>
            ) : null,
          )}
          {infoItem(
            CLIP_ICON,
            label(text.attachments, other.attachments),
            String(files.length),
            fileNames.length ? (
              <span className="zrv-hr-sl-print__files">{fileNames.join(' · ')}</span>
            ) : null,
          )}
          {infoItem(
            BUILDING_ICON,
            label(text.department, other.department),
            department || jobTitle || '—',
          )}
        </div>
      </section>

      <section className="zrv-hr-sl-print__section">
        <div className="zrv-hr-sl-print__section-head">
          <span className="zrv-hr-sl-print__section-num">02</span>
          <h3>{label(text.secReason, other.secReason)}</h3>
        </div>
        <div className="zrv-hr-sl-print__reason">
          {STETHO_ICON}
          <span className="zrv-hr-sl-print__reason-divider" aria-hidden="true" />
          <div className="zrv-hr-sl-print__reason-body">
            <small>{label(text.reasonHeading, other.reasonHeading)}</small>
            <p className={reason ? '' : 'zrv-hr-sl-print__empty'} dir="auto">
              {reason || text.noReason}
            </p>
          </div>
          {HEART_PULSE_ICON}
        </div>
      </section>

      <section className="zrv-hr-sl-print__approvals">
        {approvalCell(
          USER_CHECK_ICON,
          text.requestedBy,
          other.requestedBy,
          employeeName,
          text.employeeRole,
          other.employeeRole,
        )}
        {approvalCell(
          USER_SEARCH_ICON,
          text.reviewedBy,
          other.reviewedBy,
          '—',
          text.lineManager,
          other.lineManager,
        )}
        {approvalCell(
          SHIELD_ICON,
          text.approvedBy,
          other.approvedBy,
          '—',
          text.hr,
          other.hr,
        )}
      </section>

      <footer className="zrv-hr-sl-print__footer">
        {FOOTER_WAVE}
        <div className="zrv-hr-sl-print__footer-row">
          <span>ZAMIL DIGITALIZATION</span>
          <span>HUMAN RESOURCES</span>
          <span>01 / 01</span>
        </div>
      </footer>
    </article>
  )
}
