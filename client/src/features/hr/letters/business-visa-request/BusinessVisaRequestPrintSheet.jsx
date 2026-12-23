import { enDate, arDate } from '@/features/hr/recruitment/shared/hrFormat.js'

const v = (value) => String(value ?? '').trim() || '—'
const dateText = (value, arabic = false) => (arabic ? arDate(value) : enDate(value)) || '—'
const namesOf = (value) =>
  (Array.isArray(value) ? value : [])
    .map((item) => (typeof item === 'string' ? item : item?.fileName))
    .filter(Boolean)

const LABELS = Object.freeze({
  en: {
    language: 'English',
    ref: 'Ref. No.',
    date: 'Date',
    status: 'Status',
    draft: 'Draft',
    notSaved: 'Not saved yet',
    visitor: 'Visitor Information',
    name: 'Name',
    nationality: 'Nationality',
    profession: 'Profession',
    passport: 'Passport No.',
    issue: 'Passport Issue Date',
    expiry: 'Passport Expiry Date',
    arrival: 'Arrival Date',
    visa: 'Visa Type',
    company: 'Company Information',
    companyName: 'Company',
    address: 'Address',
    tel: 'Telephone',
    fax: 'Fax',
    trip: 'Travel Information',
    comingFrom: 'Coming From',
    route: 'Travel Route',
    purpose: 'Purpose of Visit',
    embassy: 'Saudi Embassy',
    expenses: 'Expenses',
    travel: 'Travel',
    hotel: 'Hotel',
    otherDetails: 'Other Details',
    documents: 'Documents',
    noDocuments: 'No documents attached',
    requestedBy: 'Requested By',
    department: 'Department',
    division: 'Division',
  },
  ar: {
    language: 'العربية',
    ref: 'رقم المرجع',
    date: 'التاريخ',
    status: 'الحالة',
    draft: 'مسودة',
    notSaved: 'غير محفوظ',
    visitor: 'بيانات الزائر',
    name: 'الاسم',
    nationality: 'الجنسية',
    profession: 'المهنة',
    passport: 'رقم الجواز',
    issue: 'تاريخ إصدار الجواز',
    expiry: 'تاريخ انتهاء الجواز',
    arrival: 'تاريخ الوصول',
    visa: 'نوع التأشيرة',
    company: 'بيانات الشركة',
    companyName: 'الشركة',
    address: 'العنوان',
    tel: 'الهاتف',
    fax: 'الفاكس',
    trip: 'بيانات السفر',
    comingFrom: 'قادماً من',
    route: 'مسار السفر',
    purpose: 'غرض الزيارة',
    embassy: 'السفارة السعودية',
    expenses: 'المصاريف',
    travel: 'السفر',
    hotel: 'الفندق',
    otherDetails: 'تفاصيل أخرى',
    documents: 'المستندات',
    noDocuments: 'لا توجد مستندات مرفقة',
    requestedBy: 'مقدم الطلب',
    department: 'القسم',
    division: 'الإدارة',
  },
})

function Field({ label, value, ltr = false }) {
  return (
    <div className="zrv-hr-bv-print__field">
      <dt>{label}</dt>
      <dd dir={ltr ? 'ltr' : undefined}>{v(value)}</dd>
    </div>
  )
}

function Section({ title, children, className = '' }) {
  return (
    <section className={`zrv-hr-bv-print__section ${className}`}>
      <h2>{title}</h2>
      {children}
    </section>
  )
}

