import { Chips } from '../shared/QtInputs.jsx'
import { STAGES, answerKey, checklistProgress, questionsOf } from './checklists.js'
import { ANSWER_FIELDS, ANSWER_LABEL } from './validationModel.js'

const TONE = Object.freeze({ N: 'hold' })

// The checklist of one stage for the chosen equipment. Answers are counted, not scored:
// for some questions "Yes" is the bad answer.
export function ChecklistPanel({ name, field, form, onChange }) {
  const stage = ANSWER_FIELDS[name]
  if (!form.equipment)
    return (
      <p className="zrv-admin-hint">
        Choose the validation equipment in the Request step to open the {field.label}.
      </p>
    )
  const key = answerKey(stage, form.equipment)
  const given = form[name][key] ?? {}
  const { done, total } = checklistProgress(form[name], stage, form.equipment)
  const options = STAGES[stage].answers.map((value) => ({
    value,
    label: ANSWER_LABEL[value],
    tone: TONE[value],
  }))
  const answer = (index, value) => {
    const next = { ...given, [index]: value }
    if (!value) delete next[index]
    onChange(name, { ...form[name], [key]: next })
  }
  return (
    <section className="zrv-qt-checklist" aria-label={`${stage} ${form.equipment} checklist`}>
      <header>
        <h3>{form.equipment} checklist</h3>
        <span role="status">
          {done} of {total} answered
        </span>
      </header>
      <ol>
        {questionsOf(stage, form.equipment).map((question, index) => (
          <li key={index}>
            <span className="zrv-qt-checklist__n" aria-hidden="true">
              {index + 1}
            </span>
            <p>{question}</p>
            <Chips
              hideLabel
              label={`${index + 1}. ${question}`}
              options={options}
              value={given[index] ?? ''}
              onChange={(value) => answer(index, value)}
            />
          </li>
        ))}
      </ol>
    </section>
  )
}
