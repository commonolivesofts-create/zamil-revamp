import { enDate, arDate } from '@/features/hr/recruitment/shared/hrFormat.js'

const v = (value) => String(value ?? '').trim() || '—'
const dateText = (value, arabic = false) => (arabic ? arDate(value) : enDate(value)) || '—'
const money = (value) => {
  if (value === null || value === undefined || String(value).trim() === '') return '—'
  const amount = Number(String(value).replace(/,/g, ''))
  return Number.isFinite(amount)
    ? amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : String(value)
}

function LetterColumn({ form, requestFor, arabic = false }) {
  const name = v(form.employee_name)
  const visa = arabic
    ? requestFor?.ar || v(form.request_for)
    : requestFor?.en || v(form.request_for)

  return (
    <section
      className={`zrv-hr-vvl-print__language${arabic ? ' is-arabic' : ''}`}
      lang={arabic ? 'ar' : 'en'}
      dir={arabic ? 'rtl' : 'ltr'}
    >
      <h2>{arabic ? 'النسخة العربية' : 'English Letter'}</h2>
      {arabic ? (
        <>
          <p>
            <b>إلى / سعادة القنصل العام،</b>
            <br />
            {v(form.embassy_ar)}، المحترم،،
            <br />
            <b>الرياض - المملكة العربية السعودية</b>
            <br />
            بعد التحية،،
          </p>
          <p className="zrv-hr-vvl-print__subject">الموضوع: طلب تأشيرة زيارة {visa}</p>
          <p>
            بهذا نفيدكم بأن السيد / {name} ({v(form.nationality_ar)} الجنسية) بموجب جواز سفر رقم{' '}
            {v(form.passport_no)} والصادر بتاريخ {dateText(form.passport_date, true)} وحامل بطاقة
            هوية رقم {v(form.id_no)} وتنتهي بتاريخ {dateText(form.id_expiration_date, true)}.
          </p>
          <p>
            يعمل لدينا بوظيفة {v(form.job_title_ar)} منذ {dateText(form.employed_since, true)} وحتى
            تاريخه، وتاريخ انتهاء العقد {dateText(form.contract_expiry, true)}، ونوع العقد{' '}
            {v(form.contract_nature_ar)} ويتقاضى راتباً شهرياً قدره {money(form.monthly_salary)} ريال
            فقط.
          </p>
          <p>
            كما أن السيد / {name} سوف يقوم بزيارة {v(form.visit_place)} لمدة {v(form.visit_days)}{' '}
            أيام لغرض {v(form.visit_purpose_ar)}.
          </p>
          <p>
            وبناءً على ما ذكر أعلاه، نرجو من سعادتكم التكرم بمنح السيد / {name} تأشيرة الزيارة
            المطلوبة، كما نفيدكم بأن الشركة تتعهد بتحمل جميع المصاريف المتعلقة بالسيد /{' '}
            {v(form.expense_employee_name || name)}.
          </p>
          <p>
            كما تتعهد الشركة بعودة السيد / {v(form.return_employee_name || name)} إلى المملكة
            العربية السعودية لمزاولة عمله مرة أخرى.
          </p>
          <p className="zrv-hr-vvl-print__closing">شاكرين ومقدرين تعاونكم معنا في هذا الشأن.</p>
        </>
      ) : (
        <>
          <p>
            <b>To,</b>
            <br />
            <b>His Excellency Consul General,</b>
            <br />
            {v(form.embassy)} Embassy
            <br />
            <b>Riyadh - Kingdom of Saudi Arabia</b>
            <br />
            With Compliments,
          </p>
          <p className="zrv-hr-vvl-print__subject">SUB: REQUEST FOR {visa} VISIT VISA</p>
          <p>
            We hereby certify that Mr. {name} ({v(form.nationality)} National), holder of Passport
            No. {v(form.passport_no)} dated {dateText(form.passport_date)} and ID No.{' '}
            {v(form.id_no)}, Expiration Date {dateText(form.id_expiration_date)}, is employed by our
            company as a {v(form.job_title)} since {dateText(form.employed_since)} until present.
          </p>
          <p>
            His contract will expire on {dateText(form.contract_expiry)}, the nature of the contract
            is {v(form.contract_nature)}, and he is drawing a monthly salary of SR{' '}
            {money(form.monthly_salary)} only.
          </p>
          <p>
            Mr. {name} will visit {v(form.visit_place)} for {v(form.visit_days)} days for{' '}
            {v(form.visit_purpose)}.
          </p>
          <p>
            In view of the above, we kindly request your esteemed office to facilitate and grant Mr.{' '}
            {name} the visa to enable our employee to visit {v(form.visit_place)}. We hereby affirm
            that all expenses called for in relation with Mr.{' '}
            {v(form.expense_employee_name || name)} shall be borne by {v(form.expense_borne_by)}.
          </p>
          <p>
            We hereby certify that Mr. {v(form.return_employee_name || name)}{' '}
            {v(form.return_statement)}
          </p>
          <p className="zrv-hr-vvl-print__closing">{v(form.closing_text)}</p>
        </>
      )}
      <div className="zrv-hr-vvl-print__signatures">
        <span>{arabic ? 'التوقيع المعتمد' : 'Authorized Signatory'}</span>
        <span>{arabic ? 'ختم الشركة' : 'Company Stamp'}</span>
      </div>
    </section>
  )
}

