import { enDate, arDate } from '@/features/hr/recruitment/shared/hrFormat.js'
import { REASONS } from './warningLetterService.js'

const v = (value) => String(value ?? '').trim() || '—'
const dateText = (value, arabic = false) => (arabic ? arDate(value) : enDate(value)) || '—'

const FOOTER_EN = [
  'C. C. 1/1000',
  'C. R. 2050009176',
  'Paid up Capital 20,000,000.00',
  'P.O. Box 1748 - Al-Khobar 31952',
  'Head Office: Kingdom of Saudi Arabia',
  'Dammam 2nd Industrial City',
  'Tel: +966 92 000 3679',
  'Fax: +966 13 812 1477',
  'www.zamilplastic.com',
]

const FOOTER_AR = [
  'الغرفة التجارية ١/١٠٠٠',
  'السجل التجاري ٢٠٥٠٠٠٩١٧٦',
  'رأس المال المدفوع ٢٠,٠٠٠,٠٠٠.٠٠',
  'ص.ب ١٧٤٨ - الخبر ٣١٩٥٢',
  'المكتب الرئيسي: المملكة العربية السعودية',
  'الدمام المدينة الصناعية الثانية',
  'هاتف: +966 92 000 3679',
  'فاكس: +966 13 812 1477',
  'www.zamilplastic.com',
]

const LABELS = Object.freeze({
  en: {
    title: 'Warning Letter',
    ref: 'Ref. No.',
    date: 'Date',
    warningNo: 'Warning No.',
    written: 'Written',
    employee: 'Employee Information',
    name: 'Employee Name',
    job: 'Job Title',
    number: 'Employee No.',
    policy:
      'Due to not following company rules and regulations, this warning letter is issued as per the policy for the reason(s) ticked below:',
    reasons: 'Reason(s)',
    noReason: 'No reason selected',
    action: 'Action',
    others: 'Others',
    letters: 'Letter Details',
    warningLetter: 'Warning Letter',
    otherLetter: 'Others',
    noted: 'Noted By',
    prepared: 'Prepared By',
    approved: 'Approved By (Admin Manager)',
    acknowledgement: 'Acknowledgement',
    receivedName: 'Name',
    receivedOn: 'Received On',
    signature: 'Signature',
  },
  ar: {
    title: 'إنذار خطي',
    ref: 'رقم المرجع',
    date: 'التاريخ',
    warningNo: 'رقم الإنذار',
    written: 'إنذار كتابي',
    employee: 'بيانات الموظف',
    name: 'اسم الموظف',
    job: 'الوظيفة',
    number: 'الرقم الوظيفي',
    policy:
      'نظراً لعدم الالتزام بقوانين وأنظمة الشركة، تم إصدار هذا الإنذار حسب السياسة للأسباب الموضحة أدناه:',
    reasons: 'الأسباب',
    noReason: 'لم يتم اختيار سبب',
    action: 'الإجراء',
    others: 'أخرى',
    letters: 'تفاصيل الإنذار',
    warningLetter: 'إنذار كتابي',
    otherLetter: 'أخرى',
    noted: 'ملاحظة',
    prepared: 'إعداد',
    approved: 'اعتماد (مدير الإدارة)',
    acknowledgement: 'الإقرار بالاستلام',
    receivedName: 'الاسم',
    receivedOn: 'تاريخ الاستلام',
    signature: 'التوقيع',
  },
})

function Section({ title, children }) {
  return (
    <section className="zrv-hr-wl-print__section">
      <h2>{title}</h2>
      {children}
    </section>
  )
}

function Check({ checked }) {
  return (
    <span className="zrv-hr-wl-print__check" aria-label={checked ? 'Selected' : 'Not selected'}>
      {checked ? '✓' : ''}
    </span>
  )
}

function TextPair({ en, ar, mode }) {
  if (mode === 'en') return <p>{v(en)}</p>
  if (mode === 'ar')
    return (
      <p lang="ar" dir="rtl">
        {v(ar)}
      </p>
    )
  return (
    <div className="zrv-hr-wl-print__text-pair">
      <p>{v(en)}</p>
      <p lang="ar" dir="rtl">
        {v(ar)}
      </p>
    </div>
  )
}

function SignatureLine({ label, arabicLabel, mode }) {
  return (
    <div className="zrv-hr-wl-print__signature-line">
      {mode !== 'ar' && <span>{label}</span>}
      <i />
      {mode !== 'en' && (
        <span lang="ar" dir="rtl">
          {arabicLabel}
        </span>
      )}
    </div>
  )
}

