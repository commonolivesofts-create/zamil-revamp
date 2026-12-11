// Business Visa Letter print sheet — approved Emerald Green Edition bilingual design.
// Print-only bilingual document rendered through a portal while printing, so the
// application screen is never the print target. English on page 1, Arabic on page 1
// (same A4 sheet), arranged: English header, English letter, Arabic metadata,
// Arabic letter, then decorative corporate footer. Each language fits on its own
// vertical section of the single A4 page under normal data conditions.
//
// Colours (approved Emerald Green Edition):
//   Primary emerald green:      #087A50
//   Dark green title            #063C29
//   Light mint metadata strip   #D9EFE2
//   Subject background          #D5EDE0
//   Status background           #AFE5B8
//   Decorative green accents    #72C99A
//   Section borders             #B8DCC9
//   Body text                   #202B26
//   Page background             #FFFFFF

import { enDate, arDate } from '@/features/hr/recruitment/shared/hrFormat.js'

const EMERALD = '#087A50'
const DARK_GREEN = '#063C29'
const LIGHT_MINT = '#D9EFE2'
const DECORATIVE_GREEN = '#72C99A'
const BODY_TEXT = '#202B26'
const PAGE_BG = '#FFFFFF'
const MINT_BG = '#D5EDE0'
const STATUS_BG = '#AFE5B8'
const Sage = '#B8DCC9'

// Arabic months for date formatting.
const AR_MONTHS = Object.freeze([
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
])

const arDate = (value, ar) => {
  const rendered = ar ? arDate(value) : enDate(value)
  return rendered || '…'
}

const money = (value) => {
  if (value === null || value === undefined || String(value).trim() === '') return ''
  const amount = Number(String(value).replace(/,/g, ''))
  return Number.isFinite(amount)
    ? amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : String(value)
}

const v = (value) => {
  const text = String(value ?? '').trim()
  return text || '…'
}

// Date renderer: English enDate or Arabic arDate.
const dateText = (value, ar) => {
  const rendered = ar ? arDate(value) : enDate(value)
  return rendered || '…'
}

// SVG icon helper.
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

// Approved Emerald Green Edition organisation icon: circular green badge.
const PEOPLE_ICON = (
  <svg
    viewBox="0 0 24 24"
    className="zrv-hr-vvl-print__org-icon"
    aria-hidden="true"
    style={{ color: '#087A50' }}
  >
    <circle cx="9" cy="8" r="3.2" fill="#087A50" />
    <path
      d="M3.5 20c1-3.6 3-5.2 5.5-5.2s4.5 1.6 5.5 5.2M16 5.5a3.2 3.2 0 0 1 0 5.8M17.5 14.9c1.7.7 2.7 2.3 3.2 5.1"
      stroke="#087A50"
      strokeWidth="1.8"
    />
  </svg>
)

// Approved head/meta icon: green rectangle with rounded corners.
const CAL_ICON = (
  <svg
    viewBox="0 0 24 24"
    className="zrv-hr-vvl-print__meta-icon"
    aria-hidden="true"
    style={{ color: '#087A50' }}
  >
    <rect x="3.5" y="5" width="17" height="16" rx="2.5" fill="#087A50" />
    <path d="M3.5 10h17M8 2.8V7M16 2.8V7" stroke="#087A50" strokeWidth="1.8" />
  </g>
)

// Approved document meta icon: green document with lines.
const DOC_ICON = (
  <svg
    viewBox="0 0 24 24"
    className="zrv-hr-vvl-print__meta-icon"
    aria-hidden="true"
    style={{ color: '#087A50' }}
  >
    <path d="M6 3h8l4 4v14H6z" fill="#087A50" />
    <path d="M14 3v4h4M9 12h6M9 16h6" fill="#087A50" />
  </svg>
)

