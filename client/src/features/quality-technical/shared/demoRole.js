// DEMO ONLY: the department the viewer acts as. Kept in memory for the visit, so it survives
// opening another record; phase 2 replaces it with the signed-in user's permissions.
import { useSyncExternalStore } from 'react'
import { ROLES } from './qtAccess.js'

let role = ROLES[0].code
const listeners = new Set()
const subscribe = (listener) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
export function setDemoRole(next) {
  if (!ROLES.some((item) => item.code === next) || next === role) return
  role = next
  for (const listener of listeners) listener()
}
export const getDemoRole = () => role
export const useDemoRole = () => useSyncExternalStore(subscribe, getDemoRole, getDemoRole)
