// Request helpers shared by the V2 service and the slim notifications API. Kept in their own
// module so the always-mounted header bell does not pull in the full V2 service.
// Relative imports keep this module loadable by the Node-native tests.
import { ApiError } from '../../services/api/apiClient.js'
import { ID_PATTERN } from './wf2Contract.js'

// Path identifiers are Oracle NUMBER(19,0) values kept as decimal strings.
export function segment(value, label = 'record') {
  // IDs are decimal strings on the wire. Some callers hold a numeric ID (URL parsing,
  // optimistic responses), so normalise it here instead of failing the whole action.
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return String(value)
  const text = typeof value === 'string' ? value.trim() : ''
  if (!ID_PATTERN.test(text)) {
    throw new ApiError('The selected record is invalid.', {
      code: 'INVALID_ID',
      details: [{ detail: `Invalid ${label}: ${String(value)}` }],
    })
  }
  return text
}

// Only defined values are sent; empty strings mean "no filter".
export function query(values) {
  return Object.fromEntries(
    Object.entries(values).filter(
      ([, value]) => value !== undefined && value !== null && value !== '',
    ),
  )
}
