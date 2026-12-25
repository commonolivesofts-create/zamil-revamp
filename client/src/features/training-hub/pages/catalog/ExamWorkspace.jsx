// Taking a theory test in the HR frame: one card per question with HR radio cards, a sticky
// bar with the answered count, and Submit enabled only when every question is answered.
import { useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { ConfirmDialog, Feedback } from '@/features/security-administration/components/AdminUi.jsx'
import { useAdminAction } from '@/features/security-administration/useAdminData.js'
import { RecruitmentHeader } from '@/features/hr/recruitment/shared/components/RecruitmentShell.jsx'
import { RadioCards } from '@/features/hr/recruitment/shared/components/RecruitmentInputs.jsx'
import { useTrainingHub } from '../../TrainingHubContext.js'
import { TH_BREADCRUMB, fmtDateY } from '../../thFormat.js'
import { trainingHubService } from '../../trainingHubService.js'

/**
 * @param {{ assessment: object, onLeave: () => void, onDone: () => void }} props
 */
export default function ExamWorkspace({ assessment: a, onLeave, onDone }) {
  const { reloadMe } = useTrainingHub()
  const action = useAdminAction()
  const [answers, setAnswers] = useState({})
  const [leaving, setLeaving] = useState(false)
  const questions = a.questions ?? []
  const total = questions.length
  const answered = questions.filter((_, i) => answers[i] !== undefined).length
  const complete = total > 0 && answered === total
  const pct = total ? Math.round((answered / total) * 100) : 0

  const leave = () => (answered && !action.pending ? setLeaving(true) : onLeave())
  const jumpToNext = () => {
    const index = questions.findIndex((_, i) => answers[i] === undefined)
    document
      .getElementById(`th-question-${index}`)
      ?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }
  const submit = async () => {
    const outcome = await action.run(
      () =>
        trainingHubService.submitAssessment(a.session.id, {
          answers: questions.map((_, i) => answers[i]),
        }),
      { success: (r) => `Test submitted · theory ${r?.theory ?? 0}%. The practical mark follows.` },
    )
    if (outcome.status === 'success') {
      reloadMe()
      onDone()
    }
  }

  return (
    <div className="zrv-hr zrv-hr--report th-page">
      <RecruitmentHeader
        title={a.session.title}
        subtitle={`${a.session.skillName} · ${fmtDateY(a.session.startDate)}`}
        breadcrumb={[...TH_BREADCRUMB, 'Assessments']}
        rightContent={
          <div className="th-head-actions">
            <button type="button" className="zrv-ir-btn" onClick={leave}>
              <OrvexaIcon name="arrow-left" size={16} />
              Back to assessments
            </button>
          </div>
        }
      />
      <div className="zrv-ir th-hrc th-hrc-exam">
        <div className="th-hrc-exam__brief" role="note">
          <span className="th-hrc-exam__fact">
            <OrvexaIcon name="list-ordered" size={16} />
            <b>{total}</b> questions
          </span>
          <span className="th-hrc-exam__fact">
            <OrvexaIcon name="target" size={16} />
            Pass mark <b>{a.passTheory}%</b>
          </span>
          {a.passPractical != null && (
            <span className="th-hrc-exam__fact">
              <OrvexaIcon name="clipboard-check" size={16} />
              Practical <b>{a.passPractical}/10</b> (marked by the trainer)
            </span>
          )}
          <span className="th-hrc-exam__fact th-hrc-exam__fact--warn">
            <OrvexaIcon name="lock" size={16} />
            One attempt · answers are final once submitted
          </span>
        </div>

        {total ? (
          <fieldset className="th-hrc-exam__list" disabled={action.pending}>
            <legend className="zrv-hr-sr">Questions</legend>
            {questions.map((q, i) => (
              <section
                key={q.id}
                id={`th-question-${i}`}
                className={`zrv-ir-card th-hrc-question${answers[i] !== undefined ? ' th-hrc-is-answered' : ''}`}
              >
                <span className="th-hrc-question__no">
                  Question {i + 1} of {total}
                  {answers[i] !== undefined && (
                    <span className="th-hrc-question__done">
                      <OrvexaIcon name="check" size={13} />
                      Answered
                    </span>
                  )}
                </span>
                <RadioCards
                  name={`th-q-${q.id}`}
                  label={q.text}
                  value={answers[i]}
                  onChange={(value) => setAnswers((cur) => ({ ...cur, [i]: value }))}
                  options={q.choices.map((choice, j) => ({
                    value: j,
                    title: choice,
                    meta: `Option ${String.fromCharCode(65 + j)}`,
                  }))}
                />
              </section>
            ))}
          </fieldset>
        ) : (
          <div className="th-hrc-empty" role="status">
            <span className="th-hrc-empty__icon" aria-hidden="true">
              <OrvexaIcon name="circle-help" size={22} />
            </span>
            <b>This test has no questions yet</b>
            <p>Ask the trainer to publish the questions, then come back to take the test.</p>
          </div>
        )}

        <Feedback feedback={action.feedback} onDismiss={() => action.setFeedback(null)} />

        <div className="th-hrc-exam__bar">
          <div className="th-hrc-exam__progress">
            <span role="status" aria-live="polite">
              <b>
                {answered}/{total}
              </b>{' '}
              answered
            </span>
            <span className="th-hrc-seats__track" aria-hidden="true">
              <i
                className={`th-hrc-seats__fill th-hrc-is-${complete ? 'open' : 'busy'}`}
                style={{ width: `${pct}%` }}
              />
            </span>
          </div>
          {!complete && total > 0 && (
            <button type="button" className="zrv-ir-btn" onClick={jumpToNext}>
              Next unanswered
            </button>
          )}
          <button
            type="button"
            className="zrv-ir-btn zrv-ir-btn--primary"
            disabled={!complete || action.pending}
            onClick={submit}
            title={complete ? undefined : 'Answer every question to submit'}
          >
            {action.pending ? 'Submitting…' : 'Submit test'}
          </button>
        </div>
      </div>

      {leaving && (
        <ConfirmDialog
          danger
          title="Leave the test?"
          description="Your answers are not saved. You can start again later while the test is open."
          confirmLabel="Leave test"
          onClose={() => setLeaving(false)}
          onConfirm={onLeave}
        />
      )}
    </div>
  )
}
