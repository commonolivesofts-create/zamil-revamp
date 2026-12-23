import { enDate, arDate } from '@/features/hr/recruitment/shared/hrFormat.js'

const v = (value) => String(value ?? '').trim() || '—'
const dateText = (value, arabic = false) => (arabic ? arDate(value) : enDate(value)) || '—'
const money = (value) => {
  const amount = Number(String(value ?? '').replace(/,/g, ''))
  return value === null ||
    value === undefined ||
    String(value).trim() === '' ||
    !Number.isFinite(amount)
    ? v(value)
    : new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(amount)
}

function LetterColumn({ form, record, employee, approver, arabic = false }) {
  const name = arabic
    ? employee?.employee_name_ar || employee?.employee_name
    : employee?.employee_name
  const nationality = arabic
    ? employee?.nationality_ar || employee?.nationality
    : employee?.nationality
  const position = arabic ? employee?.position_ar || employee?.position : employee?.position
  const contract = arabic ? employee?.contract_ar || employee?.contract : employee?.contract
  const country = arabic ? record?.countryAr || form.country : form.country
  const origin = arabic ? record?.tourismFromAr || form.tourismFrom : form.tourismFrom
  const destination = arabic ? record?.tourismToAr || form.tourismTo : form.tourismTo
  const salary = money(employee?.salary)
  const salaryWords = arabic ? record?.salaryWordAr || record?.salaryWord : record?.salaryWord
  const dates = form.dates || {}
  const approvalName = form.approvalName || record?.approvalName
  const approvalPosition = approver?.position || record?.positionName

  return (
    <section
      className={`zrv-hr-tv-print__column${arabic ? ' is-arabic' : ''}`}
      lang={arabic ? 'ar' : 'en'}
      dir={arabic ? 'rtl' : 'ltr'}
    >
      <h2>{arabic ? 'النسخة العربية' : 'English Letter'}</h2>
      {arabic ? (
        <>
          <p>
            إلى /<br />
            سفارة {v(country)}
            <br />
            سعادة القنصل العام المحترم
            <br />
            الرياض – المملكة العربية السعودية
          </p>
          <p>بعد التحية ،،،</p>
          <p>
            بهذا نقر بأن السيد {v(name)} ({v(nationality)} الجنسية) بموجب جواز سفر رقم (
            {v(employee?.passport_no)}) الصادر بتاريخ {dateText(dates.pass_issue_date, true)}، وحامل
            بطاقة الهوية الوطنية رقم {v(employee?.national_id)} الصادرة بتاريخ{' '}
            {dateText(dates.nati_issue_date, true)}. يعمل لدينا بوظيفة {v(position)} منذ{' '}
            {dateText(dates.position_start_date, true)} وحتى تاريخه، وينتهي عقده في تاريخ{' '}
            {dateText(dates.contract_expired, true)}، وطبيعة عقده {v(contract)}، ويتقاضى راتباً شهرياً
            قدره {v(employee?.salary_ar || salary)} ريال سعودي ({v(salaryWords)}).
          </p>
          <p>
            وقد أصدرت هذه الشهادة بخصوص السيد / {v(name)} لغرض الحصول على تأشيرة زيارة سياحية من{' '}
            {v(origin)} إلى {v(destination)}.
          </p>
          <p className="zrv-hr-tv-print__closing">وتفضلوا بقبول فائق الاحترام ،،،</p>
        </>
      ) : (
        <>
          <p>
            <b>To,</b>
            <br />
            {v(country)} Embassy
            <br />
            His Excellency Consul General,
            <br />
            Riyadh - Kingdom of Saudi Arabia
          </p>
          <p>With Compliments,</p>
          <p>
            We hereby certify that Mr. {v(name)} ({v(nationality)} National), holder of passport No.
            ({v(employee?.passport_no)}) issued on {dateText(dates.pass_issue_date)} and national ID
            No. {v(employee?.national_id)} issued on {dateText(dates.nati_issue_date)}. He is
            employed by our company as {v(position)} since {dateText(dates.position_start_date)}{' '}
            until present and his contract will expire on {dateText(dates.contract_expired)}. The
            nature of the contract is {v(contract)} and he is drawing a monthly salary of SR{' '}
            {salary} {v(salaryWords)} Riyals only.
          </p>
          <p>
            This certificate is issued in connection with Mr. {v(name)} ({v(nationality)} National),
            holder of Passport No. ({v(employee?.passport_no)}), for his tourist visit visa from{' '}
            {v(origin)} to {v(destination)}.
          </p>
          <p className="zrv-hr-tv-print__closing">Anticipating your assistance in this regard.</p>
        </>
      )}
      <div className="zrv-hr-tv-print__signature">
        <span className="zrv-hr-tv-print__signature-rule" />
        <b>{v(approvalName)}</b>
        <span>{v(approvalPosition)}</span>
      </div>
    </section>
  )
}

