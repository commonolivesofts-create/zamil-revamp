import { arabicDigits } from '@/features/hr/recruitment/shared/hrFormat.js'
import { SALARY_ROWS } from './salaryCertificateRows.js'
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
      'This certificate is issued upon his request, without any legal liability on the company or its affiliate.',
      'This certificate is valid for one month from the issue date and any alteration or changes will cancel it.',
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

const FOOTER_EN = Object.freeze([
  'C. C. 1/1000',
  'C. R. 2050009176',
  'Paid up Capital 20,000,000.00',
  'P.O. Box 1748 - Al-Khobar 31952',
  'Head Office: Kingdom of Saudi Arabia',
  'Dammam 2nd Industrial City',
  'Tel: +966 92 000 3679',
  'Fax: +966 13 812 1477',
  'www.zamilplastic.com',
])

const FOOTER_AR = Object.freeze([
  'الغرفة التجارية ١/١٠٠٠',
  'السجل التجاري ٢٠٥٠٠٠٩١٧٦',
  'رأس المال المدفوع ٢٠,٠٠٠,٠٠٠.٠٠',
  'ص.ب ١٧٤٨ - الخبر ٣١٩٥٢',
  'المكتب الرئيسي: المملكة العربية السعودية',
  'الدمام المدينة الصناعية الثانية',
  'هاتف: +966 92 000 3679',
  'فاكس: +966 13 812 1477',
  'www.zamilplastic.com',
])

const SALARY_LABELS_EN = Object.freeze([
  'Basic Salary',
  'Housing Allowance',
  'Transportation Allowance',
  'Communication Allowance',
  'Car Allowance',
])

const money = (value, ar) => {
  if (value == null) return '—'
  const formatted = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value)
  return ar ? arabicDigits(formatted) : formatted
}
const valueText = (value, ar) => {
  const text = String(value ?? '').trim()
  return text ? (ar ? arabicDigits(text) : text) : '—'
}
const dateText = (value, ar) => {
  if (!value) return '—'
  const raw = String(value).slice(0, 10)
  const parts = raw.split('-')
  if (parts.length !== 3 || parts[0].length !== 4) return valueText(value, ar)
  const formatted = parts[2] + '-' + parts[1] + '-' + parts[0]
  return ar ? arabicDigits(formatted) : formatted
}

const dualLabel = (language, english, arabic) =>
  language === 'ar' ? arabic : language === 'bi' ? `${english} / ${arabic}` : english

function SourceValue({ value, other = '', sourceLanguage, language }) {
  const english = sourceLanguage === 'ar' ? other : value
  const arabic = sourceLanguage === 'ar' ? value : other

  if (language === 'bi' && english && arabic && english !== arabic) {
    return (
      <span className="zrv-hr-sc-print__bilingual-value">
        <span>{english}</span>
        <small lang="ar" dir="rtl">
          {arabic}
        </small>
      </span>
    )
  }

  const selected = language === 'ar' ? arabic || english : english || arabic
  return valueText(selected || value || other, language === 'ar')
}

function LegalText({ english, arabic, language }) {
  if (language === 'bi') {
    return (
      <span className="zrv-hr-sc-print__bilingual-lines">
        <span>{english}</span>
        <span lang="ar" dir="rtl">
          {arabic}
        </span>
      </span>
    )
  }

  return language === 'ar' ? arabic : english
}

function Field({ label, value }) {
  return (
    <div className="zrv-hr-sc-print__field">
      <dt>{label}</dt>
      <span className="zrv-hr-sc-print__colon" aria-hidden="true">
        :
      </span>
      <dd>{value}</dd>
    </div>
  )
}

function Section({ title, children, className = '' }) {
  return (
    <section className={'zrv-hr-sc-print__section ' + className} aria-label={title}>
      <h2>{title}</h2>
      {children}
    </section>
  )
}

