// Sign-in transition: the camera must start on the login photograph and end exactly on the
// page, and it must play only for a person who has just signed in.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, stat } from 'node:fs/promises'
import {
  DISPLAY,
  DOOR,
  PHOTO,
  VIEW_DISTANCES,
  VIEWS,
  cameraAt,
  displayMatrix,
  displaySize,
  doorOpening,
  pace,
  photoFraming,
  project,
} from '../src/features/login-entrance/entranceSpace.js'
import { holdPage } from '../src/features/login-entrance/pageHold.js'
import { isInteractiveSignIn } from '../src/features/login-entrance/isInteractiveSignIn.js'

const feature = new URL('../src/features/login-entrance/', import.meta.url)
const read = (path) => readFile(new URL(path, feature), 'utf8')
const viewports = [
  { width: 1920, height: 1080 },
  { width: 1366, height: 768 },
  { width: 3440, height: 1440 },
  { width: 820, height: 1180, positionX: 0.42 },
  { width: 390, height: 844, positionX: 0.35 },
]
const near = (actual, expected, tolerance, label) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: ${actual} vs ${expected}`)

test('the first frame is the login photograph, framed as CSS background-size: cover', () => {
  for (const viewport of viewports) {
    const camera = cameraAt(0, viewport)
    const framing = photoFraming(viewport)
    assert.equal(camera.x, PHOTO.x)
    assert.equal(camera.y, PHOTO.y)
    assert.equal(camera.yaw, PHOTO.yaw)
    for (const key of ['focal', 'px', 'py']) assert.equal(camera[key], framing[key])
    // The canopy corner is at (637.6, 613.6) in the photograph.
    const scale = Math.max(viewport.width / PHOTO.w, viewport.height / PHOTO.h)
    const corner = project(camera, 2.36, -0.02, 4.285)
    const left = (viewport.width - PHOTO.w * scale) * (viewport.positionX ?? 0.38)
    const top = (viewport.height - PHOTO.h * scale) * 0.5
    near((corner.x - left) / scale, 637.6, 2, 'canopy corner x')
    near((corner.y - top) / scale, 613.6, 2, 'canopy corner y')
  }
})

test('the last frame shows the page at exactly its own size and position', () => {
  for (const viewport of viewports) {
    const matrix = displayMatrix(cameraAt(1, viewport), viewport)
    const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
    matrix.forEach((value, i) => near(value, identity[i], 1e-6, `matrix[${i}]`))
  }
})

test('the page is mapped onto the same four corners as the display in the scene', () => {
  for (const viewport of viewports) {
    const { width, height } = viewport
    const size = displaySize(width / height)
    assert.ok(size.width <= DISPLAY.maxWidth + 1e-9 && size.height <= DISPLAY.maxHeight + 1e-9)
    for (const time of [0.3, 0.5, 0.7, 0.9]) {
      const camera = cameraAt(time, viewport)
      const m = displayMatrix(camera, viewport)
      for (const [u, v] of [
        [0, 0],
        [width, 0],
        [0, height],
        [width, height],
      ]) {
        const w = m[3] * u + m[7] * v + m[15]
        const corner = project(
          camera,
          DISPLAY.centreX + (u / width - 0.5) * size.width,
          DISPLAY.y,
          DISPLAY.centreHeight + (0.5 - v / height) * size.height,
        )
        near((m[0] * u + m[4] * v + m[12]) / w, corner.x, 1e-6, 'corner x')
        near((m[1] * u + m[5] * v + m[13]) / w, corner.y, 1e-6, 'corner y')
      }
    }
  }
})

test('the walk never reverses, turns smoothly and passes between the open doors', () => {
  const viewport = viewports[0]
  let previous = cameraAt(0, viewport)
  for (let i = 1; i <= 360; i += 1) {
    const camera = cameraAt(i / 360, viewport)
    assert.ok(camera.distance >= previous.distance, 'moves forward')
    assert.ok(Math.abs(camera.yaw - previous.yaw) < 0.02, 'no sudden turn')
    if (camera.y > -1.1 && camera.y < 1.3) {
      assert.ok(camera.x > DOOR.left + 0.6 && camera.x < DOOR.right - 0.6, 'inside the doorway')
    }
    // The leaves swing 1 m inwards: they are fully open before the camera is near them.
    if (camera.y > -1.5) assert.equal(doorOpening(camera.distance, 0.35), 1)
    previous = camera
  }
  assert.equal(doorOpening(0), 0)
  assert.equal(pace(0), 0)
  assert.equal(pace(1), 1)
})

test('the rendered views are ordered along the walk', () => {
  assert.equal(VIEW_DISTANCES[0], 0)
  VIEW_DISTANCES.slice(1).forEach((value, i) => assert.ok(value > VIEW_DISTANCES[i]))
  assert.ok(cameraAt(1, viewports[0]).distance > VIEW_DISTANCES.at(-1))
})

test('only a completed sign-in plays the entrance', () => {
  const authenticated = { status: 'authenticated', notice: null }
  assert.equal(isInteractiveSignIn({ status: 'guest', notice: null }, authenticated), true)
  assert.equal(
    isInteractiveSignIn({ status: 'guest', notice: 'session_expired' }, authenticated),
    true,
  )
  assert.equal(isInteractiveSignIn({ status: 'mfa_required', notice: null }, authenticated), true)
  // Page reloads, background session recovery, a refused sign-in and an MFA step do not.
  assert.equal(isInteractiveSignIn({ status: 'loading', notice: null }, authenticated), false)
  assert.equal(
    isInteractiveSignIn({ status: 'guest', notice: 'service_recovering' }, authenticated),
    false,
  )
  assert.equal(isInteractiveSignIn(authenticated, authenticated), false)
  for (const status of ['guest', 'mfa_required', 'error']) {
    assert.equal(isInteractiveSignIn({ status: 'guest', notice: null }, { status }), false)
  }
})

test('the login background is the picture the walk starts from', async () => {
  const path = '/assets/zamil-plastics-entrance.webp'
  const css = await read('../../styles/auth.css')
  const layout = await read('../../layouts/AuthLayout.jsx')
  assert.ok(css.includes(`url('${path}')`))
  assert.ok(layout.includes(`'${path}'`))
  const { size } = await stat(new URL(`../../../public${path}`, feature))
  assert.ok(size > 0 && size < 500 * 1024, `${Math.round(size / 1024)} KB`)
})

test('the transition stays optional, private and out of the sign-in bundle', async () => {
  const transition = await read('entranceTransition.js')
  assert.match(transition, /shouldReduceMotion\(\)/)
  assert.match(transition, /import\('\.\/entranceScene\.js'\)/)
  assert.doesNotMatch(transition, /from 'three'|from '\.\/entranceScene/)
  // The copied sign-in screen redraws a password as dots instead of copying it.
  assert.match(transition, /type === 'password' \? '•'\.repeat\(value\.length\) : value/)
  const watcher = await read('LoginEntrance.jsx')
  assert.doesNotMatch(watcher, /signIn\(|verifyMfa|authService|navigate\(/)
})

test('only the visitor cuts the walk short, with the Skip button or Esc', async () => {
  const transition = await read('entranceTransition.js')
  assert.match(transition, /createElement\('button'\)/)
  assert.match(transition, /skipButton\.type = 'button'/)
  assert.match(transition, /skipButton\.addEventListener\('click', skip\)/)
  assert.match(transition, /if \(event\.key !== 'Escape'\) return/)
  // A stray click, the Enter that sent the form or a glance at another tab do not.
  assert.doesNotMatch(transition, /pointerdown|'Enter'|saveData/)
  assert.doesNotMatch(transition, /'hidden'\) finish\(\)/)
  // A sign-in that arrives before the scene was prepared prepares it then.
  const play = transition.slice(transition.indexOf('export function playEntrance'))
  assert.ok(play.indexOf('prepareEntrance()') < play.indexOf('const entry = prepared'))
  // The button is gone before the page fills the screen.
  const walk = transition.slice(transition.indexOf('const walk = (scene)'))
  assert.match(walk, /createSkipButton\(\)/)
  const until = Number(transition.match(/SKIP_BUTTON_UNTIL = ([\d.]+)/)[1])
  const fade = Number(transition.match(/SKIP_BUTTON_FADE_MS = (\d+)/)[1])
  const length = Number(transition.match(/WALK_MS = (\d+)/)[1])
  assert.ok(until * length + fade < 0.9 * length)
  // It plays every time: nothing is remembered between sign-ins.
  assert.doesNotMatch(transition, /localStorage|sessionStorage|document\.cookie/)
})

test('the page is held still during the walk and set going again after it', () => {
  const animation = (timing, playState = 'running') => ({
    playState,
    playbackRate: 1,
    currentTime: 0,
    effect: { getComputedTiming: () => ({ delay: 0, duration: 1000, iterations: 1, ...timing }) },
    finish() {
      this.playState = 'finished'
    },
  })
  const once = animation({})
  const loop = animation({ iterations: Infinity, duration: 8000, delay: 500 })
  const quick = Object.assign(animation({ iterations: Infinity }), { playbackRate: 2 })
  const paused = animation({ iterations: Infinity }, 'paused')
  const late = animation({})
  const running = [once, loop, quick, paused]
  const held = holdPage({ getAnimations: () => running })
  held.update(0)
  assert.equal(once.playState, 'finished')
  assert.deepEqual([loop.playbackRate, loop.currentTime], [0, 4500])
  assert.equal(paused.playbackRate, 1)
  running.push(late)
  held.update(100)
  assert.equal(late.playState, 'running')
  held.update(250)
  assert.equal(late.playState, 'finished')
  held.release()
  assert.deepEqual([loop.playbackRate, quick.playbackRate], [1, 2])
})

test('the sign-in panel is placed below the company sign in the photograph', async () => {
  const css = await read('../../styles/auth.css')
  const scale = css.match(/--login-photo-scale: max\(100vw \/ (\d+), 100vh \/ (\d+)\)/)
  assert.deepEqual([Number(scale[1]), Number(scale[2])], [PHOTO.w, PHOTO.h])
  assert.match(css, /--login-sign-bottom: calc\(50vh - 191 \* var\(--login-photo-scale\)\)/)
  assert.match(css, /max\(50vh - 212px, var\(--login-sign-bottom\) \+ 16px\)/)
})

test('the assets stay small enough to load while signing in', async () => {
  const files = [
    ...VIEWS.map((_, index) => `assets/view-${index}.webp`),
    'assets/entrance-geometry.bin',
  ]
  let total = 0
  for (const file of files) total += (await stat(new URL(file, feature))).size
  assert.ok(total < 2.5 * 1024 * 1024, `${Math.round(total / 1024)} KB`)
})
