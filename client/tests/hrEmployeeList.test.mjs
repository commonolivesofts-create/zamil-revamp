import assert from 'node:assert/strict'
import test from 'node:test'
import { createEmployeeList } from '../src/features/hr-employee-services/shared/employeeList.js'

test('a page abort does not cancel a shared employee-list request another page awaits', async () => {
  let resolveLoad
  let receivedOptions
  const service = createEmployeeList({
    load: (options) => {
      receivedOptions = options
      return new Promise((resolve) => {
        resolveLoad = resolve
      })
    },
  })
  const controller = new AbortController()
  const firstPage = service.list({ signal: controller.signal })
  controller.abort()
  const nextPage = service.list({ signal: new AbortController().signal })

  await Promise.resolve()
  assert.equal(firstPage, nextPage)
  assert.deepEqual(receivedOptions, {})
  resolveLoad([{ employeeNumber: '1001' }])
  assert.deepEqual(await nextPage, [{ employeeNumber: '1001' }])
})
