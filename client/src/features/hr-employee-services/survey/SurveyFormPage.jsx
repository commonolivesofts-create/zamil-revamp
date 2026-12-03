import { useState } from 'react'
import { useNavigate } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import usePermissions from '@/features/access/usePermissions.js'
import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useAdminAction, useResource } from '@/features/security-administration/useAdminData.js'
import {
  HrField,
  SearchableLookup,
} from '@/features/hr-recruitment/shared/components/RecruitmentInputs.jsx'
import {
  Orbit,
  RecruitmentHeader,
  RecruitmentShell,
  StepHead,
} from '@/features/hr-recruitment/shared/components/RecruitmentShell.jsx'
import { SURVEY_PATHS } from '../employeeServicesPaths.js'
import '@/styles/hr-employee-services.css'
import '@/styles/hr-employee-services-forms.css'
import '@/styles/hr-survey-report.css'
import { ANSWERS, DEMOGRAPHICS, surveyService } from './surveyService.js'

// The legacy "Zamil Employee Survey Form" (pmform_codebase/views/survey.php and
// survey_arabic.php) as a tabbed HR form: "About you" (four demographics), then
// one tab per section with its statements, each answered on a four-point scale
// with an optional remark. The response is anonymous: no employee identity is
// sent or stored.
const BREADCRUMB = Object.freeze(['Human resources', 'Employee services'])
const TONES = Object.freeze(['zrv-hr-sv-sa', 'zrv-hr-sv-a', 'zrv-hr-sv-d', 'zrv-hr-sv-sd'])
const REMARK_MAX = 500

const TEXT = Object.freeze({
  en: {
    title: 'Employee survey',
    about: 'About you',
    aboutHint:
      'Your answers are anonymous: your name and employee number are not recorded. All four fields are required.',
    sectionHint: 'Choose one answer for each statement. Remarks are optional.',
    age: 'Age',
    jobLevel: 'Job level',
    department: 'Department',
    experience: 'Years of experience',
    choose: 'Select',
    answers: ['Strongly agree', 'Agree', 'Disagree', 'Strongly disagree'],
    remark: 'Remark (optional)',
    of: (done, total) => `${done}/${total} answered`,
    submit: 'Submit survey',
    sending: 'Submitting your survey',
    required: 'Choose an answer.',
    requiredField: 'Required.',
    notDone: 'Answer every statement in this tab to continue.',
    side: 'Answer every statement in all tabs, then submit.',
    ready: 'All answered. Ready to submit.',
    anonymous: 'Anonymous survey',
    anonymousBody: 'Only your age band, job level, department and experience are stored.',
    thanks: 'Thank you',
    thanksBody: 'Your survey has been submitted. Your answers help improve our workplace.',
    another: 'Submit another response',
  },
  ar: {
    title: 'استمارة استبيان موظفي الزامل',
    about: 'معلومات عنك',
    aboutHint:
      'إجاباتك مجهولة الهوية: لا يتم تسجيل اسمك أو رقمك الوظيفي. جميع الحقول الأربعة مطلوبة.',
    sectionHint: 'اختر إجابة واحدة لكل عبارة. الملاحظات اختيارية.',
    age: 'السن',
    jobLevel: 'المستوى الوظيفي',
    department: 'القسم',
    experience: 'سنوات الخبرة',
    choose: 'اختر',
    answers: ['موافق بشدة', 'موافق', 'غير موافق', 'غير موافق بشدة'],
    remark: 'أدخل الملاحظة (اختياري)',
    of: (done, total) => `${done}/${total} تمت الإجابة`,
    submit: 'إرسال الاستبيان',
    sending: 'جارٍ إرسال الاستبيان',
    required: 'اختر إجابة.',
    requiredField: 'مطلوب.',
    notDone: 'أجب على جميع العبارات في هذا القسم للمتابعة.',
    side: 'أجب على جميع العبارات في كل الأقسام ثم أرسل.',
    ready: 'تمت الإجابة على الكل. جاهز للإرسال.',
    anonymous: 'استبيان مجهول الهوية',
    anonymousBody: 'يتم حفظ الفئة العمرية والمستوى الوظيفي والقسم وسنوات الخبرة فقط.',
    thanks: 'شكراً لك',
    thanksBody: 'تم إرسال الاستبيان بنجاح. تساعد إجاباتك في تحسين بيئة العمل.',
    another: 'إرسال استبيان آخر',
  },
})

const DEMOGRAPHIC_FIELDS = Object.freeze(['age', 'jobLevel', 'department', 'experience'])
const BLANK_DEMOGRAPHICS = Object.freeze({ age: '', jobLevel: '', department: '', experience: '' })

