import { memo, useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import usePermissions from '@/features/access/usePermissions.js'
import { Feedback, ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useAdminAction, useResource } from '@/features/security-administration/useAdminData.js'
import ContentSkeleton from '@/components/feedback/ContentSkeleton.jsx'
import { RecruitmentHeader } from '@/features/hr/recruitment/shared/components/RecruitmentShell.jsx'
import { SURVEY_PATHS } from '../shared/employeeServicesPaths.js'
import '@/styles/hr-survey-form.css'
import { ANSWERS, DEMOGRAPHICS, surveyService } from './surveyService.js'

// The legacy "Zamil Employee Survey Form" (pmform_codebase/views/survey.php and
// survey_arabic.php), with the 33-statement questionnaire of the owner document
// "Survey questions.docx" (served by GET /survey/meta). Laid out on common
// employee-survey guidance: short pages (one section, 3-6 statements), one
// labelled scale in a fixed order on every statement, large tap targets that wrap on phones, a simple progress count and
// optional free text kept out of the way. Anonymous: no employee identity is
// sent or stored.
const BREADCRUMB = Object.freeze(['Human resources', 'Employee services'])
const REMARK_MAX = 500
const DEMOGRAPHIC_FIELDS = Object.freeze(['age', 'jobLevel', 'department', 'experience'])
const BLANK_DEMOGRAPHICS = Object.freeze({ age: '', jobLevel: '', department: '', experience: '' })

const TEXT = Object.freeze({
  en: {
    title: 'Employee survey',
    about: 'About you',
    aboutHint:
      'This survey is anonymous. Your name and employee number are not recorded; only the four answers below are stored with your response.',
    sectionHint: 'How far do you agree with each statement?',
    age: 'Age',
    jobLevel: 'Job level',
    department: 'Department',
    experience: 'Years of experience',
    choose: 'Select your department',
    answers: ['Strongly agree', 'Agree', 'Disagree', 'Strongly disagree'],
    addRemark: 'Add a remark',
    remark: 'Remark (optional)',
    progress: (done, total) => `${done} of ${total} answered`,
    step: (index, total) => `Step ${index} of ${total}`,
    back: 'Back',
    next: 'Next',
    submit: 'Submit survey',
    sending: 'Submitting…',
    required: 'Please choose an answer.',
    requiredField: 'Required.',
    incomplete: (count) =>
      `${count} ${count === 1 ? 'item still needs' : 'items still need'} an answer on this page.`,
    thanks: 'Thank you for your feedback',
    thanksBody:
      'Your survey has been submitted anonymously. Your answers help improve our workplace.',
    another: 'Submit another response',
    report: 'Survey report',
    language: 'Form language',
    sections: 'Survey sections',
  },
  ar: {
    title: 'استمارة استبيان موظفي الزامل',
    about: 'معلومات عنك',
    aboutHint:
      'هذا الاستبيان مجهول الهوية. لا يتم تسجيل اسمك أو رقمك الوظيفي؛ يتم حفظ الإجابات الأربع أدناه فقط مع ردك.',
    sectionHint: 'ما مدى موافقتك على كل عبارة؟',
    age: 'السن',
    jobLevel: 'المستوى الوظيفي',
    department: 'القسم',
    experience: 'سنوات الخبرة',
    choose: 'اختر القسم',
    // The document's Arabic scale labels (the stored answer is always the English value).
    answers: ['أوافق بشدة', 'أوافق', 'لا أوافق', 'لا أوافق بشدة'],
    addRemark: 'إضافة ملاحظة',
    remark: 'أدخل الملاحظة (اختياري)',
    progress: (done, total) => `تمت الإجابة على ${done} من ${total}`,
    step: (index, total) => `الخطوة ${index} من ${total}`,
    back: 'السابق',
    next: 'التالي',
    submit: 'إرسال الاستبيان',
    sending: 'جارٍ الإرسال…',
    required: 'يرجى اختيار إجابة.',
    requiredField: 'مطلوب.',
    incomplete: (count) => `لا يزال هناك ${count} بحاجة إلى إجابة في هذه الصفحة.`,
    thanks: 'شكراً لملاحظاتك',
    thanksBody: 'تم إرسال الاستبيان دون الكشف عن هويتك. تساعد إجاباتك في تحسين بيئة العمل.',
    another: 'إرسال استبيان آخر',
    report: 'تقرير الاستبيان',
    language: 'لغة النموذج',
    sections: 'أقسام الاستبيان',
  },
})

export default function SurveyFormPage() {
  const meta = useResource('hr-survey-form-meta', (signal) => surveyService.meta({ signal }))
  if (meta.status === 'ready') return <SurveyForm key={meta.resourceKey} meta={meta.data} />
  return (
    <div className="zrv-hr zrv-svy">
      <RecruitmentHeader title={TEXT.en.title} breadcrumb={BREADCRUMB} />
      <section className="zrv-svy-panel">
        {meta.status === 'loading' ? (
          <ContentSkeleton variant="form" label="Loading Employee survey" pageChrome={false} />
        ) : (
          <ResourceState resource={meta} label="survey form" empty="No survey questions.">
            {() => null}
          </ResourceState>
        )}
      </section>
    </div>
  )
}

function SurveyForm({ meta }) {
  const canViewReport = usePermissions().has('HR.SURVEY_REPORTS:VIEW')
  const [language, setLanguage] = useState('en')
  const [step, setStep] = useState(0)
  const [demographics, setDemographics] = useState(BLANK_DEMOGRAPHICS)
  const [answers, setAnswers] = useState({})
  const [remarks, setRemarks] = useState({})
  // Pages whose missing answers are highlighted (after Next or Submit was tried there).
  const [checked, setChecked] = useState(() => new Set())
  const [done, setDone] = useState(false)
  const action = useAdminAction()
  const t = TEXT[language]
  const dir = language === 'ar' ? 'rtl' : 'ltr'

  const questions = useMemo(
    () => meta.sections.flatMap((section) => section.questions),
    [meta.sections],
  )
  // Question number by key: a Map lookup per statement instead of indexOf over every question.
  const questionNumber = useMemo(
    () => new Map(questions.map((question, index) => [question.key, index + 1])),
    [questions],
  )
  // Stable answer/remark setters, so a keystroke in one remark re-renders only that statement.
  const answerQuestion = useCallback(
    (key, answer) => setAnswers((current) => ({ ...current, [key]: answer })),
    [],
  )
  const remarkQuestion = useCallback(
    (key, value) => setRemarks((current) => ({ ...current, [key]: value })),
    [],
  )
  const pageCount = meta.sections.length + 1
  // Page 0 is About you; page n is section n - 1.
  const missingOf = (index) =>
    index === 0
      ? DEMOGRAPHIC_FIELDS.filter((field) => !demographics[field])
      : meta.sections[index - 1].questions
          .filter((question) => !answers[question.key])
          .map((question) => question.key)
  const complete = Array.from({ length: pageCount }, (_, index) => !missingOf(index).length)
  const total = questions.length + DEMOGRAPHIC_FIELDS.length
  const answered =
    questions.filter((question) => answers[question.key]).length +
    DEMOGRAPHIC_FIELDS.length -
    missingOf(0).length

  const focusFirstMissing = (index) =>
    requestAnimationFrame(() => {
      const first = missingOf(index)[0]
      const target = document.querySelector(
        index === 0 ? `[data-svy-field="${first}"]` : `[data-svy-question="${first}"]`,
      )
      target?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      target?.querySelector('input, select')?.focus({ preventScroll: true })
    })

  const open = (index) => {
    setStep(index)
    requestAnimationFrame(() =>
      document.getElementById('svy-page')?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
    )
  }

  const next = () => {
    if (missingOf(step).length) {
      setChecked((current) => new Set(current).add(step))
      focusFirstMissing(step)
      return
    }
    open(step + 1)
  }

  const submit = async () => {
    if (action.pending) return
    const first = complete.findIndex((value) => !value)
    if (first !== -1) {
      setChecked((current) => new Set(current).add(first))
      setStep(first)
      focusFirstMissing(first)
      return
    }
    const outcome = await action.run(
      () => surveyService.submit({ language, demographics, answers, remarks }),
      {
        success: {
          title: 'Submitted',
          message: 'Employee survey response submitted.',
        },
      },
    )
    if (outcome.status === 'success') {
      setDone(true)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }

  const reset = () => {
    setDemographics(BLANK_DEMOGRAPHICS)
    setAnswers({})
    setRemarks({})
    setChecked(new Set())
    setStep(0)
    setDone(false)
    action.setFeedback(null)
  }

  const languageSwitch = (
    <div className="zrv-svy-lang" role="group" aria-label={TEXT.en.language}>
      {[
        ['en', 'English'],
        ['ar', 'العربية'],
      ].map(([code, label]) => (
        <button
          key={code}
          type="button"
          lang={code}
          aria-pressed={language === code}
          onClick={() => setLanguage(code)}
        >
          {label}
        </button>
      ))}
    </div>
  )

  if (done) {
    return (
      <div className="zrv-hr zrv-svy">
        <RecruitmentHeader
          title={t.title}
          breadcrumb={BREADCRUMB}
          rightContent={<div className="zrv-svy-actions">{languageSwitch}</div>}
        />
        <section className="zrv-svy-panel zrv-svy-done" lang={language} dir={dir} role="status">
          <span className="zrv-svy-done__icon" aria-hidden="true">
            <OrvexaIcon name="check" size={26} />
          </span>
          <h2>{t.thanks}</h2>
          <p>{t.thanksBody}</p>
          <button type="button" className="btn-secondary zrv-hr-btn zrv-svy-btn" onClick={reset}>
            <OrvexaIcon name="rotate-ccw" size={15} />
            {t.another}
          </button>
        </section>
      </div>
    )
  }

  const showErrors = checked.has(step)
  const missingHere = missingOf(step).length
  const section = step > 0 ? meta.sections[step - 1] : null
  const percent = Math.round((answered / total) * 100)

  return (
    <div className="zrv-hr zrv-svy" aria-busy={action.pending || undefined}>
      <RecruitmentHeader
        title={t.title}
        breadcrumb={BREADCRUMB}
        rightContent={
          <div className="zrv-svy-actions">
            {languageSwitch}
            <button
              type="button"
              className="btn-primary zrv-hr-btn zrv-svy-btn"
              onClick={submit}
              disabled={action.pending}
            >
              <OrvexaIcon name="send" size={15} />
              {action.pending ? t.sending : t.submit}
            </button>
            {canViewReport && (
              <Link className="btn-secondary zrv-hr-btn zrv-svy-btn" to={SURVEY_PATHS.report}>
                <OrvexaIcon name="chart-column" size={15} />
                {TEXT.en.report}
              </Link>
            )}
          </div>
        }
      />
      <Feedback feedback={action.feedback} onDismiss={() => action.setFeedback(null)} />

      <div className="zrv-svy-progress" lang={language} dir={dir}>
        <div
          className="zrv-svy-progress__bar"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={answered}
          aria-label={t.progress(answered, total)}
        >
          <i style={{ width: `${percent}%` }} />
        </div>
        <span>
          {t.progress(answered, total)} · {percent}%
        </span>
      </div>

      <nav className="zrv-svy-steps" aria-label={t.sections} lang={language} dir={dir}>
        <ol>
          {[
            { key: 'about', name: t.about },
            ...meta.sections.map((item) => ({
              key: item.key,
              name: item[language] || item.en,
            })),
          ].map((item, index) => {
            const state = complete[index]
              ? 'done'
              : checked.has(index) && index !== step
                ? 'bad'
                : 'open'
            return (
              <li key={item.key}>
                <button
                  type="button"
                  className={`zrv-svy-step zrv-svy-is-${state}`}
                  aria-current={index === step ? 'step' : undefined}
                  onClick={() => open(index)}
                >
                  <span className="zrv-svy-step__n" aria-hidden="true">
                    {complete[index] ? <OrvexaIcon name="check" size={12} /> : index + 1}
                  </span>
                  <span className="zrv-svy-step__t">{item.name}</span>
                </button>
              </li>
            )
          })}
        </ol>
      </nav>

      <section
        id="svy-page"
        className="zrv-svy-panel"
        lang={language}
        dir={dir}
        aria-labelledby="svy-page-title"
      >
        <header className="zrv-svy-panel__head">
          <div>
            <span className="zrv-svy-eyebrow">{t.step(step + 1, pageCount)}</span>
            <h2 id="svy-page-title">{section ? section[language] || section.en : t.about}</h2>
            <p>{section ? t.sectionHint : t.aboutHint}</p>
          </div>
          {section && <ScaleLegend labels={t.answers} />}
        </header>

        {section ? (
          <ol className="zrv-svy-questions">
            {section.questions.map((question) => (
              <Statement
                key={question.key}
                number={questionNumber.get(question.key)}
                text={question[language] || question.en}
                questionKey={question.key}
                value={answers[question.key]}
                remark={remarks[question.key] ?? ''}
                bad={showErrors && !answers[question.key]}
                t={t}
                onAnswer={answerQuestion}
                onRemark={remarkQuestion}
              />
            ))}
          </ol>
        ) : (
          <About
            t={t}
            values={demographics}
            showErrors={showErrors}
            onChange={(field, value) =>
              setDemographics((current) => ({ ...current, [field]: value }))
            }
          />
        )}

        <footer className="zrv-svy-panel__foot">
          <button
            type="button"
            className="btn-secondary zrv-hr-btn zrv-svy-btn"
            onClick={() => open(step - 1)}
            disabled={step === 0}
          >
            <OrvexaIcon name={dir === 'rtl' ? 'arrow-right' : 'arrow-left'} size={15} />
            {t.back}
          </button>
          {showErrors && missingHere > 0 ? (
            <p className="zrv-svy-missing" role="alert">
              {t.incomplete(missingHere)}
            </p>
          ) : (
            <span className="zrv-svy-foot__count">{t.step(step + 1, pageCount)}</span>
          )}
          {step < pageCount - 1 ? (
            <button type="button" className="btn-primary zrv-hr-btn zrv-svy-btn" onClick={next}>
              {t.next}
              <OrvexaIcon name={dir === 'rtl' ? 'arrow-left' : 'arrow-right'} size={15} />
            </button>
          ) : (
            <button
              type="button"
              className="btn-primary zrv-hr-btn zrv-svy-btn"
              onClick={submit}
              disabled={action.pending}
            >
              <OrvexaIcon name="send" size={15} />
              {action.pending ? t.sending : t.submit}
            </button>
          )}
        </footer>
      </section>
    </div>
  )
}

function ScaleLegend({ labels }) {
  return (
    <ul className="zrv-svy-legend" aria-hidden="true">
      {labels.map((label, at) => (
        <li key={label}>
          <i className={`zrv-svy-tone-${at}`} />
          {label}
        </li>
      ))}
    </ul>
  )
}

// One demographic question as tappable chips (department, with 13 values, is a select).
function About({ t, values, showErrors, onChange }) {
  return (
    <div className="zrv-svy-about">
      {DEMOGRAPHIC_FIELDS.map((field) => {
        const bad = showErrors && !values[field]
        const labelId = `svy-${field}-label`
        return (
          <div
            key={field}
            className={`zrv-svy-field${bad ? ' zrv-svy-is-bad' : ''}`}
            data-svy-field={field}
          >
            <span id={labelId} className="zrv-svy-field__label">
              {t[field]} <b aria-hidden="true">*</b>
            </span>
            {field === 'department' ? (
              <select
                className="zrv-svy-select"
                aria-labelledby={labelId}
                aria-invalid={bad || undefined}
                required
                value={values[field]}
                onChange={(event) => onChange(field, event.target.value)}
              >
                <option value="">{t.choose}</option>
                {DEMOGRAPHICS[field].map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            ) : (
              <div
                className="zrv-svy-chips"
                role="radiogroup"
                aria-labelledby={labelId}
                aria-invalid={bad || undefined}
              >
                {DEMOGRAPHICS[field].map((value) => (
                  <label
                    key={value}
                    className={`zrv-svy-chip${values[field] === value ? ' zrv-svy-is-on' : ''}`}
                  >
                    <input
                      type="radio"
                      name={`svy-${field}`}
                      value={value}
                      checked={values[field] === value}
                      onChange={() => onChange(field, value)}
                    />
                    <span>{value}</span>
                  </label>
                ))}
              </div>
            )}
            {bad && <small className="zrv-auth-field-error">{t.requiredField}</small>}
          </div>
        )
      })}
    </div>
  )
}

// Memoized with stable onAnswer(key, answer) / onRemark(key, value) callbacks.
const Statement = memo(function Statement({
  number,
  text,
  questionKey,
  value,
  remark,
  bad,
  t,
  onAnswer,
  onRemark,
}) {
  const [remarkOpen, setRemarkOpen] = useState(Boolean(remark))
  const textId = `svy-q-${questionKey}`
  return (
    <li
      className={`zrv-svy-q${bad ? ' zrv-svy-is-bad' : ''}${value ? ' zrv-svy-is-answered' : ''}`}
      data-svy-question={questionKey}
    >
      <p id={textId} className="zrv-svy-q__text">
        <span className="zrv-svy-q__n">{number}</span>
        <span>{text}</span>
      </p>
      <div
        className="zrv-svy-scale"
        role="radiogroup"
        aria-labelledby={textId}
        aria-invalid={bad || undefined}
      >
        {ANSWERS.map((answer, at) => (
          <label
            key={answer}
            className={`zrv-svy-opt zrv-svy-tone-${at}${value === answer ? ' zrv-svy-is-on' : ''}`}
          >
            <input
              type="radio"
              name={`svy-${questionKey}`}
              value={answer}
              checked={value === answer}
              onChange={() => onAnswer(questionKey, answer)}
            />
            <span>{t.answers[at]}</span>
          </label>
        ))}
      </div>
      <div className="zrv-svy-q__foot">
        {bad && <small className="zrv-auth-field-error">{t.required}</small>}
        {remarkOpen ? (
          <input
            className="zrv-svy-remark"
            aria-label={`${t.remark}: ${text}`}
            placeholder={t.remark}
            maxLength={REMARK_MAX}
            value={remark}
            onChange={(event) => onRemark(questionKey, event.target.value)}
          />
        ) : (
          <button
            type="button"
            className="zrv-svy-link"
            onClick={() => setRemarkOpen(true)}
            aria-label={`${t.addRemark}: ${text}`}
          >
            <OrvexaIcon name="message-square-plus" size={14} />
            {t.addRemark}
          </button>
        )}
      </div>
    </li>
  )
})
