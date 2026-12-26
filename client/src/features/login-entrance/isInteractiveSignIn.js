// True only when a person has just signed in: a completed password sign-in or MFA step.
// A session restored on page load ('loading' or 'error' before) or by the background
// recovery check never plays the entrance.
export function isInteractiveSignIn(previous, next) {
  if (next.status !== 'authenticated') return false
  if (previous.status === 'mfa_required') return true
  return previous.status === 'guest' && previous.notice !== 'service_recovering'
}