export default function TouristVisaPrintSheet({
  form,
  record = null,
  employee,
  approver,
  language = 'en',
}) {
  const pageLanguages = language === 'en' ? ['en'] : language === 'ar' ? ['ar'] : ['en', 'ar']
  const hijriDate = record?.curDateAr

  return pageLanguages.map((pageLanguage, pageIndex) => {
    const showEnglish = pageLanguage === 'en'
    const showArabic = pageLanguage === 'ar'
    const title = showArabic ? 'خطاب تأشيرة سياحية' : 'Tourist Visa Letter'

    return (
      <div
        key={pageLanguage}
        className={`zrv-hr-tv-print${pageIndex < pageLanguages.length - 1 ? ' has-page-break' : ''}`}
      >
        <header className="zrv-hr-tv-print__letterhead">
          <div className="zrv-hr-tv-print__company-en">Zamil Plastic Industries Co.</div>
          <img
            className="zrv-hr-tv-print__logo"
            src="/zamil-logo.png"
            width="398"
            height="157"
            alt="Zamil Plastics"
          />
          <div className="zrv-hr-tv-print__company-ar" lang="ar" dir="rtl">
            شركة الزامل للصناعات البلاستيكية المحدودة
          </div>
        </header>
        <div className="zrv-hr-tv-print__rule" />
        <div className="zrv-hr-tv-print__metadata">
          <span>
            {showEnglish && (
              <>
                <b>Date:</b> {dateText(form.curDate)}
                <br />
                <b>Ref. No:</b> {v(record?.refNo)}
                <br />
                <b>Division:</b> {v(form.division)}
              </>
            )}
          </span>
          <h1 lang={showArabic ? 'ar' : 'en'} dir={showArabic ? 'rtl' : 'ltr'}>
            {title}
          </h1>
          <span lang="ar" dir="rtl">
            {showArabic && (
              <>
                <b>التاريخ:</b> {v(hijriDate || dateText(form.curDate, true))}
                <br />
                <b>رقم المرجع:</b> {v(record?.refNo)}
                <br />
                <b>القسم:</b> {v(form.division)}
              </>
            )}
          </span>
        </div>
        <div className="zrv-hr-tv-print__body">
          {showEnglish && (
            <LetterColumn form={form} record={record} employee={employee} approver={approver} />
          )}
          {showArabic && (
            <LetterColumn
              form={form}
              record={record}
              employee={employee}
              approver={approver}
              arabic
            />
          )}
        </div>
        <footer className="zrv-hr-tv-print__footer">
          <div className="zrv-hr-tv-print__footer-en">
            P.O. Box 1748, Al-Khobar 31952 · Kingdom of Saudi Arabia
            <br />
            www.zamilplastic.com
          </div>
          <div className="zrv-hr-tv-print__footer-ar" lang="ar" dir="rtl">
            ص.ب ١٧٤٨ الخبر ٣١٩٥٢ · المملكة العربية السعودية
            <br />
            www.zamilplastic.com
          </div>
        </footer>
      </div>
    )
  })
}
