import { arDate, enDate } from '@/features/hr/recruitment/shared/hrFormat.js'
import { SALARY_ROWS } from './salaryCertificateRows.js'

const TEXT = Object.freeze({
  en: Object.freeze({
    eyebrow: 'Zamil Plastic',
    title: 'Salary Certificate',
    draft: 'Draft',
    currency: 'SAR',
    employee: 'Employee name',
    no: 'Employee no.',
    nationality: 'Nationality',
    id: 'ID / passport no.',
    jobTitle: 'Job title',
    joined: 'Joining date',
    division: 'Division',
    salary: 'Salary details',
    total: 'Total salary',
    to: 'To',
    date: 'Date',
    ref: 'Ref. no.',
    approver: 'Approved by',
    position: 'Position',
    notes: Object.freeze([
      'This certificate is issued upon his request, without any legal liability on the company or its affiliate.',
      'This certificate is valid for one month from the issue date and any alteration or changes will cancel it.',
    ]),
    status: (value) => `Status: ${value}`,
    notSaved: 'Not saved yet',
  }),
  ar: Object.freeze({
    eyebrow: 'زامل للبلاستيك',
    title: 'شهادة راتب',
    draft: 'مسودة',
    currency: 'ريال',
    employee: 'اسم الموظف',
    no: 'رقم الموظف',
    nationality: 'الجنسية',
    id: 'رقم الهوية',
    jobTitle: 'المسمى الوظيفي',
    joined: 'تاريخ التعيين',
    division: 'القسم',
    salary: 'تفاصيل الراتب',
    total: 'إجمالي الراتب',
    to: 'إلى',
    date: 'التاريخ',
    ref: 'الرقم',
    approver: 'اسم الموافق',
    position: 'المسمى الوظيفي',
    notes: Object.freeze([
      'تم إصدار هذه الشهادة بناءً على طلبه، دون أي مسؤولية قانونية على الشركة أو الشركات التابعة لها.',
      'هذه الشهادة صالحة لمدة شهر واحد من تاريخ الإصدار، وأي تعديل يلغيها.',
    ]),
    status: (value) => `الحالة: ${value}`,
    notSaved: 'لم يُحفظ بعد',
  }),
})

const money = (value) =>
  value == null ? '—' : new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value)

function label(language, english, arabic) {
  if (language === 'ar') return arabic
  if (language === 'bi') return `${english} / ${arabic}`
  return english
}

function SourceValue({ value, other = '', sourceLanguage, language }) {
  const english = sourceLanguage === 'ar' ? other : value
  const arabic = sourceLanguage === 'ar' ? value : other
  const primary = language === 'ar' ? arabic || english : english || arabic

  if (language === 'bi' && english && arabic && english !== arabic) {
    return (
      <span className="zrv-hr-sc-bilingual-value">
        <span>{english}</span>
        <small lang="ar" dir="rtl">
          {arabic}
        </small>
      </span>
    )
  }

  return primary || value || other || '—'
}

