import test from 'node:test'
import assert from 'node:assert/strict'
import { positionNotificationPanel } from '../src/features/workflow-manager-v2/wf2NotificationLayout.js'

test('notification panel aligns to the trigger and stays inside a desktop viewport', () => {
  const position = positionNotificationPanel(
    { left: 1200, right: 1260, top: 40, bottom: 72 },
    416,
    420,
    1280,
    800,
  )

  assert.deepEqual(position, { left: 844, top: 80, maxHeight: 460 })
  assert.ok(position.left >= 8)
  assert.ok(position.left + 416 <= 1272)
})

test('notification panel stays compact when the notification list exceeds the popup height', () => {
  const position = positionNotificationPanel(
    { left: 600, right: 640, top: 40, bottom: 72 },
    416,
    900,
    1280,
    800,
  )

  assert.equal(position.maxHeight, 460)
  assert.ok(position.maxHeight < 500)
})

test('notification panel opens above the trigger when the lower viewport space is short', () => {
  const trigger = { left: 300, right: 340, top: 740, bottom: 772 }
  const position = positionNotificationPanel(trigger, 416, 500, 1000, 800)

  assert.equal(position.left, 0 + 8)
  assert.equal(position.top + Math.min(500, position.maxHeight), trigger.top - 8)
  assert.ok(position.top >= 8)
})

test('notification panel caps its height and edge gutters in a short narrow viewport', () => {
  const position = positionNotificationPanel(
    { left: 260, right: 300, top: 20, bottom: 52 },
    304,
    700,
    320,
    240,
  )

  assert.equal(position.left, 8)
  assert.equal(position.top, 60)
  assert.equal(position.maxHeight, 172)
  assert.ok(position.top + position.maxHeight <= 232)
})
