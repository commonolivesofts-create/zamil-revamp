// Trainer workspace: the theory test of each session (questions with 2–6 choices and the correct
// answer), its pass marks and practical part, and publishing, in the HR module's frame. The API
// decides what may still change (draft, submissions, released results).
import { useId, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import {
  ConfirmDialog,
  Feedback,
  ResourceState,
} from '@/features/security-administration/components/AdminUi.jsx'
import { useAdminAction, useResource } from '@/features/security-administration/useAdminData.js'
import { HrField } from '@/features/hr/recruitment/shared/components/RecruitmentInputs.jsx'
import { DetailFacts } from '@/features/hr/recruitment/shared/components/ReportDrawer.jsx'
import ThPage from '../components/ThPage.jsx'
import { plural } from '../thFormat.js'
import { TH_PATHS } from '../trainingHubPaths.js'
import { trainingHubService } from '../trainingHubService.js'
import SessionStrip from './delivery/SessionStrip.jsx'
import { SessionSummary, StatusPill, ThCard, ThState } from './delivery/deliveryKit.jsx'

const LETTERS = 'ABCDEF'
const MIN_CHOICES = 2
const MAX_CHOICES = 6
const EMPTY_CHOICES = Object.freeze(['', '', '', ''])

/** The session card's status for the exam workflow. */
function examStatus(s) {
  if (s.resultsReleased) return { label: 'Results released', tone: 'ok' }
  if (s.examStatus === 'PUBLISHED') return { label: 'Published', tone: 'ok' }
  if (s.examStatus === 'DRAFT') return { label: 'Draft', tone: 'warn' }
  return { label: 'No exam yet', tone: 'muted' }
}

export default function ThExamsPage() {
  return (
    <ThPage
      title="Exam builder"
      subtitle="Build the theory test for each session you train, set pass marks and publish it."
    >
      <ExamsBody />
    </ThPage>
  )
}

function ExamsBody() {
  const [params, setParams] = useSearchParams()
  const list = useResource('training-hub:trainer-sessions', (signal) =>
    trainingHubService.trainerSessions(signal),
  )
  return (
    <ResourceState
      resource={list}
      label="your training sessions"
      loadingVariant="list"
      isEmpty={() => false}
    >
      {(sessions) => {
        if (!sessions.length)
          return (
            <ThState icon="list-checks" title="No sessions to build exams for">
              Sessions assigned to you as trainer appear here, ready for their theory test.
            </ThState>
          )
        const wanted = Number(params.get('session'))
        const selected = sessions.some((s) => s.id === wanted)
          ? wanted
          : (sessions.find((s) => !s.resultsReleased)?.id ?? sessions[0].id)
        const session = sessions.find((s) => s.id === selected)
        return (
          <>
            <SessionStrip
              sessions={sessions}
              selected={selected}
              onSelect={(id) => setParams({ session: String(id) }, { replace: true })}
              status={examStatus}
            />
            <Builder key={selected} session={session} onChanged={list.reload} />
          </>
        )
      }}
    </ResourceState>
  )
}

function Builder({ session, onChanged }) {
  const sessionId = session.id
  const exam = useResource(`training-hub:exam:${sessionId}`, (signal) =>
    trainingHubService.exam(sessionId, signal),
  )
  const action = useAdminAction()
  const [confirm, setConfirm] = useState(null)

  const run = async (operation, success, after) => {
    const outcome = await action.run(operation, { success })
    if (outcome.status === 'success') after?.()
    if (outcome.status === 'success' || outcome.status === 'unknown') {
      exam.reload()
      onChanged()
    }
    return outcome
  }

  return (
    <div className="th-ds-work">
      <SessionSummary
        session={session}
        learners={session.learners}
        aside={
          <Link
            className="btn-secondary zrv-hr-btn"
            to={`${TH_PATHS.attendance}?session=${encodeURIComponent(sessionId)}`}
          >
            <OrvexaIcon name="clipboard-check" size={16} /> Attendance
          </Link>
        }
      />
      <Feedback
        feedback={confirm ? null : action.feedback}
        onDismiss={() => action.setFeedback(null)}
      />
      <ResourceState
        resource={exam}
        label="session exam"
        loadingVariant="split"
        isEmpty={() => false}
      >
        {(e) =>
          e ? (
            <div className="th-ds-split">
              <div className="th-ds-main">
                <Questions
                  exam={e}
                  pending={action.pending}
                  onRemove={(question, index) => setConfirm({ kind: 'remove', question, index })}
                />
                {e.status === 'DRAFT' && !e.released && (
                  <QuestionForm sessionId={sessionId} onAdded={exam.reload} />
                )}
              </div>
              <aside className="th-ds-aside" aria-label="Exam status and pass marks">
                <ExamStatusCard
                  exam={e}
                  pending={action.pending}
                  onPublish={() => setConfirm({ kind: 'publish' })}
                  onDraft={() =>
                    run(
                      () => trainingHubService.publishExam(sessionId, false),
                      'Exam moved back to draft.',
                    )
                  }
                />
                {/* Keyed by the saved values: the form starts again from the server copy. */}
                <PassMarks
                  key={`${e.passTheory}:${e.passPractical}:${e.hasPractical}`}
                  exam={e}
                  pending={action.pending}
                  onSave={(body) =>
                    run(() => trainingHubService.updateExam(sessionId, body), 'Pass marks saved.')
                  }
                />
              </aside>
            </div>
          ) : (
            <ThState
              icon="file-plus"
              title="No exam for this session yet"
              action={
                <button
                  type="button"
                  className="btn-primary zrv-hr-btn"
                  disabled={action.pending}
                  onClick={() =>
                    run(() => trainingHubService.createExam(sessionId, {}), 'Exam created.')
                  }
                >
                  <OrvexaIcon name="plus" size={16} />{' '}
                  {action.pending ? 'Creating…' : 'Create exam'}
                </button>
              }
            >
              Create the theory test, add its questions and publish it for the learners who
              attended. Pass marks start from the defaults in Training setup.
            </ThState>
          )
        }
      </ResourceState>

      {confirm?.kind === 'publish' && (
        <ConfirmDialog
          title="Publish this exam?"
          description="Learners who attended are notified and can take the test in Assessments. You can move it back to draft until the first learner submits."
          confirmLabel="Publish exam"
          pending={action.pending}
          feedback={action.feedback}
          onConfirm={() =>
            run(
              () => trainingHubService.publishExam(sessionId, true),
              (r) =>
                r?.status === 'PUBLISHED'
                  ? 'Exam published · learners who attended are notified.'
                  : 'Exam moved back to draft.',
              () => setConfirm(null),
            )
          }
          onClose={() => setConfirm(null)}
        />
      )}
      {confirm?.kind === 'remove' && (
        <ConfirmDialog
          danger
          title={`Remove question ${confirm.index + 1}?`}
          description={confirm.question.text}
          confirmLabel="Remove question"
          pending={action.pending}
          feedback={action.feedback}
          onConfirm={() =>
            run(
              () => trainingHubService.deleteQuestion(sessionId, confirm.question.id),
              'Question removed.',
              () => setConfirm(null),
            )
          }
          onClose={() => setConfirm(null)}
        />
      )}
    </div>
  )
}

function Questions({ exam: e, pending, onRemove }) {
  const draft = e.status === 'DRAFT' && !e.released
  return (
    <ThCard
      title="Questions"
      count={plural(e.questions.length, 'question')}
      hint={
        draft
          ? 'Review each question and its correct answer before publishing.'
          : 'Questions are read-only while the exam is published.'
      }
      icon="list-checks"
    >
      {e.questions.length ? (
        <ol className="th-ds-questions">
          {e.questions.map((q, i) => (
            <li key={q.id} className="th-ds-question">
              <div className="th-ds-question__head">
                <span className="th-ds-question__n" aria-hidden="true">
                  Q{i + 1}
                </span>
                <p>
                  <span className="zrv-hr-sr">Question {i + 1}: </span>
                  {q.text}
                </p>
                {draft && (
                  <button
                    type="button"
                    className="th-ds-icon-btn th-ds-icon-btn--danger"
                    disabled={pending}
                    aria-label={`Remove question ${i + 1}`}
                    title="Remove question"
                    onClick={() => onRemove(q, i)}
                  >
                    <OrvexaIcon name="trash-2" size={16} />
                  </button>
                )}
              </div>
              <ul className="th-ds-question__choices">
                {q.choices.map((choice, j) => {
                  const correct = j === q.correctIndex
                  return (
                    <li key={j} className={correct ? 'is-correct' : undefined}>
                      <span className="th-ds-question__letter" aria-hidden="true">
                        {LETTERS[j]}
                      </span>
                      <span className="th-ds-question__text">{choice}</span>
                      {correct && <StatusPill tone="ok">Correct answer</StatusPill>}
                    </li>
                  )
                })}
              </ul>
            </li>
          ))}
        </ol>
      ) : (
        <ThState icon="message-circle-question" title="No questions yet">
          {draft
            ? 'Add the first question with the form below. Each question needs 2 to 6 choices and one correct answer.'
            : 'This exam has no questions.'}
        </ThState>
      )}
    </ThCard>
  )
}

function ExamStatusCard({ exam: e, pending, onPublish, onDraft }) {
  const draft = e.status === 'DRAFT' && !e.released
  const pill = e.released ? (
    <StatusPill tone="ok">Results released</StatusPill>
  ) : draft ? (
    <StatusPill tone="warn">Draft</StatusPill>
  ) : (
    <StatusPill tone="ok">Published</StatusPill>
  )
  return (
    <ThCard title="Exam status" icon="send" actions={pill}>
      <DetailFacts
        facts={[
          ['Questions', String(e.questions.length)],
          ['Submissions', String(e.submissions)],
          ['Theory pass', `${e.passTheory}%`],
          ['Practical', e.hasPractical ? `Pass ≥ ${e.passPractical}/10` : 'Not used'],
        ]}
      />
      <p className="th-ds-text">
        {e.released
          ? 'Results have been released and this exam is closed.'
          : draft
            ? 'Learners who attended can take the test once it is published.'
            : e.submissions
              ? `${plural(e.submissions, 'learner')} submitted. Questions can no longer change.`
              : 'Learners who attended can take the test now. Move it back to draft to change questions.'}
      </p>
      {!e.released && (
        <div className="th-ds-actions">
          {draft ? (
            <button
              type="button"
              className="btn-primary zrv-hr-btn"
              disabled={pending || !e.questions.length}
              title={e.questions.length ? undefined : 'Add questions first'}
              onClick={onPublish}
            >
              <OrvexaIcon name="send" size={16} /> Publish exam
            </button>
          ) : (
            e.submissions === 0 && (
              <button
                type="button"
                className="btn-secondary zrv-hr-btn"
                disabled={pending}
                onClick={onDraft}
              >
                <OrvexaIcon name="undo-2" size={16} /> Back to draft
              </button>
            )
          )}
        </div>
      )}
    </ThCard>
  )
}

const wholeIn = (value, max) => /^\d{1,3}$/.test(value) && Number(value) <= max

function PassMarks({ exam: e, pending, onSave }) {
  const uid = useId()
  const saved = {
    passTheory: String(e.passTheory),
    passPractical: String(e.passPractical),
    hasPractical: Boolean(e.hasPractical),
  }
  const [form, setForm] = useState(saved)
  const dirty =
    form.passTheory !== saved.passTheory ||
    form.passPractical !== saved.passPractical ||
    form.hasPractical !== saved.hasPractical
  const errors = {
    passTheory: wholeIn(form.passTheory, 100) ? '' : 'Enter a whole number from 0 to 100.',
    passPractical:
      !form.hasPractical || wholeIn(form.passPractical, 10)
        ? ''
        : 'Enter a whole number from 0 to 10.',
  }
  const invalid = Boolean(errors.passTheory || errors.passPractical)
  // The practical part cannot be switched once learners have started a published exam.
  const practicalFixed = e.released || (e.status === 'PUBLISHED' && e.submissions > 0)

  const save = (event) => {
    event.preventDefault()
    if (invalid) return
    onSave({
      passTheory: Number(form.passTheory),
      passPractical: Number(form.hasPractical ? form.passPractical : saved.passPractical),
      hasPractical: form.hasPractical,
    })
  }

  return (
    <ThCard title="Pass marks" hint="The minimum scores a learner needs to pass." icon="target">
      <form className="th-ds-form" onSubmit={save} noValidate>
        <div className="zrv-hr-grid zrv-hr-is-2">
          <HrField id={`${uid}-theory`} label="Theory pass (%)" error={errors.passTheory}>
            <input
              id={`${uid}-theory`}
              type="number"
              min={0}
              max={100}
              className="ux-input zrv-hr-input"
              disabled={e.released || pending}
              value={form.passTheory}
              onChange={(x) => setForm({ ...form, passTheory: x.target.value })}
            />
          </HrField>
          <HrField
            id={`${uid}-practical`}
            label="Practical pass (0–10)"
            error={errors.passPractical}
          >
            <input
              id={`${uid}-practical`}
              type="number"
              min={0}
              max={10}
              className="ux-input zrv-hr-input"
              disabled={e.released || pending || !form.hasPractical}
              value={form.passPractical}
              onChange={(x) => setForm({ ...form, passPractical: x.target.value })}
            />
          </HrField>
        </div>
        <label className="th-ds-switch-row">
          <input
            type="checkbox"
            role="switch"
            className="th-ds-switch"
            checked={form.hasPractical}
            disabled={practicalFixed || pending}
            onChange={(x) => setForm({ ...form, hasPractical: x.target.checked })}
          />
          <span>
            <b>Practical part</b>
            <small>
              {practicalFixed && !e.released
                ? 'Learners have started, so this can no longer change.'
                : 'The trainer enters a practical score out of 10 for each attendee.'}
            </small>
          </span>
        </label>
        {dirty && !e.released && (
          <div className="th-ds-actions">
            <button
              type="button"
              className="btn-secondary zrv-hr-btn"
              disabled={pending}
              onClick={() => setForm(saved)}
            >
              Discard
            </button>
            <button type="submit" className="btn-primary zrv-hr-btn" disabled={pending || invalid}>
              <OrvexaIcon name="save" size={16} /> {pending ? 'Saving…' : 'Save pass marks'}
            </button>
          </div>
        )}
      </form>
    </ThCard>
  )
}

/** Client checks matching the API's question rules (it stays the authority). */
function questionErrors(text, choices, correct) {
  const filled = choices.map((x) => x.trim()).filter(Boolean)
  const lower = filled.map((x) => x.toLowerCase())
  return {
    text: text.trim().length < 5 ? 'Write a question of at least 5 characters.' : '',
    choices:
      filled.length < MIN_CHOICES
        ? 'Fill in at least two answer choices.'
        : new Set(lower).size !== lower.length
          ? 'Each answer choice must be different.'
          : !choices[correct]?.trim()
            ? 'Mark a filled-in choice as the correct answer.'
            : '',
  }
}

function QuestionForm({ sessionId, onAdded }) {
  const uid = useId()
  const action = useAdminAction()
  const [text, setText] = useState('')
  const [choices, setChoices] = useState(EMPTY_CHOICES)
  const [correct, setCorrect] = useState(0)
  const [tried, setTried] = useState(false)
  const errors = questionErrors(text, choices, correct)
  const shown = tried ? errors : { text: '', choices: '' }

  const removeChoice = (index) => {
    setChoices(choices.filter((_, j) => j !== index))
    setCorrect((cur) => (index === cur ? 0 : index < cur ? cur - 1 : cur))
  }

  const add = async (event) => {
    event.preventDefault()
    setTried(true)
    if (errors.text || errors.choices) return
    const answerChoices = choices.map((x) => x.trim()).filter(Boolean)
    const correctIndex = choices.slice(0, correct).filter((x) => x.trim()).length
    const outcome = await action.run(
      () =>
        trainingHubService.addQuestion(sessionId, {
          text: text.trim(),
          choices: answerChoices,
          correctIndex,
        }),
      { success: 'Question added.' },
    )
    if (outcome.status === 'success') {
      setText('')
      setChoices(EMPTY_CHOICES)
      setCorrect(0)
      setTried(false)
      onAdded()
    }
  }

  return (
    <ThCard
      title="Add a question"
      hint="Write the question, fill in 2 to 6 choices and select the correct answer."
      icon="plus"
    >
      <form className="th-ds-form" onSubmit={add} noValidate>
        <HrField id={`${uid}-text`} label="Question" required error={shown.text} lengthUnit="chars">
          <textarea
            id={`${uid}-text`}
            rows={3}
            className="ux-input zrv-hr-input"
            value={text}
            maxLength={1000}
            aria-required="true"
            onChange={(event) => setText(event.target.value)}
            placeholder="Enter the theory question"
          />
        </HrField>
        <fieldset
          className="th-ds-choices"
          aria-invalid={shown.choices ? true : undefined}
          aria-describedby={shown.choices ? `${uid}-choices-error` : undefined}
        >
          <legend className="zrv-hr-label">Answer choices · select the correct answer</legend>
          {choices.map((choice, i) => (
            <div key={i} className={`th-ds-choice${correct === i ? ' is-correct' : ''}`}>
              <input
                type="radio"
                name={`${uid}-correct`}
                checked={correct === i}
                onChange={() => setCorrect(i)}
                aria-label={`Choice ${LETTERS[i]} is the correct answer`}
              />
              <span className="th-ds-question__letter" aria-hidden="true">
                {LETTERS[i]}
              </span>
              <input
                className="ux-input zrv-hr-input"
                aria-label={`Choice ${LETTERS[i]}`}
                placeholder={`Choice ${LETTERS[i]}`}
                value={choice}
                maxLength={300}
                onChange={(e) => setChoices(choices.map((x, j) => (j === i ? e.target.value : x)))}
              />
              {correct === i && <StatusPill tone="ok">Correct</StatusPill>}
              {choices.length > MIN_CHOICES && (
                <button
                  type="button"
                  className="th-ds-icon-btn"
                  aria-label={`Remove choice ${LETTERS[i]}`}
                  title="Remove choice"
                  onClick={() => removeChoice(i)}
                >
                  <OrvexaIcon name="x" size={15} />
                </button>
              )}
            </div>
          ))}
          {shown.choices && (
            <small id={`${uid}-choices-error`} className="th-ds-error">
              {shown.choices}
            </small>
          )}
        </fieldset>
        <div className="th-ds-actions th-ds-actions--split">
          {choices.length < MAX_CHOICES ? (
            <button
              type="button"
              className="btn-secondary zrv-hr-btn"
              onClick={() => setChoices([...choices, ''])}
            >
              <OrvexaIcon name="plus" size={16} /> Add choice
            </button>
          ) : (
            <span className="th-ds-muted">Six choices is the maximum.</span>
          )}
          <button type="submit" className="btn-primary zrv-hr-btn" disabled={action.pending}>
            <OrvexaIcon name="check" size={16} /> {action.pending ? 'Adding…' : 'Add question'}
          </button>
        </div>
        <Feedback feedback={action.feedback} onDismiss={() => action.setFeedback(null)} />
      </form>
    </ThCard>
  )
}
