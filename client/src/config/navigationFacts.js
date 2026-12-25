// What modules know about the signed-in user that no permission says, such as "has a team".
// Navigation entries name these facts in `listedWhen` (config/registry/defineModule.js), and only
// to decide what the menu lists: access never depends on them.
//
// A module publishes its facts when it loads them: a Training Hub page, or the header bell once
// after sign-in. Until then an unknown fact keeps its entry listed.
// The facts belong to one user and are never served to another who signs in on the same tab.
const EMPTY = Object.freeze({ owner: null, facts: Object.freeze({}) })
let current = EMPTY
const listeners = new Set()

const same = (a, b) => {
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every((key) => a[key] === b[key])
}

/** Adds or replaces facts about `owner` (the user id): { 'area.name': true | false }. */
export function publishNavigationFacts(owner, facts) {
  if (owner === null || owner === undefined) return
  const known = current.owner === owner ? current.facts : EMPTY.facts
  const next = { ...known, ...facts }
  if (current.owner === owner && same(known, next)) return
  current = Object.freeze({ owner, facts: Object.freeze(next) })
  for (const listener of listeners) listener()
}

export const navigationFactsSnapshot = () => current

export function subscribeNavigationFacts(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The facts of `owner` in a snapshot; none when they belong to somebody else. */
export const navigationFactsOf = (snapshot, owner) =>
  owner !== null && owner !== undefined && snapshot.owner === owner ? snapshot.facts : EMPTY.facts