// Approved divider meta icon: green building silhouette.
const DIV_ICON = (
  <svg
    viewBox="0 0 24 24"
    className="zrv-hr-vvl-print__meta-icon"
    aria-hidden="true"
    style={{ color: '#087A50' }}
  >
    <path d="M4 21V5a2 2 0 0 1 2-2h9l5 4v14" fill="#087A50" />
    <path d="M4 21h16M15 3v4h5M8 8h4M8 12h4M8 16h4" fill="#087A50" />
  </svg>
)

// Approved status icon: green circle with check mark.
const STATUS_ICON = (
  <svg
    viewBox="0 0 24 24"
    className="zrv-hr-vvl-print__meta-icon"
    aria-hidden="true"
    style={{ color: '#087A50' }}
  >
    <circle cx="12" cy="12" r="8.5" fill="#087A50" />
    <path d="M8.5 12.5l2.5 2.5 4.5-5" stroke="#087A50" strokeWidth="1.8" />
  </svg>
)

// Approved plane icon: white aircraft silhouette (header).
const PLANE_ICON = (
  <svg
    viewBox="0 0 24 24"
    className="zrv-hr-vvl-print__head-icon"
    aria-hidden="true"
    style={{ color: '#FFFFFF' }}
  >
    <path d="M21 3L10.5 13.5M21 3l-6.5 18-3.8-7.2L3 10z" fill="#FFFFFF" />
  </svg>
)

// Approved coins icon: dark green coin stack.
const COINS_ICON = (
  <svg
    viewBox="0 0 24 24"
    className="zrv-hr-vvl-print__head-icon"
    aria-hidden="true"
    style={{ color: '#087A50' }}
  >
    <ellipse cx="9" cy="6.5" rx="5.5" ry="2.4" fill="#087A50" />
    <path d="M3.5 6.5v5c0 1.3 2.5 2.4 5.5 2.4s5.5-1.1 5.5-2.4v-5M3.5 11.5v5c0 1.3 2.5 2.4 5.5 2.4s5.5-1.1 5.5-2.4v-5" stroke="#087A50" strokeWidth="1.7" />
    <path d="M17.5 14.5a3.8 3.8 0 1 1-3.4-5" stroke="#087A50" strokeWidth="1.7" />
  </svg>
)

// Approved decorative header wave: emerald green with sage accent.
const HEADER_WAVE = (
  <svg
    viewBox="0 0 600 100"
    preserveAspectRatio="none"
    className="zrv-hr-vvl-print__header-wave"
    aria-hidden="true"
    style={{ color: '#087A50' }}
  >
    <path d="M0 0C120 30 260 34 400 20S560 5 600 0z" fill={EMERALD} opacity="0.5" />
    <path d="M0 40C140 70 300 74 440 66S580 62 600 24v20H0z" fill={EMERALD} opacity="0.3" />
  </svg>
)

// Approved decorative footer wave: dual-layer emerald green.
const FOOTER_WAVE = (
  <svg
    viewBox="0 0 600 44"
    preserveAspectRatio="none"
    className="zrv-hr-vvl-print__footer-wave"
    aria-hidden="true"
    style={{ color: '#087A50' }}
  >
    <path d="M0 26C120 6 260 40 400 20S560 8 600 16v28H0z" fill={EMERALD} opacity="0.45" />
    <path d="M0 34C140 16 300 44 440 26S580 16 600 22v22H0z" fill={EMERALD} opacity="0.9" />
  </svg>
)

// Emerald green diagonal accent for footer.
const DIAGONAL_ACCENT = (
  <svg viewBox="0 0 20 20" className="zrv-hr-vvl-print__diagonal-accent" aria-hidden="true" style={{ color: '#087A50' }}>
    <path d="M0 4l20 20M20 0l-20 20" stroke={EMERALD} strokeWidth="1.5" opacity="0.5" />
  </svg>
)