export default function WarningLetterPrintSheet({
  form,
  record = null,
  employee,
  warningNo,
  language = 'bi',
}) {
  const pageLanguages = language === 'en' ? ['en'] : language === 'ar' ? ['ar'] : ['bi']
  const person = employee || form.employee || record?.employee || {}
  const letters = [
    {
      key: 'warningLetter',
      checked: form.warningLetter,
      comment: form.warningComment,
      en: LABELS.en.warningLetter,
      ar: LABELS.ar.warningLetter,
    },
    {
      key: 'otherLetter',
      checked: form.otherLetter,
      comment: form.otherComment,
      en: LABELS.en.otherLetter,
      ar: LABELS.ar.otherLetter,
    },
  ]

  return pageLanguages.map((mode, pageIndex) => {
    const text = mode === 'ar' ? LABELS.ar : LABELS.en

    return (
      <div
        key={mode}
        className={`zrv-hr-wl-print is-${mode}${pageIndex < pageLanguages.length - 1 ? ' has-page-break' : ''}`}
        lang={mode === 'ar' ? 'ar' : 'en'}
        dir={mode === 'ar' ? 'rtl' : 'ltr'}
      >
        <header className="zrv-hr-wl-print__letterhead">
          <div className="zrv-hr-wl-print__company-en">Zamil Plastic Industries Co.</div>
          <img
            className="zrv-hr-wl-print__logo"
            src="/zamil-logo.png"
            width="398"
            height="157"
            alt="Zamil Plastics"
          />
          <div className="zrv-hr-wl-print__company-ar" lang="ar" dir="rtl">
            شركة الزامل للصناعات البلاستيكية المحدودة
          </div>
        </header>
        <div className="zrv-hr-wl-print__rule" />
        <div className="zrv-hr-wl-print__title-row">
          {mode !== 'ar' && <h1>{LABELS.en.title}</h1>}
          {mode !== 'en' && (
            <h1 lang="ar" dir="rtl">
              {LABELS.ar.title}
            </h1>
          )}
        </div>

        <div className="zrv-hr-wl-print__metadata">
          {mode !== 'ar' && (
            <div className="zrv-hr-wl-print__meta-en" lang="en">
              <span>
                <b>{LABELS.en.ref}:</b> {v(record?.referenceNo)}
              </span>
              <span>
                <b>{LABELS.en.date}:</b> {dateText(form.warDate)}
              </span>
              <span>
                <b>{LABELS.en.warningNo}:</b> {v(warningNo || record?.warningNo)}
              </span>
              <span>
                <Check checked={form.warningLetter} /> {LABELS.en.written}
              </span>
            </div>
          )}
          {mode !== 'en' && (
            <div className="zrv-hr-wl-print__meta-ar" lang="ar" dir="rtl">
              <span>
                <b>{LABELS.ar.ref}:</b> {v(record?.referenceNo)}
              </span>
              <span>
                <b>{LABELS.ar.date}:</b> {dateText(form.warDate, true)}
              </span>
              <span>
                <b>{LABELS.ar.warningNo}:</b> {v(warningNo || record?.warningNo)}
              </span>
              <span>
                <Check checked={form.warningLetter} /> {LABELS.ar.written}
              </span>
            </div>
          )}
        </div>

        <Section title={text.employee}>
          <dl className="zrv-hr-wl-print__employee">
            <div>
              {mode !== 'ar' && <dt>{LABELS.en.name}</dt>}
              {mode !== 'ar' && <dd>{v(person.name)}</dd>}
              {mode === 'ar' && (
                <dd lang="ar" dir="rtl">
                  {v(person.name)}
                </dd>
              )}
              {mode === 'bi' && (
                <dd lang="ar" dir="rtl">
                  {v(person.name)}
                </dd>
              )}
              {mode !== 'en' && (
                <dt lang="ar" dir="rtl">
                  {LABELS.ar.name}
                </dt>
              )}
            </div>
            <div>
              {mode !== 'ar' && <dt>{LABELS.en.job}</dt>}
              {mode !== 'ar' && <dd>{v(person.position)}</dd>}
              {mode === 'ar' && (
                <dd lang="ar" dir="rtl">
                  {v(person.position)}
                </dd>
              )}
              {mode === 'bi' && (
                <dd lang="ar" dir="rtl">
                  {v(person.position)}
                </dd>
              )}
              {mode !== 'en' && (
                <dt lang="ar" dir="rtl">
                  {LABELS.ar.job}
                </dt>
              )}
            </div>
            <div>
              {mode !== 'ar' && <dt>{LABELS.en.number}</dt>}
              {mode !== 'ar' && <dd>{v(person.employeeNo)}</dd>}
              {mode === 'ar' && (
                <dd lang="ar" dir="rtl">
                  {v(person.employeeNo)}
                </dd>
              )}
              {mode === 'bi' && (
                <dd lang="ar" dir="rtl">
                  {v(person.employeeNo)}
                </dd>
              )}
              {mode !== 'en' && (
                <dt lang="ar" dir="rtl">
                  {LABELS.ar.number}
                </dt>
              )}
            </div>
          </dl>
        </Section>

        <Section title={text.reasons}>
          {mode !== 'ar' && <p className="zrv-hr-wl-print__policy">{LABELS.en.policy}</p>}
          {mode !== 'en' && (
            <p className="zrv-hr-wl-print__policy is-arabic" lang="ar" dir="rtl">
              {LABELS.ar.policy}
            </p>
          )}
          <ul className="zrv-hr-wl-print__reasons">
            {REASONS.map((reason) => (
              <li key={reason.key}>
                {mode !== 'ar' && <Check checked={form[reason.key]} />}
                {mode !== 'ar' && <span>{reason.en}</span>}
                {mode !== 'en' && (
                  <span className="is-arabic" lang="ar" dir="rtl">
                    {reason.ar}
                  </span>
                )}
                {mode !== 'en' && <Check checked={form[reason.key]} />}
              </li>
            ))}
          </ul>
          <div className="zrv-hr-wl-print__text-fields">
            <div>
              <b>{text.action}:</b>
              <TextPair en={form.actionText} ar={form.actionTextAr} mode={mode} />
            </div>
            <div>
              <b>{text.others}:</b>
              <TextPair en={form.othersText} ar={form.othersTextAr} mode={mode} />
            </div>
          </div>
        </Section>

        <Section title={text.letters}>
          <ul className="zrv-hr-wl-print__letters">
            {letters.map((item) => (
              <li key={item.key}>
                {mode !== 'ar' && <Check checked={item.checked} />}
                {mode !== 'ar' && <b>{item.en}</b>}
                {mode !== 'en' && (
                  <b className="is-arabic" lang="ar" dir="rtl">
                    {item.ar}
                  </b>
                )}
                {mode !== 'en' && <Check checked={item.checked} />}
                {item.comment && <span className="zrv-hr-wl-print__comment">{item.comment}</span>}
              </li>
            ))}
          </ul>
        </Section>

        <div className="zrv-hr-wl-print__signatures">
          <SignatureLine label={LABELS.en.noted} arabicLabel={LABELS.ar.noted} mode={mode} />
          <SignatureLine label={LABELS.en.prepared} arabicLabel={LABELS.ar.prepared} mode={mode} />
          <SignatureLine label={LABELS.en.approved} arabicLabel={LABELS.ar.approved} mode={mode} />
        </div>

        <Section
          title={
            mode === 'bi' ? (
              <>
                <span>{LABELS.en.acknowledgement}</span>
                <span lang="ar" dir="rtl">
                  {LABELS.ar.acknowledgement}
                </span>
              </>
            ) : (
              text.acknowledgement
            )
          }
        >
          <div className="zrv-hr-wl-print__acknowledgement">
            <SignatureLine
              label={LABELS.en.receivedName}
              arabicLabel={LABELS.ar.receivedName}
              mode={mode}
            />
            <SignatureLine
              label={LABELS.en.receivedOn}
              arabicLabel={LABELS.ar.receivedOn}
              mode={mode}
            />
            <SignatureLine
              label={LABELS.en.signature}
              arabicLabel={LABELS.ar.signature}
              mode={mode}
            />
          </div>
        </Section>

        <footer className="zrv-hr-wl-print__footer">
          <img
            className="zrv-hr-wl-print__footer-logo"
            src="/zamil-logo.png"
            alt="Zamil Plastics"
          />
          <div className="zrv-hr-wl-print__footer-en">
            {FOOTER_EN.map((line) => (
              <span key={line}>{line}</span>
            ))}
          </div>
          <span className="zrv-hr-wl-print__footer-rule" aria-hidden="true" />
          <div className="zrv-hr-wl-print__footer-ar" lang="ar" dir="rtl">
            {FOOTER_AR.map((line) => (
              <span key={line}>{line}</span>
            ))}
          </div>
        </footer>
      </div>
    )
  })
}
