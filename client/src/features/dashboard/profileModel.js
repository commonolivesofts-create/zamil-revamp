// Signed-in profile helpers shared by the application shell (header, avatar) and the dashboard.
// Kept apart from dashboardExperience.js, whose dashboard catalogue would otherwise be part of
// the shell bundle every page downloads.

export const PREVIEW_PROFILE = Object.freeze({
  fullName: 'Test Employee',
  employeeNumber: '9001',
  username: 'TEST.EMPLOYEE',
  email: 'preview.employee@example.invalid',
  jobTitle: 'IT supervisor',
  department: 'IT Department',
})

export const PROFILE_FIELDS = Object.freeze([
  { key: 'fullName', label: 'Full name' },
  { key: 'employeeNumber', label: 'Employee number' },
  { key: 'username', label: 'Username' },
  { key: 'email', label: 'Email' },
  { key: 'jobTitle', label: 'Job title' },
  { key: 'department', label: 'Department' },
])

const text = (value) => (typeof value === 'string' ? value.trim() : '')

const SAFE_AVATAR_PATH = /^\/(?!\/)[A-Za-z0-9._~!$&'()*+,;=:@%/?-]+$/

// Profile images are optional. Accept only a same-origin path so a malformed
// session value can never become an unsafe img source or violate the CSP.
function normalizeAvatarUrl(value) {
  const candidate = text(value)
  return SAFE_AVATAR_PATH.test(candidate) ? candidate : ''
}

export function profileAvatarUrl(profile) {
  return (
    normalizeAvatarUrl(profile?.avatarUrl) ||
    normalizeAvatarUrl(profile?.profileImageUrl) ||
    normalizeAvatarUrl(profile?.imageUrl)
  )
}

export function profileImageEndpoint(userId) {
  return userId ? `/api/v1/auth/me/profile-image?v=${encodeURIComponent(userId)}` : ''
}

export function resolveProfile(user, status) {
  if (status === 'preview') return { ...PREVIEW_PROFILE, avatarUrl: '', isPreview: true }
  return {
    id: user?.id,
    fullName: text(user?.fullName) || text(user?.username) || 'Your workspace',
    employeeNumber: text(user?.employeeNumber),
    username: text(user?.username),
    email: text(user?.email),
    jobTitle: text(user?.jobTitle),
    department: text(user?.department),
    dateOfBirth: text(user?.dateOfBirth),
    joiningDate: text(user?.joiningDate),
    avatarUrl: profileAvatarUrl(user) || profileImageEndpoint(user?.id),
    isPreview: false,
  }
}

export function profileRows(profile) {
  return PROFILE_FIELDS.map((field) => ({
    ...field,
    value: profile?.[field.key] || 'Not recorded on this account',
  }))
}

export function initialsOf(value) {
  const words = text(value).split(/\s+/).filter(Boolean)
  if (!words.length) return 'ZW'
  return words
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase()
}

export function displayName(profile) {
  return text(profile?.fullName) || text(profile?.username) || 'Your workspace'
}
