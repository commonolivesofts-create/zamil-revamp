// Reward Nomination print sheet — "Distinction Edition" (approved design).
//
// Print-only document rendered through a portal only while printing, so the
// application screen is never the print target. Every value comes from the
// form/record the editor already holds: the nominee, the nomination section,
// the effective date, the nominator, the overall feedback, the criteria with
// their evidence, the remark and the actual approval status. Nothing is
// invented:
//  · the reward-category ribbon shows the nomination section (Production /
//    Shared Services) — the API has no separate reward-category field — and
//    falls back to "Not Selected", as the approved reference does;
//  · Division and Designation have no source in the nomination contract, so
//    they print the document dash instead of a guessed value;
//  · a draft prints its stored status ("Draft"), never an illustrative
//    "Approved", and an unsaved nomination prints "Not saved";
//  · the approver signature area carries no name: no approver identity is
//    stored on a nomination, so only the ruled line and its caption print.
import { enDate } from '@/features/hr/recruitment/shared/hrFormat.js'
import { STATUS_TEXT } from '../../employee-services/shared/formRecords.js'
import { DEPARTMENT_TEXT } from './rewardModel.js'

const DASH = '—'
const clean = (value) => (value == null || String(value).trim() === '' ? '' : String(value).trim())

// Five-pointed star as an SVG polygon (the emblem and the medal share it).
const star = (cx, cy, r) => {
  const points = []
  for (let i = 0; i < 10; i += 1) {
    const radius = i % 2 === 0 ? r : r * 0.46
    const angle = -Math.PI / 2 + (i * Math.PI) / 5
    points.push(`${(cx + radius * Math.cos(angle)).toFixed(1)},${(cy + radius * Math.sin(angle)).toFixed(1)}`)
  }
  return points.join(' ')
}

// Laurel branch flanking the emblem. Mirrored for the right-hand side.
const LAUREL = (flip) => (
  <svg
    viewBox="0 0 62 150"
    className={`zrv-hr-rwd-print__laurel${flip ? ' zrv-hr-rwd-print__laurel--flip' : ''}`}
    aria-hidden="true"
  >
    <path
      d="M54 146 C30 120 22 88 27 56 C30 36 38 20 50 6"
      fill="none"
      stroke="#0B875A"
      strokeWidth="1.7"
      strokeLinecap="round"
      opacity="0.8"
    />
    {[
      [45, 132, -30], [36, 116, -36], [31, 99, -44], [28, 82, -52],
      [29, 65, -62], [33, 48, -72], [39, 32, -84], [46, 18, -98],
    ].map(([x, y, a], i) => (
      <g key={`outer-${i}`} transform={`translate(${x} ${y}) rotate(${a})`}>
        <path d="M0 0 C7 -7 18 -6 23 1 C15 9 5 8 0 0 Z" fill={i % 2 ? '#639B85' : '#0B875A'} />
      </g>
    ))}
    {[
      [50, 136, 158], [42, 120, 152], [36, 103, 146], [32, 86, 140],
      [32, 69, 132], [36, 51, 122], [42, 34, 112], [49, 20, 100],
    ].map(([x, y, a], i) => (
      <g key={`inner-${i}`} transform={`translate(${x} ${y}) rotate(${a})`}>
        <path d="M0 0 C6 -6 16 -5 21 1 C13 8 4 7 0 0 Z" fill="#639B85" />
      </g>
    ))}
  </svg>
)

// Dark green recognition emblem: white star inside a solid circle.
const EMBLEM = (
  <svg viewBox="0 0 120 120" className="zrv-hr-rwd-print__emblem" aria-hidden="true">
    <circle cx="60" cy="60" r="58" fill="#064E35" />
    <circle cx="60" cy="60" r="51" fill="none" stroke="#E3F3EA" strokeWidth="0.9" opacity="0.32" />
    <polygon points={star(60, 61, 27)} fill="#FFFFFF" />
  </svg>
)

// Award medal on the reward-category ribbon (white, print safe).
const MEDAL = (
  <svg viewBox="0 0 56 66" className="zrv-hr-rwd-print__medal" aria-hidden="true">
    <path d="M17 38 L11 62 L21 54 L27 64 L33 54 L43 62 L37 38 Z" fill="#FFFFFF" opacity="0.92" />
    <circle cx="27" cy="25" r="19" fill="none" stroke="#FFFFFF" strokeWidth="2.4" />
    <polygon points={star(27, 25, 9.5)} fill="#FFFFFF" />
  </svg>
)

