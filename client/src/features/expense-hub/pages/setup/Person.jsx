import { initials } from '@/features/hr/recruitment/shared/hrFormat.js'

/** Avatar, name and one line about the person. */
export default function Person({ name, detail }) {
  return (
    <span className="th-ds-person">
      <span className="th-ds-person__av" aria-hidden="true">
        {initials(name)}
      </span>
      <span className="th-ds-person__t">
        <b>{name}</b>
        <small>{detail}</small>
      </span>
    </span>
  )
}