// Section head with light mint background and decorative green top line.
const SectionHead = ({ iconNode, children, ar }) => (
  <header
    style={{
      background: LIGHT_MINT,
      borderBottom: '2px solid ' + DECORATIVE_GREEN,
      color: EMERALD,
      padding: '8px 12px',
      fontWeight: 600,
      fontSize: '0.875rem',
      letterSpacing: '0.03em',
      margin: '0 0 12px',
      breakAfter: 'avoid',
      display: 'flex',
      alignItems: 'center',
      gap: '6px',
    }}
  >
    {iconNode}
    <span style={{ fontWeight: 600, color: EMERALD, fontSize: '0.875rem' }}>{children}</span>
  </header>
)

// Meta item: icon + label + value.
const MetaItem = ({ iconNode, label, value, ltr }) => (
  <span style={{ color: BODY_TEXT, fontSize: '0.8125rem' }}>
    {iconNode}
    <span>
      <small style={{ color: '#5A5A5A', fontSize: '0.75rem' }}>{label}</small>
      <b dir={ltr ? 'ltr' : undefined} style={{ color: DARK_GREEN, fontWeight: 600, fontSize: '0.875rem' }}>
        {value || '…'}
      </b>
    </span>
  </span>
)

// Thin vertical separator between meta items.
const MetaSeparator = ({ ar }) => (
  <span
    style={{
      width: '1px',
      height: '1.2em',
      background: Sage,
      margin: '0 6px',
      display: 'inline-block',
    }}
  />
)

// Letter row: label-value pair with dark green label and body text value.
const LetterRow = ({ label, value, ltr, ar }) => (
  <p
    style={{
      margin: '4px 0',
      color: BODY_TEXT,
      fontSize: '0.875rem',
      lineHeight: '1.5',
      direction: ar ? 'rtl' : 'ltr',
      ...(ltr ? {} : { textAlign: ar ? 'right' : 'left' }),
    }}
  >
    <span
      style={{
        color: DARK_GREEN,
        fontWeight: 500,
        marginRight: '8px',
        fontSize: '0.875rem',
      }}
    >
      {label}:
    </span>
    <span style={{ color: BODY_TEXT, fontSize: '0.875rem' }}>{value || '…'}</span>
  </p>
)