export default function SurveyFormPage() {
  const meta = useResource('hr-survey-form-meta', (signal) => surveyService.meta({ signal }))
  if (meta.status === 'ready') return <SurveyForm key={meta.resourceKey} meta={meta.data} />
  return (
    <div className="zrv-hr zrv-hr--survey-form zrv-hr--compact">
      <RecruitmentHeader title={TEXT.en.title} breadcrumb={BREADCRUMB} />
      <section className="zrv-admin-panel">
        <ResourceState resource={meta} label="survey form" empty="No survey questions.">
          {() => null}
        </ResourceState>
      </section>
    </div>
  )
}

function SurveyForm({ meta }) {
  const navigate = useNavigate()
  const canViewReport = usePermissions().has('HR.SURVEY_REPORTS:VIEW')
  const [language, setLanguage] = useState('en')
  const [step, setStep] = useState(0)
  const [demographics, setDemographics] = useState(BLANK_DEMOGRAPHICS)
  const [answers, setAnswers] = useState({})
  const [remarks, setRemarks] = useState({})
  // Tabs whose missing answers are shown (after Continue or Submit was tried there).
  const [checked, setChecked] = useState(() => new Set())
  const [focusError, setFocusError] = useState(0)
  const [done, setDone] = useState(false)
  const action = useAdminAction()
  const t = TEXT[language]
  const dir = language === 'ar' ? 'rtl' : 'ltr'

  const questions = meta.sections.flatMap((section) => section.questions)
  const answered = questions.filter((question) => answers[question.key]).length
  // Missing items per tab: tab 0 is About you, tab n is section n - 1.
  const missingOf = (index) =>
    index === 0
      ? DEMOGRAPHIC_FIELDS.filter((field) => !demographics[field])
      : meta.sections[index - 1].questions.filter((question) => !answers[question.key])
  const tabCount = meta.sections.length + 1
  const doneSteps = Array.from({ length: tabCount }, (_, index) => !missingOf(index).length)

  const steps = [
    [t.about, `${DEMOGRAPHIC_FIELDS.length - missingOf(0).length}/${DEMOGRAPHIC_FIELDS.length}`],
    ...meta.sections.map((section, index) => [
      section[language] || section.en,
      t.of(section.questions.length - missingOf(index + 1).length, section.questions.length),
    ]),
  ]

  const reveal = (index) => {
    setChecked((current) => new Set(current).add(index))
    setFocusError((value) => value + 1)
  }

  // Continue (or a later tab) only once this tab is complete.
  const canLeave = () => {
    if (!missingOf(step).length) return true
    reveal(step)
    return false
  }

  const submit = async () => {
    const first = doneSteps.findIndex((complete) => !complete)
    if (first !== -1) {
      setStep(first)
      reveal(first)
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

  const reset = () => {
    setDemographics(BLANK_DEMOGRAPHICS)
    setAnswers({})
    setRemarks({})
    setChecked(new Set())
    setStep(0)
    setDone(false)
    action.setFeedback(null)
  }

  if (done) {
    return (
      <div className="zrv-hr zrv-hr--survey-form zrv-hr--compact">
        <RecruitmentHeader title={t.title} breadcrumb={BREADCRUMB} />
        <section
          className="zrv-admin-panel zrv-hr-svf-done"
          lang={language}
          dir={dir}
          role="status"
        >
          <span className="zrv-hr-svf-done__icon" aria-hidden="true">
            <OrvexaIcon name="check" size={28} />
          </span>
          <h2>{t.thanks}</h2>
          <p>{t.thanksBody}</p>
          <button type="button" className="btn-secondary zrv-hr-btn" onClick={reset}>
            <OrvexaIcon name="rotate-ccw" size={15} />
            {t.another}
          </button>
        </section>
      </div>
    )
  }

  const tools = [
    {
      icon: 'languages',
      label: 'English',
      lang: 'en',
      active: language === 'en',
      onClick: () => setLanguage('en'),
    },
    {
      icon: 'languages',
      label: 'العربية',
      lang: 'ar',
      active: language === 'ar',
      onClick: () => setLanguage('ar'),
    },
    // The report needs HR.SURVEY_REPORTS:VIEW; the form itself is open to everyone.
    ...(canViewReport
      ? [
          {
            icon: 'chart-column',
            label: 'Survey report',
            onClick: () => navigate(SURVEY_PATHS.report),
          },
        ]
      : []),
  ]

  const showErrors = checked.has(step)

  return (
    <RecruitmentShell
      current="survey-form"
      flow={false}
      compact
      approval={false}
      breadcrumb={BREADCRUMB}
      title={t.title}
      tools={tools}
      primary={{ label: t.submit, icon: 'send', onClick: submit }}
      pending={action.pending}
      pendingMessage={t.sending}
      focusError={focusError}
      feedback={action.feedback}
      onDismissFeedback={() => action.setFeedback(null)}
      steps={steps}
      step={step}
      onStep={setStep}
      onContinue={canLeave}
      doneSteps={doneSteps}
      finalLabel={t.submit}
      onFinal={submit}
      side={
        <>
          <Orbit
            done={answered}
            total={questions.length}
            hint={answered === questions.length && doneSteps[0] ? t.ready : t.side}
          />
          <div className="zrv-hr-card zrv-hr-svf-note" lang={language} dir={dir}>
            <OrvexaIcon name="shield-check" size={18} />
            <div>
              <b>{t.anonymous}</b>
              <small>{t.anonymousBody}</small>
            </div>
          </div>
        </>
      }
    >
      <div lang={language} dir={dir}>
        {step === 0 ? (
          <>
            <StepHead title={t.about} desc={t.aboutHint} />
            <div className="zrv-hr-grid zrv-hr-is-4">
              {DEMOGRAPHIC_FIELDS.map((field) => {
                const error = showErrors && !demographics[field] ? t.requiredField : undefined
                return (
                  <HrField key={field} id={`svf-${field}`} label={t[field]} required error={error}>
                    <SearchableLookup
                      id={`svf-${field}`}
                      value={demographics[field]}
                      options={DEMOGRAPHICS[field].map((value) => ({ code: value, name: value }))}
                      onChange={(option) =>
                        setDemographics((current) => ({ ...current, [field]: option.code }))
                      }
                      onClear={() => setDemographics((current) => ({ ...current, [field]: '' }))}
                      placeholder={t.choose}
                      error={error}
                      required
                      maxLength={200}
                    />
                  </HrField>
                )
              })}
            </div>
          </>
        ) : (
          <Section
            section={meta.sections[step - 1]}
            questions={questions}
            language={language}
            answers={answers}
            remarks={remarks}
            showErrors={showErrors}
            onAnswer={(key, answer) => setAnswers((current) => ({ ...current, [key]: answer }))}
            onRemark={(key, value) => setRemarks((current) => ({ ...current, [key]: value }))}
          />
        )}
        {showErrors && missingOf(step).length > 0 && (
          <p className="zrv-hr-svf-missing" role="alert">
            {t.notDone}
          </p>
        )}
      </div>
    </RecruitmentShell>
  )
}

function Section({
  section,
  questions,
  language,
  answers,
  remarks,
  showErrors,
  onAnswer,
  onRemark,
}) {
  const t = TEXT[language]
  return (
    <>
      <StepHead title={section[language] || section.en} desc={t.sectionHint} />
      <ol className="zrv-hr-svf-questions">
        {section.questions.map((question) => {
          const number = questions.indexOf(question) + 1
          const value = answers[question.key]
          const bad = showErrors && !value
          const text = question[language] || question.en
          return (
            <li
              key={question.key}
              className={`zrv-hr-svf-q${bad ? ' zrv-hr-is-bad' : ''}${value ? ' zrv-hr-is-on' : ''}`}
            >
              <p id={`svf-q-${question.key}-text`} className="zrv-hr-svf-q__text">
                <span className="zrv-hr-svf-q__no">{number}</span>
                {text}
              </p>
              <div
                className="zrv-hr-svf-scale"
                role="radiogroup"
                aria-labelledby={`svf-q-${question.key}-text`}
                aria-invalid={bad || undefined}
                aria-describedby={bad ? `svf-q-${question.key}-error` : undefined}
              >
                {ANSWERS.map((answer, at) => (
                  <label
                    key={answer}
                    className={`zrv-hr-svf-opt${value === answer ? ' zrv-hr-is-on' : ''}`}
                  >
                    <input
                      type="radio"
                      name={`svf-${question.key}`}
                      value={answer}
                      checked={value === answer}
                      onChange={() => onAnswer(question.key, answer)}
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
                className="ux-input zrv-hr-input zrv-hr-svf-remark"
                aria-label={`${t.remark}: ${text}`}
                placeholder={t.remark}
                maxLength={REMARK_MAX}
                value={remarks[question.key] ?? ''}
                onChange={(event) => onRemark(question.key, event.target.value)}
              />
            </li>
          )
        })}
      </ol>
    </>
  )
}
