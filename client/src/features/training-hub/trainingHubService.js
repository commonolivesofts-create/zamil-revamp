// Training Hub API (/api/v1/training-hub on the main server) through the shared apiClient: the
// Zamil session, CSRF token, timeouts and error handling are the app's own. Every method resolves
// to the response `data`. Paths mirror the server routes one for one.
import { apiClient } from '@/services/api/apiClient.js'

export const TH_BASE = '/training-hub'

const id = (value) => {
  const n = Number(value)
  if (!Number.isSafeInteger(n) || n <= 0) throw new TypeError('Invalid Training Hub id')
  return n
}

/** Drops empty values so the server's strict query validation sees only real filters. */
const query = (values = {}) =>
  Object.fromEntries(
    Object.entries(values).filter(([, v]) => v !== undefined && v !== null && v !== ''),
  )

export function createTrainingHubService(client = apiClient) {
  const get = (path, params, signal) =>
    client.get(`${TH_BASE}${path}`, { params: query(params), signal }).then((r) => r.data)
  const post = (path, body = {}) => client.post(`${TH_BASE}${path}`, body).then((r) => r.data)
  const put = (path, body = {}) => client.put(`${TH_BASE}${path}`, body).then((r) => r.data)
  const del = (path) => client.delete(`${TH_BASE}${path}`).then((r) => r.data)

  return Object.freeze({
    // Me, lookups, notifications
    me: (signal) => get('/me', undefined, signal),
    lookups: (signal) => get('/lookups', undefined, signal),
    notifications: (signal) => get('/notifications', undefined, signal),
    markRead: (notificationId) =>
      post('/notifications/read', notificationId ? { id: id(notificationId) } : {}),

    // Catalog & sessions
    sessions: (filter, signal) => get('/sessions', filter, signal),
    catalog: (filter, signal) => get('/catalog', filter, signal),
    session: (sessionId, signal) => get(`/sessions/${id(sessionId)}`, undefined, signal),
    eligibility: (sessionId, personId, signal) =>
      get(`/sessions/${id(sessionId)}/eligibility`, { personId }, signal),
    createSession: (body) => post('/sessions', body),
    updateSession: (sessionId, body) => put(`/sessions/${id(sessionId)}`, body),
    cancelSession: (sessionId, comment) => post(`/sessions/${id(sessionId)}/cancel`, { comment }),

    // Requests & approvals (new requests are submitted through Workflow Manager V2)
    approvalMode: (signal) => get('/requests/approval-mode', undefined, signal),
    /**
     * Raises a training request: Workflow Manager V2 creates it and starts its approval in one
     * transaction (POST /workflow-v2/hubs/TRAINING_REQUEST). Resolves to { recordId }.
     */
    submitRequest: ({ personId, sessionId, reason }) =>
      client
        .post('/workflow-v2/hubs/TRAINING_REQUEST', {
          personId: id(personId),
          sessionId: id(sessionId),
          reason,
        })
        .then((r) => r.data),
    requests: (scope = 'mine', signal) => get('/requests', { scope }, signal),
    request: (requestId, signal) => get(`/requests/${id(requestId)}`, undefined, signal),
    withdraw: (requestId, comment) => post(`/requests/${id(requestId)}/withdraw`, { comment }),
    decide: (requestId, body) => post(`/requests/${id(requestId)}/decision`, body),
    bulkApprove: (ids) => post('/requests/bulk-approve', { ids: ids.map(id) }),
    approvals: (signal) => get('/approvals', undefined, signal),
    delegations: (all = false, signal) => get('/delegations', { all: all ? '1' : '' }, signal),
    createDelegation: (body) => post('/delegations', body),
    endDelegation: (delegationId) => del(`/delegations/${id(delegationId)}`),

    // Skills, team, gaps
    mySkills: (signal) => get('/skills/me', undefined, signal),
    personSkills: (personId, signal) => get(`/skills/person/${id(personId)}`, undefined, signal),
    assess: (body) => post('/skills/assess', body),
    team: (signal) => get('/team', undefined, signal),
    gaps: (positionId, signal) => get('/gaps', { positionId }, signal),

    // Job Skills Matrix
    positions: (signal) => get('/positions', undefined, signal),
    position: (positionId, signal) => get(`/positions/${id(positionId)}`, undefined, signal),
    createPosition: (body) => post('/positions', body),
    updatePosition: (positionId, body) => put(`/positions/${id(positionId)}`, body),
    deletePosition: (positionId) => del(`/positions/${id(positionId)}`),
    addPositionSkill: (positionId, body) => post(`/positions/${id(positionId)}/skills`, body),
    updatePositionSkill: (positionId, skillId, body) =>
      put(`/positions/${id(positionId)}/skills/${id(skillId)}`, body),
    removePositionSkill: (positionId, skillId) =>
      del(`/positions/${id(positionId)}/skills/${id(skillId)}`),
    replacePositionSkills: (positionId, body) =>
      post(`/positions/${id(positionId)}/skills/replace`, body),
    copyPosition: (positionId, body) => post(`/positions/${id(positionId)}/copy`, body),
    submitPosition: (positionId, body = {}) => post(`/positions/${id(positionId)}/submit`, body),
    decidePosition: (positionId, body) => post(`/positions/${id(positionId)}/decision`, body),
    matrix: (signal) => get('/matrix', undefined, signal),
    jobs: (signal) => get('/jobs', undefined, signal),
    saveJobs: (body) => put('/jobs', body),
    importJobs: (body) => post('/jobs/import', body),

    // Skills library
    library: (signal) => get('/library', undefined, signal),
    createCategory: (body) => post('/library/categories', body),
    updateCategory: (categoryId, body) => put(`/library/categories/${id(categoryId)}`, body),
    deleteCategory: (categoryId) => del(`/library/categories/${id(categoryId)}`),
    createSkill: (body) => post('/library/skills', body),
    updateSkill: (skillId, body) => put(`/library/skills/${id(skillId)}`, body),
    deleteSkill: (skillId) => del(`/library/skills/${id(skillId)}`),

    // Trainer & exams
    trainerSessions: (signal) => get('/trainer/sessions', undefined, signal),
    roster: (sessionId, signal) =>
      get(`/trainer/sessions/${id(sessionId)}/roster`, undefined, signal),
    saveAttendance: (sessionId, body) => put(`/trainer/sessions/${id(sessionId)}/attendance`, body),
    lockAttendance: (sessionId, body = {}) => post(`/trainer/sessions/${id(sessionId)}/lock`, body),
    exam: (sessionId, signal) => get(`/trainer/sessions/${id(sessionId)}/exam`, undefined, signal),
    createExam: (sessionId, body) => post(`/trainer/sessions/${id(sessionId)}/exam`, body),
    updateExam: (sessionId, body) => put(`/trainer/sessions/${id(sessionId)}/exam`, body),
    addQuestion: (sessionId, body) =>
      post(`/trainer/sessions/${id(sessionId)}/exam/questions`, body),
    updateQuestion: (sessionId, questionId, body) =>
      put(`/trainer/sessions/${id(sessionId)}/exam/questions/${id(questionId)}`, body),
    deleteQuestion: (sessionId, questionId) =>
      del(`/trainer/sessions/${id(sessionId)}/exam/questions/${id(questionId)}`),
    publishExam: (sessionId, publish = true) =>
      post(`/trainer/sessions/${id(sessionId)}/exam/publish`, { publish: Boolean(publish) }),
    savePractical: (sessionId, body) => put(`/trainer/sessions/${id(sessionId)}/practical`, body),
    releaseResults: (sessionId, body = {}) =>
      post(`/trainer/sessions/${id(sessionId)}/release`, body),

    // Learner
    assessments: (signal) => get('/assessments', undefined, signal),
    submitAssessment: (sessionId, body) => post(`/assessments/${id(sessionId)}/submit`, body),

    // Setup, integration, reports, audit
    rules: (signal) => get('/setup/rules', undefined, signal),
    saveRule: (code, body) => put(`/setup/rules/${encodeURIComponent(code)}`, body),
    settings: (signal) => get('/setup/settings', undefined, signal),
    saveSettings: (body) => put('/setup/settings', body),
    employees: (filter, signal) => get('/setup/employees', filter, signal),
    setEmployeePosition: (personId, positionId) =>
      put(`/setup/employees/${id(personId)}/position`, { positionId }),
    integrationStatus: (signal) => get('/integration/status', undefined, signal),
    runSync: (body = {}) => post('/integration/sync', body),
    reports: (filter, signal) => get('/reports', filter, signal),
    /** The requests CSV as a Blob (download with `saveBlob`). */
    requestsCsv: (filter) =>
      client
        .get(`${TH_BASE}/reports/requests.csv`, { params: query(filter), responseType: 'blob' })
        .then((r) => r.data),
    audit: (filter, signal) => get('/audit', filter, signal),
  })
}

export const trainingHubService = createTrainingHubService()

/** Saves a downloaded Blob under `filename` (same-origin object URL, revoked afterwards). */
export function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.rel = 'noopener'
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}
