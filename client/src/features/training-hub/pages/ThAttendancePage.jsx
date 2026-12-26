// Trainer workspace: attendance register, then theory/practical results and their release, in the
// HR module's frame (session cards, step track, report tables). The API stays the authority on
// who may mark (`canMark`), what can be locked and when results can be released.
import { useDeferredValue, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import ContentSkeleton from '@/components/feedback/ContentSkeleton.jsx'
import {
  ConfirmDialog,
  Feedback,
  ResourceState,
} from '@/features/security-administration/components/AdminUi.jsx'
import { useAdminAction, useResource } from '@/features/security-administration/useAdminData.js'
import { ReportPager } from '@/features/hr/recruitment/shared/components/ReportPager.jsx'
import ThPage from '../components/ThPage.jsx'
import {
  ATTENDANCE_MARK_LABEL,
  REQUEST_STATUS_LABEL,
  REQUEST_STATUS_TONE,
  fmtDate,
  plural,
  todayIso,
} from '../thFormat.js'
import { TH_PATHS } from '../trainingHubPaths.js'
import { trainingHubService } from '../trainingHubService.js'
import SessionStrip from './delivery/SessionStrip.jsx'
import { useClientPage } from './delivery/paging.js'
import { pickSession } from './delivery/pickSession.js'
import {
  SessionSummary,
  StatTiles,
  StatusPill,
  StepTrack,
  ThCard,
  ThNote,
  ThState,
} from './delivery/deliveryKit.jsx'
import { initialsOf } from './delivery/initials.js'
import { EmptyTableRow } from '@/components/feedback/EmptyState.jsx'

const MARKS = Object.freeze(['PRESENT', 'LATE', 'ABSENT'])
const MARK_TONE = Object.freeze({ PRESENT: 'ok', LATE: 'warn', ABSENT: 'bad' })
const ATTENDEE = new Set(['ATTENDED', 'COMPLETED', 'NOT_PASSED'])
/** AdminUi Badge tones → HR pill tones. */
const PILL_TONE = Object.freeze({ good: 'ok', warn: 'warn', bad: 'bad', neutral: 'muted' })
const SEARCH_FROM = 10

const RequestPill = ({ status }) => (
  <StatusPill tone={PILL_TONE[REQUEST_STATUS_TONE[status]] ?? 'muted'}>
    {REQUEST_STATUS_LABEL[status] ?? status}
  </StatusPill>
)

/** The session card's status for the attendance workflow. */
function sessionStatus(s, today) {
  if (s.resultsReleased) return { label: 'Results released', tone: 'ok' }
  if (s.attendanceLocked)
    return s.examStatus
      ? { label: 'Results to release', tone: 'warn' }
      : { label: 'Completed', tone: 'ok' }
  if (s.startDate <= today) return { label: 'Mark attendance', tone: 'warn' }
  return { label: 'Upcoming', tone: 'muted' }
}

export default function ThAttendancePage() {
  return (
    <ThPage
      title="Attendance & marks"
      subtitle="Mark attendance, enter practical marks and release results for the sessions you train."
    >
      <AttendanceBody />
    </ThPage>
  )
}

function AttendanceBody() {
  const [params, setParams] = useSearchParams()
  const list = useResource('training-hub:trainer-sessions', (signal) =>
    trainingHubService.trainerSessions(signal),
  )
  const today = todayIso()
  return (
    <ResourceState
      resource={list}
      label="your training sessions"
      loadingVariant="list"
      isEmpty={() => false}
    >
      {(rows) => {
        const sessions = rows.filter((s) => s.learners)
        if (!sessions.length)
          return (
            <ThState icon="calendar-check" title="No sessions to mark yet">
              Sessions you train appear here once learners are confirmed on them. You can then mark
              attendance from the first training day.
            </ThState>
          )
        const selected = pickSession(params.get('session'), sessions, today)
        return (
          <>
            <SessionStrip
              sessions={sessions}
              selected={selected}
              onSelect={(id) => setParams({ session: String(id) }, { replace: true })}
              status={(s) => sessionStatus(s, today)}
            />
            {selected && <Roster key={selected} sessionId={selected} onChanged={list.reload} />}
          </>
        )
      }}
    </ResourceState>
  )
}

function Roster({ sessionId, onChanged }) {
  const roster = useResource(`training-hub:roster:${sessionId}`, (signal) =>
    trainingHubService.roster(sessionId, signal),
  )
  const exam = useResource(`training-hub:exam:${sessionId}`, (signal) =>
    trainingHubService.exam(sessionId, signal),
  )
  const refresh = () => {
    roster.reload()
    exam.reload()
    onChanged()
  }
  return (
    <ResourceState resource={roster} label="session roster" loadingVariant="table">
      {(data) => <Workspace sessionId={sessionId} data={data} exam={exam} onRefresh={refresh} />}
    </ResourceState>
  )
}

function Workspace({ sessionId, data, exam, onRefresh }) {
  const { session: s, rows, canMark } = data
  const action = useAdminAction()
  const [marks, setMarks] = useState({})
  const [practical, setPractical] = useState({})
  const [step, setStep] = useState(null)
  const [confirm, setConfirm] = useState(null)

  const locked = s.attendanceLocked
  const e = exam.status === 'ready' ? exam.data : undefined
  const pending = rows.filter((x) => x.status === 'APPROVED')
  const markOf = (x) => marks[x.personId] ?? x.mark
  const unmarked = pending.filter((x) => !markOf(x))
  const changedMarks = Object.keys(marks).length
  const attendees = rows.filter((x) => ATTENDEE.has(x.status))
  const count = (mark) => rows.filter((x) => markOf(x) === mark).length
  const current = locked ? (step ?? 1) : 0

  const run = async (operation, success, after) => {
    const outcome = await action.run(operation, { success })
    if (outcome.status === 'success') after?.()
    // An unconfirmed outcome may still have been applied: show the server's copy.
    if (outcome.status === 'success' || outcome.status === 'unknown') onRefresh()
    return outcome
  }

  const setMark = (row, mark) =>
    setMarks((cur) => {
      const next = { ...cur }
      if (mark === row.mark) delete next[row.personId]
      else next[row.personId] = mark
      return next
    })
  const allPresent = () =>
    setMarks(
      Object.fromEntries(
        pending.filter((x) => x.mark !== 'PRESENT').map((x) => [x.personId, 'PRESENT']),
      ),
    )
  const saveMarks = () =>
    run(
      () => trainingHubService.saveAttendance(sessionId, { marks }),
      `Attendance saved for ${plural(changedMarks, 'learner')}.`,
      () => setMarks({}),
    )
  const lock = () =>
    run(
      () => trainingHubService.lockAttendance(sessionId),
      (x) => `Attendance locked · ${x.attended} of ${x.total} attended.`,
      () => {
        setConfirm(null)
        setStep(null)
      },
    )

  const resultsHint = !locked
    ? 'After attendance is locked'
    : exam.status === 'loading'
      ? 'Loading the exam…'
      : !e
        ? exam.status === 'error'
          ? 'Exam could not be loaded'
          : 'No exam for this session'
        : e.released
          ? 'Results released'
          : e.status === 'PUBLISHED'
            ? 'Ready to release'
            : 'Exam still in draft'
  const passed = attendees.filter((x) => x.passed).length

  return (
    <div className="th-ds-work">
      <SessionSummary
        session={s}
        learners={rows.length}
        aside={
          <Link
            className="btn-secondary zrv-hr-btn"
            to={`${TH_PATHS.exams}?session=${encodeURIComponent(sessionId)}`}
          >
            <OrvexaIcon name="list-checks" size={16} /> Exam builder
          </Link>
        }
      />
      <StatTiles
        label="Session attendance"
        items={[
          [
            'Learners',
            rows.length,
            locked ? 'Attendance locked' : `${unmarked.length} still to mark`,
          ],
          ['Present', count('PRESENT'), 'On time'],
          ['Late', count('LATE'), 'Counted as attended'],
          ['Absent', count('ABSENT'), locked ? 'Marked no-show' : 'Will be marked no-show'],
          [
            'Theory test',
            e ? attendees.filter((x) => x.submittedAt).length : '—',
            e ? `of ${plural(attendees.length, 'attendee')} submitted` : 'No exam yet',
          ],
          ['Passed', e?.released ? passed : '—', e?.released ? 'Results released' : 'Not released'],
        ]}
      />
      <StepTrack
        label="Session stages"
        step={current}
        onStep={setStep}
        steps={[
          {
            name: 'Attendance register',
            hint: locked
              ? 'Locked'
              : `${pending.length - unmarked.length} of ${pending.length} marked`,
            done: locked,
          },
          { name: 'Results & release', hint: resultsHint, locked: !locked, done: e?.released },
        ]}
      />
      <Feedback
        feedback={confirm ? null : action.feedback}
        onDismiss={() => action.setFeedback(null)}
      />

      {current === 0 ? (
        <ThCard
          title="Attendance register"
          count={plural(rows.length, 'learner')}
          hint={
            locked
              ? 'Attendance is locked. Learners marked absent are recorded as no-show.'
              : 'Mark each learner, save, then lock attendance to open results.'
          }
          icon="clipboard-check"
          actions={
            canMark && (
              <>
                <button
                  type="button"
                  className="btn-secondary zrv-hr-btn"
                  disabled={action.pending || !pending.length}
                  onClick={allPresent}
                >
                  <OrvexaIcon name="check-check" size={16} /> Mark all present
                </button>
                <button
                  type="button"
                  className="btn-primary zrv-hr-btn"
                  disabled={unmarked.length > 0 || changedMarks > 0 || action.pending}
                  title={
                    unmarked.length
                      ? `Mark ${plural(unmarked.length, 'more learner')} first`
                      : changedMarks
                        ? 'Save your changes first'
                        : undefined
                  }
                  onClick={() => setConfirm('lock')}
                >
                  <OrvexaIcon name="lock" size={16} /> Lock attendance
                </button>
              </>
            )
          }
        >
          {!canMark && !locked && (
            <ThNote icon="calendar-clock">
              Attendance opens on {fmtDate(s.startDate)}. You can review the roster now.
            </ThNote>
          )}
          <AttendanceTable
            rows={rows}
            markOf={markOf}
            canMark={canMark}
            disabled={action.pending}
            onMark={setMark}
          />
          {changedMarks > 0 && (
            <div className="th-ds-unsaved" role="status">
              <span>
                <OrvexaIcon name="pencil" size={15} /> {plural(changedMarks, 'unsaved change')}
              </span>
              <div className="th-ds-actions">
                <button
                  type="button"
                  className="btn-secondary zrv-hr-btn"
                  disabled={action.pending}
                  onClick={() => setMarks({})}
                >
                  Discard
                </button>
                <button
                  type="button"
                  className="btn-primary zrv-hr-btn"
                  disabled={action.pending}
                  onClick={saveMarks}
                >
                  <OrvexaIcon name="save" size={16} />{' '}
                  {action.pending ? 'Saving…' : 'Save attendance'}
                </button>
              </div>
            </div>
          )}
        </ThCard>
      ) : (
        <Results
          sessionId={sessionId}
          exam={exam}
          attendees={attendees}
          practical={practical}
          setPractical={setPractical}
          action={action}
          run={run}
          onAskRelease={() => setConfirm('release')}
        />
      )}

      {confirm === 'lock' && (
        <ConfirmDialog
          title="Lock attendance?"
          description={`${count('PRESENT') + count('LATE')} of ${pending.length} learners attended. Absent learners become no-show and waitlisted requests are closed. Attendance cannot be changed after locking.`}
          confirmLabel="Lock attendance"
          pending={action.pending}
          feedback={action.feedback}
          onConfirm={lock}
          onClose={() => setConfirm(null)}
        />
      )}
      {confirm === 'release' && e && (
        <ReleaseDialog
          exam={e}
          attendees={attendees}
          pending={action.pending}
          feedback={action.feedback}
          onRelease={(force) =>
            run(
              () => trainingHubService.releaseResults(sessionId, { force }),
              (x) => `Results released · ${x.passed} of ${x.total} passed · skill levels updated.`,
              () => setConfirm(null),
            )
          }
          onClose={() => setConfirm(null)}
        />
      )}
    </div>
  )
}

function ReleaseDialog({ exam, attendees, pending, feedback, onRelease, onClose }) {
  const waiting = attendees.filter((x) => x.status === 'ATTENDED')
  const notSubmitted = exam.questions?.length ? waiting.filter((x) => !x.submittedAt).length : 0
  return (
    <ConfirmDialog
      danger={notSubmitted > 0}
      title="Release results?"
      description={
        notSubmitted
          ? `${plural(notSubmitted, 'learner')} have not taken the theory test. Releasing now marks them Not passed.`
          : `Results for ${plural(waiting.length, 'learner')} become final. Passes raise skill levels and every learner is notified.`
      }
      confirmLabel={notSubmitted ? 'Release anyway' : 'Release results'}
      pending={pending}
      feedback={feedback}
      onConfirm={() => onRelease(notSubmitted > 0)}
      onClose={onClose}
    />
  )
}

/** Live client-side search over a roster (learner name, request number, position). */
function useRosterSearch(rows) {
  const [query, setQuery] = useState('')
  const needle = useDeferredValue(query.trim().toLowerCase())
  const shown = needle
    ? rows.filter((x) =>
        `${x.personName} ${x.requestNo} ${x.positionName ?? ''}`.toLowerCase().includes(needle),
      )
    : rows
  return { query, setQuery, shown }
}

function RosterSearch({ id, search, total }) {
  if (total <= SEARCH_FROM) return null
  return (
    <div className="th-ds-tbar">
      <div className="zrv-hr-rp-search">
        <OrvexaIcon name="search" size={16} />
        <label className="zrv-hr-sr" htmlFor={id}>
          Search learners
        </label>
        <input
          id={id}
          type="search"
          maxLength={100}
          value={search.query}
          placeholder="Search by learner, request or position"
          onChange={(event) => search.setQuery(event.target.value)}
        />
      </div>
    </div>
  )
}

function Learner({ row }) {
  return (
    <span className="th-ds-person">
      <span className="th-ds-person__av" aria-hidden="true">
        {initialsOf(row.personName)}
      </span>
      <span className="th-ds-person__t">
        <b>{row.personName}</b>
        <small>{row.requestNo || 'No request number'}</small>
      </span>
    </span>
  )
}

function AttendanceTable({ rows, markOf, canMark, disabled, onMark }) {
  const search = useRosterSearch(rows)
  const page = useClientPage(search.shown)
  return (
    <>
      <RosterSearch id="th-attendance-search" search={search} total={rows.length} />
      <div
        className="zrv-hr-rp-tablewrap"
        role="region"
        aria-label="Attendance register"
        tabIndex={0}
      >
        <table className="zrv-hr-rp-table th-ds-table">
          <caption className="zrv-hr-sr">Attendance register</caption>
          <thead>
            <tr>
              <th scope="col">Learner</th>
              <th scope="col">Position</th>
              <th scope="col">Attendance</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {page.items.map((x) => {
              const mark = markOf(x)
              const editable = canMark && x.status === 'APPROVED'
              const changed = mark !== x.mark
              return (
                <tr key={x.requestId} className={changed ? 'th-ds-row--changed' : undefined}>
                  <td>
                    <Learner row={x} />
                  </td>
                  <td className="th-ds-muted">{x.positionName || '—'}</td>
                  <td>
                    {editable ? (
                      <div
                        className="th-ds-seg"
                        role="radiogroup"
                        aria-label={`${x.personName} attendance`}
                      >
                        {MARKS.map((k) => (
                          <button
                            key={k}
                            type="button"
                            role="radio"
                            aria-checked={mark === k}
                            disabled={disabled}
                            className={`th-ds-seg__opt th-ds-seg__opt--${MARK_TONE[k]}`}
                            onClick={() => onMark(x, k)}
                          >
                            {ATTENDANCE_MARK_LABEL[k]}
                          </button>
                        ))}
                      </div>
                    ) : mark ? (
                      <StatusPill tone={MARK_TONE[mark]}>{ATTENDANCE_MARK_LABEL[mark]}</StatusPill>
                    ) : (
                      <span className="th-ds-muted">Not marked</span>
                    )}
                  </td>
                  <td>
                    <RequestPill status={x.status} />
                  </td>
                </tr>
              )
            })}
            {!page.items.length && (
              <EmptyTableRow
                colSpan={4}
                kind="filtered"
                title="No learner matches this search"
                text="Check the spelling or try a different search."
              />
            )}
          </tbody>
        </table>
      </div>
      <ReportPager
        page={page.pagination.page}
        pages={page.pagination.totalPages}
        total={page.pagination.total}
        label="Attendance register pages"
        onPage={page.setPage}
      />
    </>
  )
}

/** Practical marks are whole numbers 0–10 (the API's rule); '' clears a mark. */
const practicalError = (value) =>
  value === '' || (/^\d{1,2}$/.test(value) && Number(value) <= 10) ? '' : 'Enter 0 to 10'

function Results({
  sessionId,
  exam,
  attendees,
  practical,
  setPractical,
  action,
  run,
  onAskRelease,
}) {
  if (exam.status === 'loading' || exam.status === 'idle')
    return <ContentSkeleton variant="table" label="Loading the session exam" />
  if (exam.status === 'error')
    return (
      <ThState
        tone="error"
        title="The exam could not be loaded"
        action={
          <button type="button" className="btn-secondary zrv-hr-btn" onClick={exam.reload}>
            <OrvexaIcon name="refresh-cw" size={16} /> Try again
          </button>
        }
      >
        Check your connection and try again.
      </ThState>
    )
  const e = exam.data
  if (!e)
    return (
      <ThState icon="circle-check" title="No exam for this session">
        Locking attendance completed the session: learners who attended are marked Completed.
      </ThState>
    )

  const changed = Object.keys(practical).length
  const invalid = Object.values(practical).some((v) => practicalError(v))
  const waiting = attendees.filter((x) => x.status === 'ATTENDED')
  const missingPractical = e.hasPractical
    ? waiting.filter((x) => x.practical === null || x.practical === undefined).length
    : 0
  const blockers = e.released
    ? []
    : [
        e.status !== 'PUBLISHED' && (
          <>
            Publish the exam in the{' '}
            <Link to={`${TH_PATHS.exams}?session=${encodeURIComponent(sessionId)}`}>
              exam builder
            </Link>{' '}
            before releasing results.
          </>
        ),
        changed > 0 && 'Save the practical marks before releasing results.',
        !changed &&
          missingPractical > 0 &&
          `${plural(missingPractical, 'learner')} still need a practical mark.`,
        !waiting.length && 'No learner is waiting for a result.',
      ].filter(Boolean)

  const setMark = (row, raw) => {
    const value = raw.replace(/\D/g, '').slice(0, 2)
    setPractical((cur) => {
      const next = { ...cur }
      if (value === String(row.practical ?? '')) delete next[row.personId]
      else next[row.personId] = value
      return next
    })
  }
  const save = () =>
    run(
      () =>
        trainingHubService.savePractical(sessionId, {
          marks: Object.fromEntries(
            Object.entries(practical).map(([k, v]) => [k, v === '' ? null : Number(v)]),
          ),
        }),
      'Practical marks saved.',
      () => setPractical({}),
    )

  return (
    <ThCard
      title="Results & release"
      count={plural(attendees.length, 'attendee')}
      hint={`Pass: theory ≥ ${e.passTheory}%${e.hasPractical ? ` and practical ≥ ${e.passPractical}/10` : ''}.`}
      icon="award"
      actions={
        !e.released && (
          <>
            {e.hasPractical && (
              <button
                type="button"
                className="btn-secondary zrv-hr-btn"
                disabled={!changed || invalid || action.pending}
                onClick={save}
              >
                <OrvexaIcon name="save" size={16} /> Save marks
              </button>
            )}
            <button
              type="button"
              className="btn-primary zrv-hr-btn"
              disabled={blockers.length > 0 || action.pending}
              onClick={onAskRelease}
            >
              <OrvexaIcon name="award" size={16} /> Release results
            </button>
          </>
        )
      }
    >
      {e.released ? (
        <ThNote icon="circle-check">
          Results are released: {attendees.filter((x) => x.passed).length} of {attendees.length}{' '}
          passed. Passed learners’ skill levels were updated.
        </ThNote>
      ) : (
        blockers.map((text, index) => (
          <ThNote key={index} icon="triangle-alert" tone="warn">
            {text}
          </ThNote>
        ))
      )}
      {attendees.length ? (
        <ResultsTable
          rows={attendees}
          exam={e}
          practical={practical}
          disabled={action.pending}
          onPractical={setMark}
        />
      ) : (
        <ThState icon="users" title="No learners attended">
          Nobody was marked present or late, so there are no results to enter.
        </ThState>
      )}
    </ThCard>
  )
}

function ResultsTable({ rows, exam, practical, disabled, onPractical }) {
  const search = useRosterSearch(rows)
  const page = useClientPage(search.shown)
  return (
    <>
      <RosterSearch id="th-results-search" search={search} total={rows.length} />
      <div className="zrv-hr-rp-tablewrap" role="region" aria-label="Exam results" tabIndex={0}>
        <table className="zrv-hr-rp-table th-ds-table">
          <caption className="zrv-hr-sr">Exam results</caption>
          <thead>
            <tr>
              <th scope="col">Learner</th>
              <th scope="col">Theory test</th>
              {exam.hasPractical && <th scope="col">Practical (0–10)</th>}
              <th scope="col">Result</th>
            </tr>
          </thead>
          <tbody>
            {page.items.map((x) => {
              const value = practical[x.personId] ?? String(x.practical ?? '')
              const error = practicalError(value)
              const editable = !exam.released && x.status === 'ATTENDED'
              const inputId = `th-practical-${x.personId}`
              return (
                <tr key={x.requestId}>
                  <td>
                    <Learner row={x} />
                  </td>
                  <td>
                    {x.submittedAt ? (
                      <b className="th-ds-score">
                        {x.theory}%
                        <small>
                          {x.theory >= exam.passTheory ? 'at or above pass' : 'below pass'}
                        </small>
                      </b>
                    ) : (
                      <StatusPill tone="warn">Not taken</StatusPill>
                    )}
                  </td>
                  {exam.hasPractical && (
                    <td>
                      {editable ? (
                        <span className="th-ds-num">
                          <label className="zrv-hr-sr" htmlFor={inputId}>
                            Practical mark for {x.personName}
                          </label>
                          <input
                            id={inputId}
                            inputMode="numeric"
                            className="ux-input zrv-hr-input"
                            value={value}
                            disabled={disabled}
                            placeholder="—"
                            aria-invalid={error ? true : undefined}
                            aria-describedby={error ? `${inputId}-error` : undefined}
                            onChange={(event) => onPractical(x, event.target.value)}
                          />
                          <small>/ 10</small>
                          {error && (
                            <small id={`${inputId}-error`} className="th-ds-error">
                              {error}
                            </small>
                          )}
                        </span>
                      ) : (
                        <b className="th-ds-score">{x.practical ?? '—'}</b>
                      )}
                    </td>
                  )}
                  <td>
                    {x.passed === null || x.passed === undefined ? (
                      <StatusPill tone="muted">Pending</StatusPill>
                    ) : (
                      <StatusPill tone={x.passed ? 'ok' : 'bad'}>
                        {x.passed ? 'Passed' : 'Not passed'}
                      </StatusPill>
                    )}
                  </td>
                </tr>
              )
            })}
            {!page.items.length && (
              <EmptyTableRow
                colSpan={exam.hasPractical ? 4 : 3}
                kind="filtered"
                title="No learner matches this search"
                text="Check the spelling or try a different search."
              />
            )}
          </tbody>
        </table>
      </div>
      <ReportPager
        page={page.pagination.page}
        pages={page.pagination.totalPages}
        total={page.pagination.total}
        label="Exam result pages"
        onPage={page.setPage}
      />
    </>
  )
}