function LanguageColumn({ form: f, record, divisionName, nationality, attachments, ar }) {
  const text = ar ? LABELS.ar : LABELS.en
  const visaTypes = [
    f.visaSingle && (ar ? 'زيارة واحدة' : 'Single'),
    f.visaMultiple && (ar ? 'متعددة لمدة سنة' : 'Multiple for 1 year'),
  ].filter(Boolean)
  const payer = (company, personal, other) => {
    const selected = [
      company && (ar ? 'الشركة' : 'Company'),
      personal && (ar ? 'شخصي' : 'Personal'),
      other && (ar ? 'أخرى' : 'Others'),
    ].filter(Boolean)
    return selected.join('، ') || '—'
  }
  const files = namesOf(attachments)
  const embassy = String(f.saudiEmbassy ?? '').trim()
  const otherDetails = f.travelOther || f.hotelOther ? f.otherDetails : ''

  return (
    <div
      className={`zrv-hr-bv-print__column${ar ? ' is-arabic' : ''}`}
      lang={ar ? 'ar' : 'en'}
      dir={ar ? 'rtl' : 'ltr'}
    >
      <h2 className="zrv-hr-bv-print__language-title">{text.language}</h2>
      <Section title={text.visitor}>
        <dl>
          <Field label={text.name} value={f.visitorName} />
          <Field label={text.nationality} value={nationality} />
          <Field label={text.profession} value={f.profession} />
          <Field label={text.passport} value={f.passportNo} ltr />
          <Field label={text.issue} value={dateText(f.issueDate, ar)} ltr />
          <Field label={text.expiry} value={dateText(f.expiryDate, ar)} ltr />
          <Field label={text.arrival} value={dateText(f.arrivalDate, ar)} ltr />
          <Field label={text.visa} value={visaTypes.join(' · ')} />
        </dl>
      </Section>

      <Section title={text.company}>
        <dl>
          <Field label={text.companyName} value={f.companyName} />
          <Field label={text.address} value={f.address} />
          <Field label={text.tel} value={f.tel} ltr />
          <Field label={text.fax} value={f.fax} ltr />
        </dl>
      </Section>

      <Section title={text.trip}>
        <dl>
          <Field label={text.comingFrom} value={f.comingFrom} />
          <Field label={text.route} value={f.travelRoute} />
          <Field label={text.purpose} value={f.visitPurpose} />
          <Field
            label={text.embassy}
            value={embassy || (ar ? 'لم تُحدَّد السفارة' : 'Saudi embassy not set')}
          />
        </dl>
      </Section>

      <Section title={text.expenses}>
        <dl>
          <Field
            label={text.travel}
            value={payer(f.travelCompany, f.travelPersonal, f.travelOther)}
          />
          <Field label={text.hotel} value={payer(f.hotelCompany, f.hotelPersonal, f.hotelOther)} />
          {otherDetails && <Field label={text.otherDetails} value={otherDetails} />}
        </dl>
      </Section>

      <Section title={text.documents}>
        {files.length ? (
          <ul className="zrv-hr-bv-print__files">
            {files.map((name, index) => (
              <li key={`${name}-${index}`}>{name}</li>
            ))}
          </ul>
        ) : (
          <p className="zrv-hr-bv-print__empty">{text.noDocuments}</p>
        )}
      </Section>

      <Section title={text.requestedBy}>
        <dl>
          <Field label={text.requestedBy} value={record?.requestedBy} />
          <Field label={text.division} value={divisionName || f.division} />
          <Field label={text.department} value={f.dept} />
          <Field label={text.date} value={dateText(f.requestDate, ar)} ltr />
        </dl>
      </Section>
    </div>
  )
}

export default function BusinessVisaRequestPrintSheet({
  form,
  record = null,
  divisionName,
  nationality,
  attachments = [],
  files,
  language = 'bi',
}) {
  const resolvedAttachments = attachments.length ? attachments : Array.isArray(files) ? files : []
  const pageLanguages = language === 'en' ? ['en'] : language === 'ar' ? ['ar'] : ['en', 'ar']

  return pageLanguages.map((pageLanguage, pageIndex) => {
    const ar = pageLanguage === 'ar'
    const text = ar ? LABELS.ar : LABELS.en
    const date = dateText(form.requestDate, ar)
    const status = record ? (record.status === 'DRAFT' ? text.draft : record.status) : text.notSaved

    return (
      <div
        key={pageLanguage}
        className={`zrv-hr-bv-print${pageIndex < pageLanguages.length - 1 ? ' has-page-break' : ''}`}
      >
        <header className="zrv-hr-bv-print__letterhead">
          <div className="zrv-hr-bv-print__company-en">Zamil Plastic Industries Co.</div>
          <img
            className="zrv-hr-bv-print__logo"
            src="/zamil-logo.png"
            width="398"
            height="157"
            alt="Zamil Plastics"
          />
          <div className="zrv-hr-bv-print__company-ar" lang="ar" dir="rtl">
            شركة الزامل للصناعات البلاستيكية المحدودة
          </div>
        </header>
        <div className="zrv-hr-bv-print__rule" />
        <div className="zrv-hr-bv-print__meta">
          <span>
            <b>{text.ref}:</b> {v(record?.requestNo)}
          </span>
          <h1 lang={ar ? 'ar' : 'en'} dir={ar ? 'rtl' : 'ltr'}>
            {ar ? 'طلب تأشيرة زيارة عمل' : 'Business Visa Request'}
          </h1>
          <span>
            <b>{text.date}:</b> {date} &nbsp; <b>{text.status}:</b> {status}
          </span>
        </div>
        <div className="zrv-hr-bv-print__body">
          <LanguageColumn
            form={form}
            record={record}
            divisionName={divisionName}
            nationality={nationality}
            attachments={resolvedAttachments}
            ar={ar}
          />
        </div>
        <footer className="zrv-hr-bv-print__footer">
          <span>Zamil Plastic Industries Co.</span>
          <span lang="ar" dir="rtl">
            شركة الزامل للصناعات البلاستيكية المحدودة
          </span>
        </footer>
      </div>
    )
  })
}
