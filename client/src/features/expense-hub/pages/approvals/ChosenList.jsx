/** What was chosen, as listed in the confirmation; `rows`: [{ key, name, amount }]. */
export default function ChosenList({ rows, progress }) {
  return (
    <>
      <ul className="eh-ap-chosen" tabIndex={rows.length > 6 ? 0 : undefined}>
        {rows.map((row) => (
          <li key={row.key}>
            <span>{row.name}</span>
            <b>{row.amount}</b>
          </li>
        ))}
      </ul>
      <p className="eh-ap-progress" role="status">
        {progress > 0 && `Working on ${progress} of ${rows.length}. Keep this page open.`}
      </p>
    </>
  )
}