function Sheet({ form, record, employee, approver, language, pageBreakAfter = false }) {
  const mode = language === 'bi' ? 'bi' : language === 'ar' ? 'ar' : 'en'
  const ar = mode === 'ar'
  const text = ar ? TEXT.ar : TEXT.en
  const label = (english, arabic) => dualLabel(mode, english, arabic)
  const position =
    approver?.position ||
    (form.approvalName === record?.approvalName ? record?.approvalPosition : '')
  const signerName = (
    <SourceValue value={form.approvalName} sourceLanguage={form.language} language={mode} />
  )
  const signerPosition =
    position ||
    (mode === 'ar'
      ? 'مدير الموارد البشرية والشؤون الإدارية'
      : mode === 'bi'
        ? 'HR and Administration Manager / مدير الموارد البشرية والشؤون الإدارية'
        : 'HR and Administration Manager')
  const recipient = (
    <SourceValue value={form.toEmpName?.trim()} sourceLanguage={form.language} language={mode} />
  )
  const introEn =
    'We certify that the below mentioned employee works for us according to the following information:'
  const introAr = 'نشهد بأن الموظف المذكور أدناه يعمل لدينا وفقاً للمعلومات التالية:'
  const personalTitle = label('Personal Information', text.applicant)
  const jobSectionTitle = label('Job Information', 'معلومات الوظيفة')
  const salaryTitle = label('Salary Details', text.salary)
  const salaryValue = (value) => {
    if (mode === 'bi') {
      return (
        <>
          SR {money(value, false)} /{' '}
          <span lang="ar" dir="rtl">
            {money(value, true)} {TEXT.ar.currency}
          </span>
        </>
      )
    }
    return ar ? `${money(value, true)} ${TEXT.ar.currency}` : `SR ${money(value, false)}`
  }

  return (
    <article
      className={`zrv-hr-sc-print${mode === 'bi' ? ' zrv-hr-sc-print--bi' : ''}${pageBreakAfter ? ' has-page-break' : ''}`}
      lang={ar ? 'ar' : 'en'}
      dir={ar ? 'rtl' : 'ltr'}
    >
      <header className="zrv-hr-sc-print__letterhead" dir="ltr">
        <strong className="zrv-hr-sc-print__company-en">Zamil Plastic Industries Co.</strong>
        <img
          className="zrv-hr-sc-print__logo"
          src="/zamil-logo.png"
          width="398"
          height="157"
          alt="Zamil Plastics"
        />
        <strong className="zrv-hr-sc-print__company-ar" lang="ar" dir="rtl">
          شركة الزامل للصناعات البلاستيكية المحدودة
        </strong>
      </header>
      <div className="zrv-hr-sc-print__header-rule" aria-hidden="true" />

      <div className="zrv-hr-sc-print__date-row" dir="ltr">
        <p>
          <b>{label(TEXT.en.date, TEXT.ar.date)}:</b> {dateText(form.certDate, ar)}
        </p>
        <p>
          <b>{label('Ref No', TEXT.ar.refNo)}:</b> {valueText(record?.refNo, ar)}
        </p>
      </div>

      <h1>{label(TEXT.en.title, TEXT.ar.title)}</h1>
      <p className="zrv-hr-sc-print__recipient" dir={ar ? 'rtl' : 'ltr'}>
        <b>{label(TEXT.en.to, TEXT.ar.to)}:</b> {recipient}
      </p>
      <p className="zrv-hr-sc-print__intro" dir={ar ? 'rtl' : 'ltr'}>
        <LegalText english={introEn} arabic={introAr} language={mode} />
      </p>

      <Section title={personalTitle}>
        <dl className="zrv-hr-sc-print__fields">
          <Field
            label={label(TEXT.en.name, TEXT.ar.name)}
            value={
              <SourceValue
                value={employee?.name}
                other={employee?.nameOther}
                sourceLanguage={form.language}
                language={mode}
              />
            }
          />
          <Field
            label={label(TEXT.en.nationality, TEXT.ar.nationality)}
            value={
              <SourceValue
                value={employee?.nationality}
                sourceLanguage={form.language}
                language={mode}
              />
            }
          />
          <Field
            label={label(TEXT.en.id, TEXT.ar.id)}
            value={valueText(employee?.nationalIdentifier, ar)}
          />
        </dl>
      </Section>

      <Section title={jobSectionTitle}>
        <dl className="zrv-hr-sc-print__fields">
          <Field
            label={label(TEXT.en.no, TEXT.ar.no)}
            value={valueText(employee?.employeeNo, ar)}
          />
          <Field
            label={label(TEXT.en.titleField, TEXT.ar.titleField)}
            value={
              <SourceValue
                value={employee?.jobTitle}
                other={employee?.jobTitleOther}
                sourceLanguage={form.language}
                language={mode}
              />
            }
          />
          <Field
            label={label(TEXT.en.joined, TEXT.ar.joined)}
            value={dateText(employee?.joiningDate, ar)}
          />
        </dl>
      </Section>

      <Section title={salaryTitle} className="zrv-hr-sc-print__salary-section">
        <dl className="zrv-hr-sc-print__salary">
          {SALARY_ROWS.map(([key, , arabicLabel], index) => (
            <div className="zrv-hr-sc-print__salary-row" key={key}>
              <dt>{label(SALARY_LABELS_EN[index], arabicLabel)}</dt>
              <span className="zrv-hr-sc-print__colon" aria-hidden="true">
                :
              </span>
              <dd>
                {ar ? salaryValue(employee?.[key]) : employee ? salaryValue(employee[key]) : '—'}
              </dd>
            </div>
          ))}
          <div className="zrv-hr-sc-print__salary-row zrv-hr-sc-print__total">
            <dt>{label(TEXT.en.total, TEXT.ar.total)}</dt>
            <span className="zrv-hr-sc-print__colon" aria-hidden="true">
              :
            </span>
            <dd>{employee ? salaryValue(employee.totalSalary) : '—'}</dd>
          </div>
        </dl>
      </Section>

      <p className="zrv-hr-sc-print__declaration">
        <LegalText english={TEXT.en.notes[0]} arabic={TEXT.ar.notes[0]} language={mode} />
      </p>
      <div className="zrv-hr-sc-print__signature">
        <span className="zrv-hr-sc-print__signature-rule" aria-hidden="true" />
        <strong>{signerName}</strong>
        <span>{signerPosition}</span>
      </div>
      <p className="zrv-hr-sc-print__validity">
        <LegalText english={TEXT.en.notes[1]} arabic={TEXT.ar.notes[1]} language={mode} />
      </p>

      <footer className="zrv-hr-sc-print__footer" dir="ltr">
        <div className="zrv-hr-sc-print__footer-en">
          {FOOTER_EN.map((line) => (
            <span key={line}>{line}</span>
          ))}
        </div>
        <span className="zrv-hr-sc-print__footer-rule" aria-hidden="true" />
        <div className="zrv-hr-sc-print__footer-ar" lang="ar" dir="rtl">
          {FOOTER_AR.map((line) => (
            <span key={line}>{line}</span>
          ))}
        </div>
      </footer>
    </article>
  )
}

export default function SalaryCertificatePrintSheet({
  form,
  record = null,
  employee,
  approver,
  language,
}) {
  const selectedLanguage = language || form.language
  const pageLanguages =
    selectedLanguage === 'bi' ? ['en', 'ar'] : [selectedLanguage === 'ar' ? 'ar' : 'en']

  return pageLanguages.map((pageLanguage, pageIndex) => (
    <Sheet
      key={pageLanguage}
      form={form}
      record={record}
      employee={employee}
      approver={approver}
      language={pageLanguage}
      pageBreakAfter={pageIndex < pageLanguages.length - 1}
    />
  ))
}
