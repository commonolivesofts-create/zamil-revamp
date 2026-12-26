// Non-visual helpers of the Attendance setup pages (Shifts, Sub Shifts, Timetable, Occasions):
// option lists, formats, the save hook (API validation errors go to their fields; anything else
// is a toast) and form state.
import { useCallback, useRef, useState } from 'react'
import { toast } from '@/components/feedback/toastStore.js'
import { display, formatIsoDate } from './attFormat.js'

export const STATUS_OPTIONS = Object.freeze([
  { value: 'ACTIVE', label: 'ACTIVE' },
  { value: 'INACTIVE', label: 'INACTIVE' },
])
export const YES_NO_OPTIONS = Object.freeze([
  { value: 'Y', label: 'Yes' },
  { value: 'N', label: 'No' },
])

/** 'YYYY-MM-DD HH:MM:SS' → '01 Jan 2026, 08:30 AM'. */
export function formatDateTime(value) {
  const match = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})/.exec(value ?? '')
  if (!match) return display(value)
  const hours = Number(match[2])
  return `${formatIsoDate(match[1])}, ${String(hours % 12 || 12).padStart(2, '0')}:${match[3]} ${hours >= 12 ? 'PM' : 'AM'}`
}

/** `{ field: message }` from an API validation error (first message per field). */
export function fieldErrorsOf(error) {
  const map = {}
  for (const item of Array.isArray(error?.details) ? error.details : []) {
    const field = String(item?.field ?? '')
    if (field && item?.message && !map[field]) map[field] = String(item.message)
  }
  return map
}

/**
 * Runs one write at a time. Success: toast with the server's CI3 message, `onDone()`.
 * A validation failure returns its field errors (shown in the form); other failures are toasts.
 */
export function useAttSave() {
  const [pending, setPending] = useState(false)
  const busy = useRef(false)
  const run = useCallback(async (operation, onDone) => {
    if (busy.current) return {}
    busy.current = true
    setPending(true)
    try {
      const result = await operation()
      toast.success(result?.message || 'Saved.')
      onDone?.(result)
      return {}
    } catch (error) {
      const fields = fieldErrorsOf(error)
      if (Object.keys(fields).length) return { fields }
      toast.error(error?.message || 'The change could not be saved. Please try again.')
      return { failed: true }
    } finally {
      busy.current = false
      setPending(false)
    }
  }, [])
  return { pending, run }
}

/** Form state with per-field errors cleared on change. */
export function useAttForm(initial) {
  const [values, setValues] = useState(initial)
  const [errors, setErrors] = useState({})
  const set = useCallback((patch) => {
    setValues((current) => ({ ...current, ...patch }))
    setErrors((current) => {
      const next = { ...current }
      for (const key of Object.keys(patch)) delete next[key]
      return next
    })
  }, [])
  const bind = (key) => ({
    value: values[key] ?? '',
    onChange: (event) => set({ [key]: event.target.value }),
  })
  return { values, set, bind, errors, setErrors }
}

/** Client checks shared by the forms (the server repeats every rule with the CI3 messages). */
export const requiredMessage = (label) => `The ${label} field is required.`
export function requireFields(values, labels) {
  const errors = {}
  for (const [key, label] of Object.entries(labels)) {
    if (!String(values[key] ?? '').trim()) errors[key] = requiredMessage(label)
  }
  return errors
}
