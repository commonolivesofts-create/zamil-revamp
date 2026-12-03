import { useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { Feedback, ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useAdminAction, useResource } from '@/features/security-administration/useAdminData.js'
import '@/styles/hr-recruitment.css'
import '@/styles/hr-insight-report.css'
import '@/styles/hr-survey-report.css'
import { ANSWERS, DEMOGRAPHICS, surveyService } from './surveyService.js'

// The legacy "Zamil Employee Survey Form" (pmform_codebase/views/survey.php and
// survey_arabic.php): four demographic questions, then 29 statements in eight
// sections, each answered on a four-point scale with an optional remark. The
// response is anonymous: no employee identity is sent or stored.
const BREADCRUMB = Object.freeze(['Human resources', 'Employee services'])
const TONES = Object.freeze(['zrv-hr-sv-sa', 'zrv-hr-sv-a', 'zrv-hr-sv-d', 'zrv-hr-sv-sd'])
const REMARK_MAX = 500

const TEXT = Object.freeze({
  en: {
    title: 'Employee survey',
    intro:
      'Your answers are anonymous: your name and employee number are not recorded. Answer every statement; remarks are optional.',
    about: 'About you',
    age: 'Age',
    jobLevel: 'Job level',
    department: 'Department',
    experience: 'Years of experience',
    choose: 'Select',
    answers: ['Strongly agree', 'Agree', 'Disagree', 'Strongly disagree'],
    remark: 'Remark (optional)',
    sections: 'Sections',
    answered: (done, total) => `${done} of ${total} answered`,
    submit: 'Submit survey',
    sending: 'Submitting…',
    missing: (count) =>
      `${count} ${count === 1 ? 'question is' : 'questions are'} not answered yet. They are highlighted.`,
    required: 'Choose an answer.',
    requiredField: 'Required.',
    thanks: 'Thank you',
    thanksBody: 'Your survey has been submitted. Your answers help improve our workplace.',
    another: 'Submit another response',
    language: 'Form language',
  },
  ar: {
    title: 'استمارة استبيان موظفي الزامل',
    intro:
      'إجاباتك مجهولة الهوية: لا يتم تسجيل اسمك أو رقمك الوظيفي. أجب على جميع العبارات؛ الملاحظات اختيارية.',
    about: 'معلومات عنك',
    age: 'السن',
    jobLevel: 'المستوى الوظيفي',
    department: 'القسم',
    experience: 'سنوات الخبرة',
    choose: 'اختر',
    answers: ['موافق بشدة', 'موافق', 'غير موافق', 'غير موافق بشدة'],
    remark: 'أدخل الملاحظة (اختياري)',
    sections: 'المحاور',
    answered: (done, total) => `تمت الإجابة على ${done} من ${total}`,
    submit: 'إرسال',
    sending: 'جارٍ الإرسال…',
    missing: (count) => `لم تتم الإجابة على ${count} من الأسئلة بعد. تم تمييزها.`,
    required: 'اختر إجابة.',
    requiredField: 'مطلوب.',
    thanks: 'شكراً لك',
    thanksBody: 'تم إرسال الاستبيان بنجاح. تساعد إجاباتك في تحسين بيئة العمل.',
    another: 'إرسال استبيان آخر',
    language: 'لغة النموذج',
  },
})

const DEMOGRAPHIC_FIELDS = Object.freeze(['age', 'jobLevel', 'department', 'experience'])
const BLANK_DEMOGRAPHICS = Object.freeze({ age: '', jobLevel: '', department: '', experience: '' })

export default function SurveyFormPage() {
  const [language, setLanguage] = useState('en')
  const meta = useResource('hr-survey-form-meta', (signal) => surveyService.meta({ signal }))
  const t = TEXT[language]
  const dir = language === 'ar' ? 'rtl' : 'ltr'

  return (
    <div className="zrv-hr zrv-hr--survey zrv-hr--compact zrv-ir">
      <header className="zrv-ir-head">
        <div className="zrv-ir-head__title">
          <nav aria-label="Breadcrumb">
            <ol className="zrv-ir-crumb">
              {BREADCRUMB.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ol>
          </nav>
          <h1 className="zrv-hr-title" lang={language} dir={dir}>
            {t.title}
          </h1>
        </div>
        <div className="zrv-ir-head__actions">
          <div className="zrv-hr-svf-lang" role="radiogroup" aria-label={TEXT.en.language}>
            {[
              ['en', 'English'],
              ['ar', 'العربية'],
            ].map(([code, label]) => (
              <button
                key={code}
                type="button"
                role="radio"
                aria-checked={language === code}
                className={`zrv-ir-btn${language === code ? ' zrv-ir-btn--primary' : ''}`}
                lang={code}
                onClick={() => setLanguage(code)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </header>
      {meta.status === 'ready' ? (
        <SurveyForm key={meta.resourceKey} meta={meta.data} language={language} />
      ) : (
        <section className="zrv-ir-card zrv-hr-sv-pad">
          <ResourceState resource={meta} label="survey form" empty="No survey questions.">
            {() => null}
          </ResourceState>
        </section>
      )}
    </div>
  )
}

function SurveyForm({ meta, language }) {
  const t = TEXT[language]
  const dir = language === 'ar' ? 'rtl' : 'ltr'
  const [demographics, setDemographics] = useState(BLANK_DEMOGRAPHICS)
  const [answers, setAnswers] = useState({})
  const [remarks, setRemarks] = useState({})
  const [checked, setChecked] = useState(false)
  const [done, setDone] = useState(false)
  const action = useAdminAction()

  const questions = meta.sections.flatMap((section) => section.questions)
  const answered = questions.filter((question) => answers[question.key]).length
  const missingDemographics = DEMOGRAPHIC_FIELDS.filter((field) => !demographics[field])
  const missingQuestions = questions.filter((question) => !answers[question.key])
  const missing = missingDemographics.length + missingQuestions.length

  const reset = () => {
    setDemographics(BLANK_DEMOGRAPHICS)
    setAnswers({})
    setRemarks({})
    setChecked(false)
    setDone(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const submit = async (event) => {
    event.preventDefault()
    if (action.pending) return
    setChecked(true)
    if (missing) {
      const first = missingDemographics.length
        ? `svf-${missingDemographics[0]}`
        : `svf-q-${missingQuestions[0].key}`
      const target = document.getElementById(first)
      target?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      target?.focus({ preventScroll: true })
      return
    }
    const outcome = await action.run(() =>
      surveyService.submit({ language, demographics, answers, remarks }),
    )
    if (outcome.status === 'success') {
      setDone(true)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }

  if (done) {
    return (
      <section className="zrv-ir-card zrv-hr-svf-done" lang={language} dir={dir} role="status">
        <span className="zrv-hr-svf-done__icon" aria-hidden="true">
          <OrvexaIcon name="check" size={28} />
        </span>
        <h2>{t.thanks}</h2>
        <p>{t.thanksBody}</p>
        <button type="button" className="zrv-ir-btn" onClick={reset}>
          <OrvexaIcon name="rotate-ccw" size={15} />
          {t.another}
        </button>
      </section>
    )
  }

  const progress = questions.length ? answered / questions.length : 0

  return (
    <form className="zrv-hr-svf" lang={language} dir={dir} onSubmit={submit} noValidate>
      <div className="zrv-hr-svf__main">
        <p className="zrv-ir-card zrv-hr-svf-intro">
          <OrvexaIcon name="shield-check" size={18} />
          <span>{t.intro}</span>
        </p>

        <section className="zrv-ir-card zrv-hr-svf-card" aria-labelledby="svf-about">
          <h2 id="svf-about" className="zrv-hr-svf-card__title">
            {t.about}
          </h2>
          <div className="zrv-hr-svf-demo">
            {DEMOGRAPHIC_FIELDS.map((field) => {
              const bad = checked && !demographics[field]
              return (
                <label key={field} className="zrv-ir-field" htmlFor={`svf-${field}`}>
                  <span>
                    {t[field]} <b aria-hidden="true">*</b>
                  </span>
                  <select
                    id={`svf-${field}`}
                    required
                    aria-invalid={bad || undefined}
                    aria-describedby={bad ? `svf-${field}-error` : undefined}
                    value={demographics[field]}
                    onChange={(event) =>
                      setDemographics((current) => ({ ...current, [field]: event.target.value }))
                    }
                  >
                    <option value="">{t.choose}</option>
                    {DEMOGRAPHICS[field].map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </select>
                  {bad && (
                    <small id={`svf-${field}-error`} className="zrv-auth-field-error">
                      {t.requiredField}
                    </small>
                  )}
                </label>
              )
            })}
          </div>
        </section>

        {meta.sections.map((section) => (
          <section
            key={section.key}
            id={`svf-section-${section.key}`}
            className="zrv-ir-card zrv-hr-svf-card"
            aria-labelledby={`svf-section-${section.key}-title`}
          >
            <h2 id={`svf-section-${section.key}-title`} className="zrv-hr-svf-card__title">
              {section[language]}
            </h2>
            <ol className="zrv-hr-svf-questions">
              {section.questions.map((question) => {
                const number = questions.indexOf(question) + 1
                const bad = checked && !answers[question.key]
                return (
                  <li
                    key={question.key}
                    className={`zrv-hr-svf-q${bad ? ' zrv-hr-is-bad' : ''}${answers[question.key] ? ' zrv-hr-is-on' : ''}`}
                  >
                    <p id={`svf-q-${question.key}-text`} className="zrv-hr-svf-q__text">
                      <span className="zrv-hr-svf-q__no">{number}</span>
                      {question[language]}
                    </p>
                    <div
                      id={`svf-q-${question.key}`}
                      className="zrv-hr-svf-scale"
                      role="radiogroup"
                      tabIndex={-1}
                      aria-labelledby={`svf-q-${question.key}-text`}
                      aria-invalid={bad || undefined}
                      aria-describedby={bad ? `svf-q-${question.key}-error` : undefined}
                    >
                      {ANSWERS.map((answer, at) => (
                        <label
                          key={answer}
                          className={`zrv-hr-svf-opt${answers[question.key] === answer ? ' zrv-hr-is-on' : ''}`}
                        >
                          <input
                            type="radio"
                            name={`svf-${question.key}`}
                            value={answer}
                            checked={answers[question.key] === answer}
                            onChange={() =>
                              setAnswers((current) => ({ ...current, [question.key]: answer }))
                            }
                          />
                          <i className={TONES[at]} aria-hidden="true" />
                          <span>{t.answers[at]}</span>
                        </label>
                      ))}
                    </div>
                    {bad && (
                      <small id={`svf-q-${question.key}-error`} className="zrv-auth-field-error">
                        {t.required}
                      </small>
                    )}
                    <input
                      className="zrv-hr-svf-remark"
                      aria-label={`${t.remark}: ${question[language]}`}
                      placeholder={t.remark}
                      maxLength={REMARK_MAX}
                      value={remarks[question.key] ?? ''}
                      onChange={(event) =>
                        setRemarks((current) => ({
                          ...current,
                          [question.key]: event.target.value,
                        }))
                      }
                    />
                  </li>
                )
              })}
            </ol>
          </section>
        ))}
      </div>

      <aside className="zrv-hr-svf__side">
        <div className="zrv-ir-card zrv-hr-svf-card">
          <div
            className="zrv-hr-svf-meter"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={questions.length}
            aria-valuenow={answered}
            aria-label={t.answered(answered, questions.length)}
          >
            <i style={{ transform: `scaleX(${progress})` }} />
          </div>
          <p className="zrv-hr-svf-count">{t.answered(answered, questions.length)}</p>
          <nav aria-label={t.sections}>
            <h2 className="zrv-hr-svf-card__title">{t.sections}</h2>
            <ul className="zrv-hr-svf-nav">
              {meta.sections.map((section) => {
                const count = section.questions.filter((item) => answers[item.key]).length
                const complete = count === section.questions.length
                return (
                  <li key={section.key}>
                    <a
                      href={`#svf-section-${section.key}`}
                      onClick={(event) => {
                        event.preventDefault()
                        document
                          .getElementById(`svf-section-${section.key}`)
                          ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                      }}
                    >
                      <span>{section[language]}</span>
                      <b className={complete ? 'zrv-hr-is-on' : undefined}>
                        {complete ? (
                          <OrvexaIcon name="check" size={13} />
                        ) : (
                          `${count}/${section.questions.length}`
                        )}
                      </b>
                    </a>
                  </li>
                )
              })}
            </ul>
          </nav>
          {checked && missing > 0 && (
            <p className="zrv-hr-svf-missing" role="alert">
              {t.missing(missing)}
            </p>
          )}
          <Feedback feedback={action.feedback} />
          <button
            type="submit"
            className="zrv-ir-btn zrv-ir-btn--primary zrv-hr-svf-submit"
            disabled={action.pending}
          >
            <OrvexaIcon name="send" size={15} />
            {action.pending ? t.sending : t.submit}
          </button>
        </div>
      </aside>
    </form>
  )
}