// Build the English letter sheet (top half of single A4 page).
function EnglishSheet({ form, lookups }) {
  const name = form.employee_name
  const division = lookups?.divisions?.find((item) => item.value === form.division_id)?.label ?? ''
  const amount = money(form.monthly_salary)
  const salary = amount ? `SR ${amount}` : 'SR …'
  const requestFor = lookups?.requestFor?.find((item) => item.value === form.request_for)
  const visaType = requestFor ? (requestFor.en || 'Visit Visa') : 'Visit Visa'

  return (
    <article
      className="zrv-hr-vvl-print__sheet"
      lang="en"
      style={{
        fontFamily: 'system-ui, sans-serif',
        background: PAGE_BG,
        color: BODY_TEXT,
        margin: 0,
        padding: 0,
      }}
    >
      {/* ============ HEADER ============ */}
      <header style={{ background: PAGE_BG, padding: '24px 0' }}>
        {/* Decorative header wave */}
        {HEADER_WAVE}

        <div style={{ maxWidth: '800px', margin: '0 auto' }}>
          {/* Corporate header row */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              marginBottom: '24px',
            }}
          >
            {/* Left: ZAMIL PLASTIC / DIGITALIZATION */}
            <div>
              <span
                style={{
                  fontWeight: 600,
                  color: EMERALD,
                  fontSize: '1.25rem',
                }}
              >
                ZAMIL PLASTIC
              </span>
              <span
                style={{
                  fontWeight: 600,
                  color: DECORATIVE_GREEN,
                  fontSize: '1.25rem',
                  marginLeft: '12px',
                }}
              >
                DIGITALIZATION
              </span>
            </div>

            {/* Right: HUMAN RESOURCES / RECRUITMENT */}
            <div
              style={{
                textAlign: 'right',
                color: EMERALD,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-end',
              }}
            >
              <span
                style={{
                  fontWeight: 600,
                  color: EMERALD,
                  fontSize: '1rem',
                }}
              >
                HUMAN RESOURCES
              </span>
              <span
                style={{
                  fontWeight: 600,
                  color: DECORATIVE_GREEN,
                  fontSize: '0.875rem',
                  marginTop: '4px',
                }}
              >
                RECRUITMENT
              </span>
            </div>
          </div>

          {/* Vertical green title accent */}
          <div
            style={{
              width: '4px',
              height: '80px',
              background: DARK_GREEN,
              margin: '0 auto 24px',
            }}
          />

          {/* Document title */}
          <h1
            style={{
              textAlign: 'center',
              color: EMERALD,
              fontSize: '2rem',
              fontWeight: 700,
              letterSpacing: '-0.02em',
              marginBottom: '8px',
            }}
          >
            Business Visa Request Letter
          </h1>

          {/* Salutation */}
          <p
            style={{
              textAlign: 'center',
              color: BODY_TEXT,
              fontSize: '1.125rem',
              margin: '0 0 24px',
            }}
          >
            To,
          </p>

          {/* Recipient address */}
          <p
            style={{
              margin: '16px 0',
              color: BODY_TEXT,
              fontSize: '1rem',
              lineHeight: '1.6',
            }}
          >
            His Excellency Consul General,
            <br />
            {v(form.embassy ? `${v(form.embassy)} Embassy` : '')}
            <br />
            Riyadh - Kingdom of Saudi Arabia
            <br />
            With Compliments,
          </p>

          {/* Subject banner */}
          <p
            style={{
              margin: '16px 0 24px',
              padding: '8px 16px',
              background: MINT_BG,
              borderRadius: '8px 8px 0 0',
              color: DARK_GREEN,
              fontWeight: 500,
              fontSize: '1rem',
              display: 'flex',
              alignItems: 'center',
            }}
          >
            {PLANE_ICON}
            <span style={{ marginLeft: '8px' }}>
              SUB: REQUEST FOR {visaType} VISIT VISA
            </span>
          </p>

          {/* Official letter content */}
          <p
            style={{
              margin: '0 0 16px',
              color: BODY_TEXT,
              fontSize: '1rem',
              lineHeight: '1.6',
            }}
          >
            We hereby certify that Mr. {v(name)} ({v(f.nationality)} National), holder of
            Passport No. {v(f.passport_no)} dated {dateText(f.passport_date, false)} and
            ID No. {v(f.id_no)}, Expiration Date {dateText(f.id_expiration_date, false)},
            is employed by our company as a {v(f.job_title)} since
            {dateText(f.employed_since, false)} until present.
          </p>

          <p
            style={{
              margin: '0 0 16px',
              color: BODY_TEXT,
              fontSize: '1rem',
              lineHeight: '1.6',
            }}
          >
            His contract will expire on {dateText(f.contract_expiry, false)}, the nature of
            the contract is {v(f.contract_nature)}, and he is drawing a monthly salary of
            {salary} only.
          </p>

          <section
            style={{
              margin: '16px 0',
              padding: '12px 16px',
              border: '1px solid ' + LIGHT_MINT,
              borderRadius: '8px',
              background: 'transparent',
            }}
            aria-label="Salary breakup"
          >
            <header
              style={{
                display: 'flex',
                alignItems: 'center',
                color: EMERALD,
                fontSize: '0.875rem',
                fontWeight: 500,
              }}
            >
              {COINS_ICON}
              <span>Total Monthly Salary: {salary}</span>
            </header>
            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                marginTop: '8px',
              }}
            >
              <tbody>
                <tr>
                  <th
                    scope="row"
                    style={{
                      padding: '8px 0',
                      fontSize: '0.875rem',
                      color: BODY_TEXT,
                      borderBottom: '1px solid ' + LIGHT_MINT,
                    }}
                  >
                    Monthly Salary
                  </th>
                  <td
                    style={{
                      padding: '8px 0',
                      fontSize: '0.875rem',
                      color: BODY_TEXT,
                      textAlign: 'right',
                      borderBottom: '1px solid ' + LIGHT_MINT,
                    }}
                  >
                    {salary}
                  </td>
                </tr>
              </tbody>
              <tfoot>
                <tr>
                  <th
                    scope="row"
                    style={{
                      padding: '8px 0',
                      fontWeight: 600,
                      fontSize: '0.875rem',
                      color: DARK_GREEN,
                      borderTop: '1px solid ' + LIGHT_MINT,
                      borderBottom: 'none',
                    }}
                  >
                    Total Monthly Salary
                  </th>
                  <td
                    style={{
                      padding: '8px 0',
                      fontWeight: 600,
                      fontSize: '0.875rem',
                      color: DARK_GREEN,
                      textAlign: 'right',
                      borderTop: '1px solid ' + LIGHT_MINT,
                      borderBottom: 'none',
                    }}
                  >
                    {salary}
                  </td>
                </tr>
              </tfoot>
            </table>
          </section>

          {/* Visit purpose paragraph */}
          <p
            style={{
              margin: '16px 0 0',
              color: BODY_TEXT,
              fontSize: '1rem',
              lineHeight: '1.6',
            }}
          >
            Mr. {v(name)} will visit {v(f.visit_place)} for {v(f.visit_days)} days for
            {v(f.visit_purpose)}.
          </p>

          {/* Visa request paragraph */}
          <p
            style={{
              margin: '16px 0 0',
              color: BODY_TEXT,
              fontSize: '1rem',
              lineHeight: '1.6',
            }}
          >
            In view of the above, we kindly request your esteemed office to facilitate and grant
            Mr. {v(name)} the visa to enable our employee to visit {v(f.visit_place)}. We hereby
            affirm that all expenses called for in relation with Mr. {v(f.expense_employee_name || name)} shall be borne by the {v(f.expense_borne_by)}.
          </p>

          {/* Return certification paragraph */}
          <p
            style={{
              margin: '16px 0 0',
              color: BODY_TEXT,
              fontSize: '1rem',
              lineHeight: '1.6',
            }}
          >
            We hereby certify that Mr. {v(f.return_employee_name || name)} {v(f.return_statement)}.
          </p>

          {/* Closing statement */}
          <p
            style={{
              margin: '16px 0 0',
              color: BODY_TEXT,
              fontSize: '1rem',
              lineHeight: '1.6',
            }}
          >
            {f.closing_text || 'Anticipating your assistance in this regard.'}
          </p>

          {/* Authorized Signatory and Company Stamp */}
          <div
            style={{
              margin: '24px 0 0',
              paddingTop: '24px',
              borderTop: '1px solid ' + LIGHT_MINT,
              display: 'flex',
              justifyContent: 'space-between',
            }}
          >
            <div
              style={{
                textAlign: 'center',
                width: '45%',
              }}
            >
              <span
                style={{
                  display: 'block',
                  marginBottom: '8px',
                  color: DARK_GREEN,
                  fontSize: '0.875rem',
                }}
              >
                Authorized Signatory
              </span>
              <span
                style={{
                  width: '100%',
                  height: '40px',
                  border: '1px solid #ccc',
                  marginBottom: '4px',
                }}
              />
            </div>
            <div
              style={{
                textAlign: 'center',
                width: '45%',
              }}
            >
              <span
                style={{
                  display: 'block',
                  marginBottom: '8px',
                  color: DARK_GREEN,
                  fontSize: '0.875rem',
                }}
              >
                Company Stamp
              </span>
              <span
                style={{
                  width: '100%',
                  height: '40px',
                  border: '1px solid #ccc',
                }}
              />
            </div>
          </div>
        </div>
      </header>
    </article>
  )
}

