/** Session id from `?session=`, else the first started and unreleased one, else the first. */
export function pickSession(param, sessions, today) {
  const wanted = Number(param)
  if (Number.isSafeInteger(wanted) && wanted > 0 && sessions.some((s) => s.id === wanted))
    return wanted
  return (
    sessions.find((s) => s.startDate <= today && !s.resultsReleased)?.id ?? sessions[0]?.id ?? null
  )
}
