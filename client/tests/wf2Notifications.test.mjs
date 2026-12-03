import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createWf2Service } from '../src/features/workflow-manager-v2/wf2Service.js'

describe('Workflow Manager V2 notifications client', () => {
  it('sends filters and parses the paginated notification response', async () => {
    const calls = []
    const client = {
      async get(path, options) {
        calls.push({ method: 'GET', path, options })
        return {
          data: [
            {
              notificationId: '23',
              instanceId: '52',
              stageId: '12',
              taskId: '18',
              eventCode: 'TASK_ASSIGNED',
              createdAt: '2026-12-01T10:00:00.000Z',
              readAt: null,
              formName: 'Purchase Request',
              reference: 'REQ-52',
              levelName: 'Supervisor',
              cycleNo: 1,
            },
          ],
          pagination: { page: 2, limit: 20, total: 21, totalPages: 2 },
        }
      },
    }
    const service = createWf2Service({ client })

    const result = await service.listNotifications(
      { page: 2, pageSize: 20, readStatus: 'UNREAD', category: 'APPROVALS' },
      { signal: 'request-signal' },
    )

    assert.equal(calls[0].path, '/workflow-v2/notifications')
    assert.deepEqual(calls[0].options.params, {
      page: 2,
      pageSize: 20,
      readStatus: 'UNREAD',
      category: 'APPROVALS',
    })
    assert.equal(calls[0].options.signal, 'request-signal')
    assert.equal(result.items[0].eventCode, 'TASK_ASSIGNED')
    assert.equal(result.items[0].reference, 'REQ-52')
    assert.equal(result.pagination.totalPages, 2)
  })

  it('marks all notifications read through the authenticated write endpoint', async () => {
    const calls = []
    const client = {
      async post(path, body) {
        calls.push({ path, body })
        return { data: { updatedCount: 4 } }
      },
    }
    const service = createWf2Service({ client })

    assert.equal(await service.markAllNotificationsRead(), 4)
    assert.deepEqual(calls, [{ path: '/workflow-v2/notifications/read-all', body: {} }])
  })
})