// Build the Arabic letter sheet (bottom half of single A4 page).
function ArabicSheet({ form, lookups }) {
  const name = form.employee_name
  const division = lookups?.divisions?.find((item) => item.value === form.division_id)?.label ?? ''
  const requestFor = lookups?.requestFor?.find((item) => item.value === form.request_for)
  const amount = money(form.monthly_salary)
  const salary = amount ? `${amount} ريال` : '… ريال'

  return (
    <article
      className="zrv-hr-vvl-print__sheet"
      lang="ar"
      dir="rtl"
      style={{
        fontFamily: 'system-ui, sans-serif',
        background: PAGE_BG,
        color: BODY_TEXT,
        margin: 0,
        padding: 0,
      }}
    >
      {/* ============ ARABIC HEADER ============ */}
      <header style={{ background: PAGE_BG, padding: '24px 0' }}>
        {/* Decorative header wave */}
        {HEADER_WAVE}

        <div style={{ maxWidth: '800px', margin: '0 auto' }}>
          {/* Corporate header row (Arabic mirrored) */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              marginBottom: '24px',
            }}
          >
            {/* Left: زامل للبلاستيك / DIGITALIZATION */}
            <div>
              <span
                style={{
                  fontWeight: 600,
                  color: EMERALD,
                  fontSize: '1.25rem',
                }}
              >
                زامل للبلاستيك
              </span>
              <span
                style={{
                  fontWeight: 600,
                  color: DECORATIVE_GREEN,
                  fontSize: '1.25rem',
                  marginLeft: '12px',
                }}
              >
                DIGITALIZATION
              </span>
            </div>

            {/* Right: موارد بشرية /Recruitment (Arabic) */}
            <div
              style={{
                textAlign: 'right',
                color: EMERALD,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-end',
              }}
            >
              <span
                style={{
                  fontWeight: 600,
                  color: EMERALD,
                  fontSize: '1rem',
                }}
              >
                موارد بشرية
              </span>
              <span
                style={{
                  fontWeight: 600,
                  color: DECORATIVE_GREEN,
                  fontSize: '0.875rem',
                  marginTop: '4px',
                }}
              >
                reclutments
              </span>
            </div>
          </div>

          {/* Vertical green title accent */}
          <div
            style={{
              width: '4px',
              height: '80px',
              background: DARK_GREEN,
              margin: '0 auto 24px',
            }}
          />

          {/* Document title (Arabic) */}
          <h1
            style={{
              textAlign: 'right',
              color: EMERALD,
              fontSize: '2rem',
              fontWeight: 700,
              letterSpacing: '-0.02em',
              marginBottom: '8px',
            }}
          >
            خطاب طلب تأشيرة زيارة
          </h1>

          {/* Salutation (Arabic) */}
          <p
            style={{
              textAlign: 'right',
              color: BODY_TEXT,
              fontSize: '1.125rem',
              margin: '0 0 24px',
            }}
          >
            إلى،
          </p>

          {/* Recipient address (Arabic) */}
          <p
            style={{
              margin: '16px 0',
              color: BODY_TEXT,
              fontSize: '1rem',
              lineHeight: '1.6',
              direction: 'rtl',
              textAlign: 'right',
            }}
          >
            سعادة القنصل العام، المحترم،،<
            <br />
            {v(f.embassy_ar)}، المحترم、、<
            <br />
            الرياض - المملكة العربية السعودية<
            <br />
            بعد التحية、、<
          </p>

          {/* Subject banner (Arabic) */}
          <p
            style={{
              margin: '16px 0 24px',
              padding: '8px 16px',
              background: MINT_BG,
              borderRadius: '0 8px 8px 0',
              color: DARK_GREEN,
              fontWeight: 500,
              fontSize: '1rem',
              display: 'flex',
              justifyContent: 'flex-end',
              alignItems: 'center',
            }}
          >
            {PLANE_ICON}
            <span
              style={{ marginRight: '8px' }}
              dir="rtl"
              lang="ar"
            >
              الموضوع: طلب تأشيرة زيارة {requestFor?.ar ?? 'زيارة عمل'}
            </span>
          </p>

          {/* Official Arabic letter content */}
          <p
            style={{
              margin: '0 0 16px',
              color: BODY_TEXT,
              fontSize: '1rem',
              lineHeight: '1.6',
              direction: 'rtl',
              textAlign: 'right',
            }}
          >
            بهذا نفيدكم بأن السيد / {v(name)} ({v(f.nationality_ar)} الجنسية) بموجب جواز سفر رقم{' '}
            {v(f.passport_no)} والصادر بتاريخ {dateText(f.passport_date, true)} وحامل بطاقة هوية رقم{' '}
            {v(f.id_no)} وتنتهي بتاريخ {dateText(f.id_expiration_date, true)}.
          </p>

          <p
            style={{
              margin: '0 0 16px',
              color: BODY_TEXT,
              fontSize: '1rem',
              lineHeight: '1.6',
              direction: 'rtl',
              textAlign: 'right',
            }}
          >
            يعمل لدينا بوظيفة {v(f.job_title_ar)} منذ {dateText(f.employed_since, true)} وحتى تاريخه، وتاريخ انتهاء العقد {dateText(f.contract_expiry, true)}، ونوع العقد {v(f.contract_nature_ar)} ويتقاضى راتباً شهرياً قدره {salary} فقط.
          </p>

          <section
            style={{
              margin: '16px 0',
              padding: '12px 16px',
              border: '1px solid ' + LIGHT_MINT,
              borderRadius: '8px',
              background: 'transparent',
            }}
            aria-label="تفصيل الراتب"
          >
            <header
              style={{
                display: 'flex',
                alignItems: 'center',
                color: EMERALD,
                fontSize: '0.875rem',
                fontWeight: 500,
                direction: 'rtl',
                textAlign: 'right',
              }}
            >
              {COINS_ICON}
              <span>إجمالي الراتب الشهري: {salary}</span>
            </header>
            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                marginTop: '8px',
              }}
            >
              <tbody>
                <tr>
                  <th
                    scope="row"
                    style={{
                      padding: '8px 0',
                      fontSize: '0.875rem',
                      color: BODY_TEXT,
                      borderBottom: '1px solid ' + LIGHT_MINT,
                      direction: 'rtl',
                      textAlign: 'right',
                    }}
                  >
                    الراتب الشهري
                  </th>
                  <td
                    style={{
                      padding: '8px 0',
                      fontSize: '0.875rem',
                      color: BODY_TEXT,
                      textAlign: 'right',
                      borderBottom: '1px solid ' + LIGHT_MINT,
                      direction: 'rtl',
                    }}
                  >
                    {salary}
                  </td>
                </tr>
              </tbody>
              <tfoot>
                <tr>
                  <th
                    scope="row"
                    style={{
                      padding: '8px 0',
                      fontWeight: 600,
                      fontSize: '0.875rem',
                      color: DARK_GREEN,
                      borderTop: '1px solid ' + LIGHT_MINT,
                      borderBottom: 'none',
                      direction: 'rtl',
                      textAlign: 'right',
                    }}
                  >
                    إجمالي الراتب الشهري
                  </th>
                  <td
                    style={{
                      padding: '8px 0',
                      fontWeight: 600,
                      fontSize: '0.875rem',
                      color: DARK_GREEN,
                      textAlign: 'right',
                      borderTop: '1px solid ' + LIGHT_MINT,
                      borderBottom: 'none',
                      direction: 'rtl',
                    }}
                  >
                    {salary}
                  </td>
                </tr>
              </tfoot>
            </table>
          </section>

          {/* Visit purpose paragraph (Arabic) */}
          <p
            style={{
              margin: '16px 0 0',
              color: BODY_TEXT,
              fontSize: '1rem',
              lineHeight: '1.6',
              direction: 'rtl',
              textAlign: 'right',
            }}
          >
            كما أن السيد / {v(name)} سوف يقوم بزيارة {v(f.visit_place)} لمدة {v(f.visit_days)} أيام لغرض {v(f.visit_purpose_ar)}.
          </p>

          {/* Visa request paragraph (Arabic) */}
          <p
            style={{
              margin: '16px 0 0',
              color: BODY_TEXT,
              fontSize: '1rem',
              lineHeight: '1.6',
              direction: 'rtl',
              textAlign: 'right',
            }}
          >
            وبناءً على ما ذكر أعلاه، نرجو من سعادتكم التكرم بمنح السيد / {v(name)} تأشيرة الزيارة المطلوبة، كما نفيدكم بأن الشركة تتعهد بتحمل جميع المصاريف المتعلقة بالسيد / {v(f.expense_employee_name || name)}.
          </p>

          {/* Return certification paragraph (Arabic) */}
          <p
            style={{
              margin: '16px 0 0',
              color: BODY_TEXT,
              fontSize: '1rem',
              lineHeight: '1.6',
              direction: 'rtl',
              textAlign: 'right',
            }}
          >
            كما تتعهد الشركة بعودة السيد / {v(f.return_employee_name || name)} إلى المملكة العربية السعودية لمزاولة عمله مرة أخرى.
          </p>

          {/* Closing statement (Arabic) */}
          <p
            style={{
              margin: '16px 0 0',
              color: BODY_TEXT,
              fontSize: '1rem',
              lineHeight: '1.6',
              direction: 'rtl',
              textAlign: 'right',
            }}
          >
            شاكرين ومقدرين تعاوننا معنا في هذا الشأن.
          </p>

          {/* Authorized Signatory and Company Stamp (Arabic) */}
          <div
            style={{
              margin: '24px 0 0',
              paddingTop: '24px',
              borderTop: '1px solid ' + LIGHT_MINT,
              display: 'flex',
              justifyContent: 'flex-end',
            }}
          >
            <div
              style={{
                textAlign: 'right',
                width: '45%',
              }}
            >
              <span
                style={{
                  display: 'block',
                  marginBottom: '8px',
                  color: DARK_GREEN,
                  fontSize: '0.875rem',
                }}
              >
                التوقيع المعتمد
              </span>
              <span
                style={{
                  width: '100%',
                  height: '40px',
                  border: '1px solid #ccc',
                  marginBottom: '4px',
                }}
              />
            </div>
            <div
              style={{
                textAlign: 'right',
                width: '45%',
              }}
            >
              <span
                style={{
                  display: 'block',
                  marginBottom: '8px',
                  color: DARK_GREEN,
                  fontSize: '0.875rem',
                }}
              >
                ختم الشركة
              </span>
              <span
                style={{
                  width: '100%',
                  height: '40px',
                  border: '1px solid #ccc',
                }}
              />
            </div>
          </div>
        </div>
      </header>
    </article>
  )
}

/**
 * Props mirror the on-screen preview: form (the letter fields), language
 * ('en' | 'ar' | 'bi') and lookups (divisions, requestFor, embassies).
 */
export default function BusinessVisaLetterPrintSheet({
  form,
  language = 'bi',
  lookups,
}) {
  return (
    <div className="zrv-hr-vvl-print" style={{ background: PAGE_BG }}>
      {/* English version on top half of page */}
      {language !== 'ar' && <EnglishSheet form={form} lookups={lookups} />}

      {/* Arabic version on bottom half of same page (RTL) */}
      {language !== 'en' && <ArabicSheet form={form} lookups={lookups} />}
    </div>
  )
}