// Fine decorative curves at both sides of the recognition banner.
const DECOR = (side) => (
  <svg
    viewBox="0 0 130 120"
    preserveAspectRatio="none"
    className={`zrv-hr-rwd-print__decor zrv-hr-rwd-print__decor--${side}`}
    aria-hidden="true"
  >
    {[130, 108, 88, 68, 48].map((r) => (
      <circle key={r} cx="0" cy="120" r={r} fill="none" stroke="#639B85" strokeWidth="0.8" opacity="0.45" />
    ))}
  </svg>
)

/**
 * Props: form (live editor values), record (saved record or null),
 * requestor ({ name } or null), criteria (loaded criteria list) and scale
 * (loaded rating scale). Mirrors ProbationPrintSheet's prop style.
 */
export default function RewardPrintSheet({ form, record, requestor, criteria = [], scale = [] }) {
  const employee = form?.employee ?? record?.employee ?? null
  const name = clean(employee?.name) || 'Nominee not selected'
  const position = clean(employee?.position)
  const departmentName = clean(employee?.departmentName)
  const employeeNumber = clean(employee?.employeeNumber)
  const sectionKey = form?.department ?? record?.department ?? ''
  const sectionName = sectionKey ? (DEPARTMENT_TEXT[sectionKey]?.name ?? '') : ''
  const requestNo = clean(record?.requestNo)
  const date = form?.activityDate ? enDate(form.activityDate) : ''
  const status = record?.status ? (STATUS_TEXT[record.status] ?? record.status) : 'Not saved'
  const nominator = clean(requestor?.name)
  const overall = form?.overallRating
    ? (scale.find((item) => item.code === form.overallRating)?.label ?? form.overallRating)
    : ''
  const remark = clean(form?.remark || record?.remark)
  const ratingLines = (criteria ?? []).map((item, index) => {
    const line = form?.lines?.[index] ?? record?.lines?.[index] ?? {}
    return {
      criterion: clean(item.criterion),
      rating: clean(line.rating)
        ? (scale.find((s) => s.code === line.rating)?.label ?? line.rating)
        : '',
      evidence: clean(line.remark),
    }
  }).filter((line) => line.criterion)
  const hasReason = Boolean(remark) || ratingLines.length > 0

  const field = (label, value) => (
    <div className="zrv-hr-rwd-print__field">
      <small>{label}</small>
      <b>{clean(value) || DASH}</b>
    </div>
  )

  return (
    <article className="zrv-hr-rwd-print" aria-hidden="true">
      <header className="zrv-hr-rwd-print__masthead">
        <div className="zrv-hr-rwd-print__brand">
          <span className="zrv-hr-rwd-print__brand-main">ZAMIL PLASTIC</span>
          <span className="zrv-hr-rwd-print__brand-sub">Digitalization</span>
        </div>
        <div className="zrv-hr-rwd-print__org">HUMAN RESOURCES / RECOGNITION</div>
      </header>

      <section className="zrv-hr-rwd-print__banner">
        {DECOR('left')}
        {DECOR('right')}
        <div className="zrv-hr-rwd-print__banner-inner">
          <div className="zrv-hr-rwd-print__emblem-row">
            {LAUREL(false)}
            {EMBLEM}
            {LAUREL(true)}
          </div>
          <p className="zrv-hr-rwd-print__eyebrow">Employee recognition</p>
          <h1 className="zrv-hr-rwd-print__title">
            <span className="zrv-hr-rwd-print__title-strong">Reward</span>
            <span className="zrv-hr-rwd-print__title-italic">nomination</span>
          </h1>
          <p className="zrv-hr-rwd-print__rule" aria-hidden="true">
            <i>◆</i>
          </p>
          <p className="zrv-hr-rwd-print__tagline">
            <span>Achievement</span>
            <i aria-hidden="true">·</i>
            <span>Contribution</span>
            <i aria-hidden="true">·</i>
            <span>Excellence</span>
          </p>
        </div>
        <svg
          className="zrv-hr-rwd-print__curve"
          viewBox="0 0 100 8"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path d="M0 0 C25 0 30 8 50 8 C70 8 75 0 100 0 L100 8 L0 8 Z" fill="#FFFFFF" />
        </svg>
      </section>

      <section className="zrv-hr-rwd-print__spotlight">
        <p className="zrv-hr-rwd-print__presented">Nomination presented for</p>
        <h2 className="zrv-hr-rwd-print__name">{name}</h2>
        <p className="zrv-hr-rwd-print__role-line">
          {[position, departmentName].filter(Boolean).join(' / ') || DASH}
        </p>
        <div className="zrv-hr-rwd-print__details-bar">
          <div className="zrv-hr-rwd-print__detail">
            <small>Nomination No.</small>
            <b>{requestNo || DASH}</b>
          </div>
          <div className="zrv-hr-rwd-print__detail">
            <small>Nomination Date</small>
            <b>{date || DASH}</b>
          </div>
          <div className="zrv-hr-rwd-print__detail">
            <small>Approval Status</small>
            <b>{status}</b>
          </div>
        </div>
      </section>

      <section className="zrv-hr-rwd-print__section">
        <div className="zrv-hr-rwd-print__section-head">
          <span className="zrv-hr-rwd-print__section-num">01</span>
          <span className="zrv-hr-rwd-print__section-bar" aria-hidden="true" />
          <h3>Employee Distinction</h3>
        </div>
        <div className="zrv-hr-rwd-print__grid">
          {field('Employee Number', employeeNumber)}
          {field('Division', '')}
          {field('Department', departmentName)}
          {field('Job Title', position)}
          {field('Nominated By', nominator)}
          {field('Designation', '')}
        </div>
        <div className="zrv-hr-rwd-print__ribbon">
          {MEDAL}
          <span className="zrv-hr-rwd-print__ribbon-rule" aria-hidden="true" />
          <div className="zrv-hr-rwd-print__ribbon-text">
            <small>Nominated Reward Category</small>
            <b>{sectionName || 'Not Selected'}</b>
          </div>
          <svg
            viewBox="0 0 180 64"
            className="zrv-hr-rwd-print__ribbon-angles"
            aria-hidden="true"
            preserveAspectRatio="none"
          >
            <path
              d="M-10 64 L70 0 L96 0 L16 64 Z M42 64 L122 0 L142 0 L62 64 Z M84 64 L164 0 L184 0 L104 64 Z"
              fill="#FFFFFF"
              opacity="0.09"
            />
          </svg>
        </div>
      </section>

      <section className="zrv-hr-rwd-print__section">
        <div className="zrv-hr-rwd-print__section-head">
          <span className="zrv-hr-rwd-print__section-num">02</span>
          <span className="zrv-hr-rwd-print__section-bar" aria-hidden="true" />
          <h3>Reason for Recognition</h3>
        </div>
        <div className="zrv-hr-rwd-print__quote-box">
          <span className="zrv-hr-rwd-print__quote zrv-hr-rwd-print__quote--open" aria-hidden="true">“</span>
          <div className="zrv-hr-rwd-print__quote-body">
            <div className="zrv-hr-rwd-print__quote-head">
              <h4>Achievement &amp; Contribution</h4>
              {overall && <span className="zrv-hr-rwd-print__quote-overall">Overall feedback · {overall}</span>}
            </div>
            {remark && <p className="zrv-hr-rwd-print__quote-text">{remark}</p>}
            {ratingLines.length > 0 ? (
              <ul className="zrv-hr-rwd-print__lines">
                {ratingLines.map((line, index) => (
                  <li key={index}>
                    <b>{line.criterion}</b>
                    {line.rating && <span className="zrv-hr-rwd-print__rating">{line.rating}</span>}
                    {line.evidence && <p>{line.evidence}</p>}
                  </li>
                ))}
              </ul>
            ) : null}
            {!hasReason && <p className="zrv-hr-rwd-print__empty">No ratings recorded yet.</p>}
          </div>
          <span className="zrv-hr-rwd-print__quote zrv-hr-rwd-print__quote--close" aria-hidden="true">”</span>
        </div>
        <div className="zrv-hr-rwd-print__remarks">
          <small>Additional Remarks</small>
          <p>Not provided</p>
        </div>
      </section>

      <section className="zrv-hr-rwd-print__section">
        <div className="zrv-hr-rwd-print__section-head">
          <span className="zrv-hr-rwd-print__section-num">03</span>
          <span className="zrv-hr-rwd-print__section-bar" aria-hidden="true" />
          <h3>Endorsement</h3>
        </div>
        <div className="zrv-hr-rwd-print__signatures">
          <div className="zrv-hr-rwd-print__signature">
            <div className="zrv-hr-rwd-print__sign-space" />
            <div className="zrv-hr-rwd-print__sign-name">{nominator || ''}</div>
            <div className="zrv-hr-rwd-print__sign-line" />
            <small>Nominated by</small>
          </div>
          <div className="zrv-hr-rwd-print__signature">
            <div className="zrv-hr-rwd-print__sign-space" />
            <div className="zrv-hr-rwd-print__sign-name" />
            <div className="zrv-hr-rwd-print__sign-line" />
            <small>Authorized approver</small>
          </div>
        </div>
      </section>

      <footer className="zrv-hr-rwd-print__footer">
        <span>ZAMIL DIGITALIZATION / HUMAN RESOURCES</span>
        <span>01 / 01</span>
      </footer>
    </article>
  )
}
