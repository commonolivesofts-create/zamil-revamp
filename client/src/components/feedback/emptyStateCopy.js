// Turns the short messages screens already pass ("No forms match these filters. Clear them …")
// into the parts of an EmptyState. No React here, so the wording rules can be tested alone.

const FILTERED =
  /\b(match(es|ed|ing)?|(these|selected|current|active) (dates or )?filters?|filter combination|(this|your) search)\b/i
const SEARCH_ONLY = /\bsearch\b/i
const FILTER_WORD = /\bfilters?\b/i
const LATIN = /^[\u0000-\u024f\u2000-\u206f]*$/ // eslint-disable-line no-control-regex

const HELP = Object.freeze({
  empty: 'New entries will appear here.',
  missing: 'It may have been removed, or the link may be out of date.',
})

export const isFilteredCopy = (message) => FILTERED.test(message)

export function filteredHelp(message = '') {
  if (SEARCH_ONLY.test(message) && !FILTER_WORD.test(message))
    return 'Check the spelling or try a different search.'
  return 'Try a different search or change the filters.'
}

// "No X match these filters. Do Y." → { kind, title: 'No X match these filters', text: 'Do Y.' }.
// A message without a second sentence gets one plain helping line; a message in another
// language stays alone rather than being mixed with English.
export function emptyCopy(message, kind) {
  const source = String(message ?? '').trim()
  const resolved = kind || (isFilteredCopy(source) ? 'filtered' : 'empty')
  const split = source.match(/^(.+?)([.!?])\s+(\S[\s\S]*)$/)
  const title = (split ? split[1] + split[2] : source).replace(/\.$/, '') || 'Nothing to show'
  let text = split?.[3] ?? null
  if (!text && LATIN.test(title))
    text = resolved === 'filtered' ? filteredHelp(title) : HELP[resolved]
  return { kind: resolved, title, text }
}

// The same list with no filter applied: "No employees match the selected filters." must not
// blame filters the user never set.
export function withoutFilterClaim(message) {
  const source = String(message ?? '').trim()
  const plain = source.match(
    /^(No .+?) match(?:es)?(?: (?:(?:the|these|your) )?(?:(?:selected|current) )?filters?)?(?:\.\s+(\S[\s\S]*)|\.?)$/i,
  )
  if (!plain) return source
  const next = plain[2] && !/\bfilters?\b/i.test(plain[2]) ? ` ${plain[2]}` : ''
  return `${plain[1]} to show.${next}`
}