export default function BusinessVisaLetterPrintSheet({ form, language = 'bi', lookups }) {
  const division = lookups?.divisions?.find((item) => item.value === form.division_id)?.label || ''
  const requestFor = lookups?.requestFor?.find((item) => item.value === form.request_for)
  const pageLanguages = language === 'en' ? ['en'] : language === 'ar' ? ['ar'] : ['en', 'ar']

  return pageLanguages.map((pageLanguage, pageIndex) => {
    const showEnglish = pageLanguage === 'en'
    const showArabic = pageLanguage === 'ar'

    return (
      <div
        key={pageLanguage}
        className={`zrv-hr-vvl-print${pageIndex < pageLanguages.length - 1 ? ' has-page-break' : ''}`}
      >
        <header className="zrv-hr-vvl-print__letterhead">
          <div className="zrv-hr-vvl-print__company-en">Zamil Plastic Industries Co.</div>
          <img
            className="zrv-hr-vvl-print__logo"
            src="/zamil-logo.png"
            width="398"
            height="157"
            alt="Zamil Plastics"
          />
          <div className="zrv-hr-vvl-print__company-ar" lang="ar" dir="rtl">
            شركة الزامل للصناعات البلاستيكية المحدودة
          </div>
        </header>
        <div className="zrv-hr-vvl-print__rule" />
        <div className="zrv-hr-vvl-print__metadata">
          <div>
            {showEnglish && (
              <div>
                <b>Ref No:</b> {v(form.ref_no)}
                <br />
                <b>Date:</b> {dateText(form.letter_date)}
                <br />
                <b>Division:</b> {v(division)}
              </div>
            )}
          </div>
          <h1 lang={showArabic ? 'ar' : 'en'} dir={showArabic ? 'rtl' : 'ltr'}>
            {showEnglish && showArabic
              ? 'Business Visa Letter'
              : showArabic
                ? 'خطاب تأشيرة زيارة عمل'
                : 'Business Visa Letter'}
          </h1>
          <div>
            {showArabic && (
              <div lang="ar" dir="rtl">
                <b>رقم المرجع:</b> {v(form.ref_no)}
                <br />
                <b>التاريخ:</b> {dateText(form.letter_date, true)}
                <br />
                <b>القسم:</b> {v(division)}
              </div>
            )}
          </div>
        </div>
        <div className="zrv-hr-vvl-print__body">
          {showEnglish && <LetterColumn form={form} requestFor={requestFor} />}
          {showArabic && <LetterColumn form={form} requestFor={requestFor} arabic />}
        </div>
        <footer className="zrv-hr-vvl-print__footer">
          <span>Zamil Plastic Industries Co.</span>
          <span lang="ar" dir="rtl">
            شركة الزامل للصناعات البلاستيكية المحدودة
          </span>
        </footer>
      </div>
    )
  })
}