// The drawer can show English, bilingual, or Arabic labels and values. Saved
// records remain in their source language; bilingual mode uses English hints
// only where the Arabic lookup supplied them.
export default function SalaryCertificatePreview({
  form,
  record,
  employee,
  approver,
  language = form.language,
}) {
  const mode = language === 'bi' ? 'bi' : language === 'ar' ? 'ar' : 'en'
  const ar = mode === 'ar'
  const text = ar ? TEXT.ar : TEXT.en
  const currency =
    mode === 'ar'
      ? TEXT.ar.currency
      : mode === 'bi'
        ? `${TEXT.en.currency} / ${TEXT.ar.currency}`
        : TEXT.en.currency
  const position =
    approver?.position ||
    (form.approvalName === record?.approvalName ? record?.approvalPosition : '')
  const displayDate = (value) => (value ? (ar ? arDate(value) : enDate(value)) : '—')

  return (
    <article className="zrv-hr-esf-preview" aria-label="Salary certificate preview">
      <div
        className="zrv-hr-esf-paper zrv-hr-sc-paper"
        dir={ar ? 'rtl' : 'ltr'}
        lang={ar ? 'ar' : 'en'}
      >
        <header className="zrv-hr-esf-preview__head">
          <div>
            <span className="zrv-hr-esf-preview__eyebrow">{text.eyebrow}</span>
            <h2>{label(mode, TEXT.en.title, TEXT.ar.title)}</h2>
          </div>
          <span className="zrv-hr-esf-preview__ref">
            {record?.refNo || (ar ? TEXT.ar.draft : TEXT.en.draft)}
          </span>
        </header>

        <dl className="zrv-hr-esf-preview__grid">
          <div className="zrv-hr-is-wide">
            <dt>{label(mode, TEXT.en.employee, TEXT.ar.employee)}</dt>
            <dd>
              <SourceValue
                value={employee?.name}
                other={employee?.nameOther}
                sourceLanguage={form.language}
                language={mode}
              />
            </dd>
          </div>
          <div>
            <dt>{label(mode, TEXT.en.no, TEXT.ar.no)}</dt>
            <dd>{employee?.employeeNo || '—'}</dd>
          </div>
          <div>
            <dt>{label(mode, TEXT.en.nationality, TEXT.ar.nationality)}</dt>
            <dd>
              <SourceValue
                value={employee?.nationality}
                sourceLanguage={form.language}
                language={mode}
              />
            </dd>
          </div>
          <div>
            <dt>{label(mode, TEXT.en.id, TEXT.ar.id)}</dt>
            <dd dir="ltr">{employee?.nationalIdentifier || '—'}</dd>
          </div>
          <div>
            <dt>{label(mode, TEXT.en.jobTitle, TEXT.ar.jobTitle)}</dt>
            <dd>
              <SourceValue
                value={employee?.jobTitle}
                other={employee?.jobTitleOther}
                sourceLanguage={form.language}
                language={mode}
              />
            </dd>
          </div>
          <div>
            <dt>{label(mode, TEXT.en.joined, TEXT.ar.joined)}</dt>
            <dd dir="ltr">{displayDate(employee?.joiningDate)}</dd>
          </div>
          <div>
            <dt>{label(mode, TEXT.en.division, TEXT.ar.division)}</dt>
            <dd>
              <SourceValue
                value={employee?.division}
                sourceLanguage={form.language}
                language={mode}
              />
            </dd>
          </div>
        </dl>

        <section className="zrv-hr-sc-preview__salary">
          <span>{label(mode, TEXT.en.salary, TEXT.ar.salary)}</span>
          <dl>
            {SALARY_ROWS.map(([key, en, arabic]) => (
              <div key={key}>
                <dt>{label(mode, en, arabic)}</dt>
                <dd>{employee ? money(employee[key]) : '—'}</dd>
              </div>
            ))}
            <div className="zrv-hr-sc-preview__total">
              <dt>{label(mode, TEXT.en.total, TEXT.ar.total)}</dt>
              <dd>{employee ? `${money(employee.totalSalary)} ${currency}` : '—'}</dd>
            </div>
          </dl>
        </section>

        <dl className="zrv-hr-esf-preview__grid zrv-hr-sc-preview__foot">
          <div className="zrv-hr-is-wide">
            <dt>{label(mode, TEXT.en.to, TEXT.ar.to)}</dt>
            <dd>
              <SourceValue
                value={form.toEmpName.trim()}
                sourceLanguage={form.language}
                language={mode}
              />
            </dd>
          </div>
          <div>
            <dt>{label(mode, TEXT.en.date, TEXT.ar.date)}</dt>
            <dd dir="ltr">{displayDate(form.certDate)}</dd>
          </div>
          <div>
            <dt>{label(mode, TEXT.en.ref, TEXT.ar.ref)}</dt>
            <dd>{record?.refNo || '—'}</dd>
          </div>
          <div className="zrv-hr-is-wide">
            <dt>{label(mode, TEXT.en.approver, TEXT.ar.approver)}</dt>
            <dd>
              <SourceValue
                value={form.approvalName}
                sourceLanguage={form.language}
                language={mode}
              />
              {position ? ` · ${position}` : ''}
            </dd>
          </div>
        </dl>

        <ul className="zrv-hr-sc-preview__notes">
          {TEXT.en.notes.map((note, index) => (
            <li key={note}>
              {mode === 'ar' ? TEXT.ar.notes[index] : note}
              {mode === 'bi' && (
                <small lang="ar" dir="rtl">
                  {TEXT.ar.notes[index]}
                </small>
              )}
            </li>
          ))}
        </ul>

        <footer>
          {record?.status
            ? (ar ? TEXT.ar.status : TEXT.en.status)(record.status)
            : ar
              ? TEXT.ar.notSaved
              : TEXT.en.notSaved}
        </footer>
      </div>
    </article>
  )
}
