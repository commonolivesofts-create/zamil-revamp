// Colleague celebration wishes over /api/v1/hr/birthday-wishes (the shared apiClient).
// Supports both birthdays (BIRTHDAY) and work anniversaries (WORK_ANNIVERSARY).

// DEV-ONLY simulation
// -------------------
// In a development build, birthday wishes can be simulated without touching the
// database, sending real emails, or changing any production record. Simulation is
// activated by setting VITE_SIMULATE_BIRTHDAYS=true (and optionally
// VITE_SIMULATE_BIRTHDAYS_COUNT) in the client environment, or by running the
// dashboard with the URL query parameter ?zrvSimulateBirthdays=1. The simulation
// is automatically disabled in production builds.

import { apiClient } from '../../../../services/api/apiClient.js'

export const BIRTHDAY_WISHES_BASE = '/hr/birthday-wishes'
export const CELEBRATION_TYPES = Object.freeze({
  BIRTHDAY: 'BIRTHDAY',
  WORK_ANNIVERSARY: 'WORK_ANNIVERSARY',
})

// Sample employee data used for the simulation. These are NOT real employees.
const SIMULATED_COLLEAGUES = Object.freeze([
  {
    employeeNumber: 'SIM-001',
    fullName: 'Aisha Al-Saadi',
    emailAddress: 'simulated.aisha@example.invalid',
  },
  {
    employeeNumber: 'SIM-002',
    fullName: 'Omar Bin Rashid',
    emailAddress: 'simulated.omar@example.invalid',
  },
  {
    employeeNumber: 'SIM-003',
    fullName: 'Fatima Al-Khalifa',
    emailAddress: 'simulated.fatima@example.invalid',
  },
])

// Whether the dev environment has simulation enabled via env var.
const envSimulate =
  (typeof import.meta !== 'undefined' &&
    import.meta.env?.DEV === true &&
    import.meta.env?.VITE_SIMULATE_BIRTHDAYS === 'true') ||
  false

// Whether simulation is enabled via URL query parameter (dev only).
function urlSimulateEnabled() {
  if (typeof window === 'undefined') return false
  if (typeof import.meta !== 'undefined' && import.meta.env?.DEV !== true) return false
  try {
    const params = new URLSearchParams(window.location.search)
    return params.get('zrvSimulateBirthdays') === '1'
  } catch {
    return false
  }
}

// Whether the simulated-wish mode is active (dev only).
export function isSimulateMode() {
  return (
    typeof import.meta !== 'undefined' &&
    import.meta.env?.DEV === true &&
    (envSimulate || urlSimulateEnabled())
  )
}

// How many colleagues to simulate (1, 2, 3, or 0).
function simulateCount() {
  let count = 1
  try {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search)
      const q = params.get('zrvSimulateCount')
      if (q) count = parseInt(q, 10)
    }
  } catch {
    // ignore
  }
  if (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SIMULATE_BIRTHDAYS_COUNT) {
    count = parseInt(import.meta.env.VITE_SIMULATE_BIRTHDAYS_COUNT, 10)
  }
  if (!Number.isFinite(count) || count < 0) count = 0
  if (count > SIMULATED_COLLEAGUES.length) count = SIMULATED_COLLEAGUES.length
  return count
}

function typeLabel(wishType) {
  return wishType === CELEBRATION_TYPES.WORK_ANNIVERSARY ? 'anniversary' : 'birthday'
}

export const birthdayWishesService = {
  async getTodayBirthdays(excludeEmpNo, { signal } = {}) {
    if (isSimulateMode()) {
      const count = simulateCount()
      const list = SIMULATED_COLLEAGUES.slice(0, count).map((c) => ({
        ...c,
        celebrationType: CELEBRATION_TYPES.BIRTHDAY,
      }))
      return list.filter((e) => e.employeeNumber !== excludeEmpNo)
    }
    const { data } = await apiClient.get(`${BIRTHDAY_WISHES_BASE}/today`, {
      params: { exclude: excludeEmpNo },
      signal,
    })
    return Array.isArray(data?.employees) ? data.employees : []
  },

  async getTodayAnniversaries(excludeEmpNo, { signal } = {}) {
    if (isSimulateMode()) return []
    const { data } = await apiClient.get(`${BIRTHDAY_WISHES_BASE}/today-anniversaries`, {
      params: { exclude: excludeEmpNo },
      signal,
    })
    return Array.isArray(data?.employees) ? data.employees : []
  },

  // Returns both celebration kinds for the colleague pop-up.
  async getTodayCelebrations(excludeEmpNo, { signal } = {}) {
    if (isSimulateMode()) {
      return this.getTodayBirthdays(excludeEmpNo, { signal })
    }
    const { data } = await apiClient.get(`${BIRTHDAY_WISHES_BASE}/today-celebrations`, {
      params: { exclude: excludeEmpNo },
      signal,
    })
    return Array.isArray(data?.employees) ? data.employees : []
  },

  async sendWish(
    {
      senderEmployeeNumber,
      birthdayEmployeeNumber,
      recipientEmployeeNumber,
      celebrationType = CELEBRATION_TYPES.BIRTHDAY,
      message,
    },
    { signal } = {},
  ) {
    if (isSimulateMode()) {
      // Simulate success without hitting the server or sending any email.
      return { success: true, emailSent: false, simulated: true }
    }
    const recipient = recipientEmployeeNumber ?? birthdayEmployeeNumber
    const { data } = await apiClient.post(
      `${BIRTHDAY_WISHES_BASE}/send`,
      {
        senderEmployeeNumber,
        birthdayEmployeeNumber: recipient,
        recipientEmployeeNumber: recipient,
        celebrationType,
        message,
      },
      { signal },
    )
    return data
  },

  async getReceivedWishes(empNo, { signal, celebrationType } = {}) {
    if (isSimulateMode()) {
      const count = simulateCount()
      const type = celebrationType || CELEBRATION_TYPES.BIRTHDAY
      // Return simulated wishes in dev only
      const list = SIMULATED_COLLEAGUES.slice(0, count).map((c) => ({
        employeeNumber: c.employeeNumber,
        fullName: c.fullName,
        // Simulate a wish from another simulated colleague
        simulatedWish: true,
        wishType: type,
        message: `Happy ${typeLabel(type)}! Best wishes from ${c.fullName}`,
        date: new Date().toISOString(),
      }))
      return list.filter((e) => e.employeeNumber !== empNo)
    }
    const params = { empNo }
    if (celebrationType) params.type = celebrationType
    const { data } = await apiClient.get(`${BIRTHDAY_WISHES_BASE}/received-wishes`, {
      params,
      signal,
    })
    return Array.isArray(data?.wishes) ? data.wishes : []
  },

  async markReceivedWishesRead(empNo, { signal, celebrationType } = {}) {
    if (isSimulateMode()) {
      return { success: true, updatedCount: 0 }
    }
    const body = {}
    if (celebrationType) body.type = celebrationType
    const { data } = await apiClient.post(
      `${BIRTHDAY_WISHES_BASE}/received-wishes/mark-read`,
      body,
      { signal },
    )
    return data
  },
}
