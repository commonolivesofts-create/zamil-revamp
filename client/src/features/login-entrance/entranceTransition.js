// Plays the sign-in transition over the already-mounted application: the sign-in card
// fades, the camera walks through the entrance, and the live page, shown on the lobby
// display, grows until it is the viewport. It only decorates a navigation that has
// already happened: every failure path simply uncovers the page.
import { shouldReduceMotion } from '@/features/dashboard/useDashboardMotion.js'
import { cameraAt, displayMatrix, project, DISPLAY } from './entranceSpace.js'
import { holdPage } from './pageHold.js'
import './login-entrance.css'

const CARD_FADE_MS = 620
const WALK_DELAY_MS = 320
// The page mounts while the card fades. The camera sets off once that work is over, seen as a
// run of even frames, so the first steps are never uneven.
const SETTLED_FRAMES = 5
const SETTLED_FRAME_MS = 36
const MAX_WALK_DELAY_MS = 1100
const WALK_MS = 4900
const PLAIN_FADE_MS = 380
const SKIP_FADE_MS = 260
// The Skip button comes in once the card is out of the way and leaves before the page
// arrives, so it never sits on the finished dashboard.
const SKIP_BUTTON_DELAY_MS = 1000
const SKIP_BUTTON_FADE_MS = 320
const SKIP_BUTTON_UNTIL = 0.8 // share of the walk
// A sign-in faster than the assets waits for them on the unchanged sign-in screen, with the
// Skip button at hand. Only a connection slower than this goes without the walk.
const READY_LIMIT_MS = 6000
// A stalled frame slows the walk down instead of making the camera jump.
const MAX_FRAME_STEP_MS = 42
const WATCHDOG_MS = 12000 // of the walk, counted while the tab is in view
const MAX_PIXEL_RATIO = 1.5
// Frames taking an eighth longer than the screen allows are being dropped here and there.
const SLOW_FRAME = 1.125
const FASTEST_SCREEN_MS = 1000 / 60 // smooth enough: faster screens do not cost sharpness
const LOWEST_PIXEL_RATIO = 0.6
const SAMPLE_FRAMES = 14

let prepared = null
let active = null

// Loads and warms the scene. Idempotent, and a failure only means the plain fade is used.
export function prepareEntrance() {
  if (prepared || shouldReduceMotion()) return
  const controller = new AbortController()
  const entry = { controller, scene: null }
  entry.promise = import('./entranceScene.js')
    .then(({ createEntranceScene }) => createEntranceScene({ signal: controller.signal }))
    .then((scene) => {
      if (controller.signal.aborted) {
        scene.dispose()
        return null
      }
      entry.scene = scene
      return scene
    })
    .catch(() => {
      // A dropped connection must not cost the next sign-in its entrance.
      if (prepared === entry) prepared = null
      return null
    })
  prepared = entry
}

// Frees the GPU memory when the visitor leaves the sign-in pages without signing in.
export function releaseEntrance() {
  if (!prepared) return
  prepared.controller.abort()
  prepared.scene?.dispose()
  prepared = null
}

// A still copy of the sign-in screen, taken just before the router removes it. Field
// contents are never copied: a password is redrawn as the same number of dots.
export function captureSignInScreen() {
  const page = document.querySelector('.zrv-auth-page')
  if (!page) return null
  const rect = page.getBoundingClientRect()
  const [x, y] = getComputedStyle(page, '::before')
    .backgroundPosition.split(' ')
    .map((value) => (value.endsWith('%') ? Number.parseFloat(value) / 100 : Number.NaN))
  const copy = page.cloneNode(true)
  const fields = page.querySelectorAll('input')
  copy.querySelectorAll('input').forEach((input, i) => {
    const { type, value } = fields[i]
    input.type = 'text'
    input.removeAttribute('autocomplete')
    input.setAttribute('value', type === 'password' ? '•'.repeat(value.length) : value)
  })
  for (const node of [copy, ...copy.querySelectorAll('[id],[name],[for]')]) {
    for (const name of ['id', 'name', 'for']) node.removeAttribute(name)
  }
  return {
    copy,
    top: rect.top,
    height: rect.height,
    positionX: Number.isFinite(x) && page.classList.contains('auth-shell') ? x : undefined,
    positionY: Number.isFinite(y) && page.classList.contains('auth-shell') ? y : undefined,
  }
}

function scrollbarWidth() {
  const probe = document.createElement('div')
  probe.style.cssText = 'position:absolute;top:-99px;width:50px;height:50px;overflow:scroll'
  document.body.append(probe)
  const width = probe.offsetWidth - probe.clientWidth
  probe.remove()
  return width
}

const fade = (element, duration, easing = 'ease-out') =>
  element.animate([{ opacity: 1 }, { opacity: 0 }], { duration, easing, fill: 'forwards' })

export function playEntrance(signInScreen) {
  active?.finish()
  const root = document.getElementById('root')
  if (!root || !signInScreen) return releaseEntrance()

  // Every sign-in plays it, including one that got here before anything was prepared.
  prepareEntrance()
  const entry = prepared
  prepared = null

  const overlay = document.createElement('div')
  overlay.className = 'zrv-entrance'
  const card = document.createElement('div')
  card.className = 'zrv-entrance__sign-in'
  card.setAttribute('aria-hidden', 'true')
  card.inert = true
  card.style.top = `${signInScreen.top}px`
  card.style.height = `${signInScreen.height}px`
  card.append(signInScreen.copy)
  const status = document.createElement('p')
  status.className = 'sr-only'
  status.setAttribute('role', 'status')
  overlay.append(card, status)
  document.body.append(overlay)
  status.textContent = 'Signed in. Opening your workspace.'

  const html = document.documentElement
  html.classList.add('zrv-entrance-active')
  root.inert = true

  let finished = false
  let frame = 0
  let limitTimer = 0
  let watchdog = 0
  let skipping = false
  let previous = 0 // time of the last frame; 0 when there is none to measure from
  let page = null
  const timers = []

  const finish = () => {
    if (finished) return
    finished = true
    active = null
    window.cancelAnimationFrame(frame)
    window.clearTimeout(limitTimer)
    window.clearTimeout(watchdog)
    timers.forEach((timer) => window.clearTimeout(timer))
    document.removeEventListener('keydown', onKeyDown, true)
    document.removeEventListener('visibilitychange', onVisibility)
    html.classList.remove('zrv-entrance-active', 'zrv-entrance-walking')
    for (const name of ['transform', 'width']) root.style.removeProperty(name)
    page?.release()
    root.inert = false
    overlay.remove()
    if (entry) {
      entry.controller.abort()
      // Releasing the GPU resources can wait until the page is interactive.
      const scene = entry.scene
      entry.scene = null
      if (scene) window.setTimeout(() => scene.dispose(), 400)
    }
  }

  const fadeOut = (duration) => {
    if (skipping || finished) return
    skipping = true
    window.cancelAnimationFrame(frame)
    window.clearTimeout(limitTimer)
    root.style.removeProperty('transform')
    fade(overlay, duration).finished.then(finish, finish)
  }
  const skip = () => fadeOut(SKIP_FADE_MS)

  // The visitor alone ends the entrance early: with this button or Esc, never by a stray click
  // or by the Enter that sent the form. The plain fade is over too soon to need one.
  let skipButton = null
  const createSkipButton = () => {
    if (skipButton) return
    skipButton = document.createElement('button')
    skipButton.type = 'button'
    skipButton.className = 'zrv-entrance__skip'
    skipButton.textContent = 'Skip'
    skipButton.setAttribute('aria-label', 'Skip animation')
    skipButton.addEventListener('click', skip)
    timers.push(window.setTimeout(showSkipButton, SKIP_BUTTON_DELAY_MS))
  }
  const showSkipButton = () => {
    if (finished || !skipButton || skipButton.isConnected) return
    overlay.append(skipButton)
    skipButton.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: SKIP_BUTTON_FADE_MS,
      easing: 'ease-out',
    })
  }
  const retireSkipButton = () => {
    if (!skipButton) return
    const button = skipButton
    skipButton = null
    if (button.isConnected) {
      fade(button, SKIP_BUTTON_FADE_MS).finished.then(
        () => button.remove(),
        () => {},
      )
    }
  }

  function onKeyDown(event) {
    if (event.key === 'Tab') {
      // Nothing else can take focus while the page is inert, so Tab goes to the button,
      // bringing it in early if need be, instead of leaving the document.
      event.preventDefault()
      showSkipButton()
      skipButton?.focus()
      return
    }
    if (event.key !== 'Escape') return
    event.preventDefault()
    skip()
  }
  // In a hidden tab the walk stands still, and goes on where it was when the tab returns.
  function watch() {
    window.clearTimeout(watchdog)
    if (document.visibilityState !== 'hidden') watchdog = window.setTimeout(finish, WATCHDOG_MS)
  }
  function onVisibility() {
    previous = 0
    watch()
  }
  document.addEventListener('keydown', onKeyDown, true)
  document.addEventListener('visibilitychange', onVisibility)
  watch()
  active = { finish }

  const walk = (scene) => {
    if (scene.isLost()) return fadeOut(PLAIN_FADE_MS)
    let pixelRatio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO)
    let viewport = null
    const measure = () => {
      viewport = {
        width: window.innerWidth,
        height: window.innerHeight,
        positionX: signInScreen.positionX,
        positionY: signInScreen.positionY,
      }
      scene.setSize(viewport.width, viewport.height, pixelRatio)
      // Reserve the page scrollbar now so nothing reflows when it appears.
      const scrolls = root.scrollHeight > viewport.height
      root.style.width = `${viewport.width - (scrolls ? scrollbarWidth() : 0)}px`
    }
    let measured = ''
    const key = () => `${window.innerWidth}x${window.innerHeight}x${pixelRatio}`
    const measureIfNeeded = () => {
      if (key() === measured) return false
      measure()
      measured = key()
      return true
    }

    html.classList.add('zrv-entrance-walking')
    scene.canvas.className = 'zrv-entrance__canvas'
    scene.canvas.setAttribute('aria-hidden', 'true')
    overlay.prepend(scene.canvas)
    createSkipButton()
    watch()
    page = holdPage(root)

    let elapsed = 0
    let waited = 0
    let even = 0
    let interval = FASTEST_SCREEN_MS // of this screen, learnt from the even frames
    let walking = false
    let samples = 0
    let sampled = 0
    let before = null // frame time and resolution ahead of the last reduction
    let adapting = true
    const draw = (now) => {
      if (finished || skipping) return
      if (scene.isLost()) return fadeOut(SKIP_FADE_MS)
      const step = previous ? now - previous : 0
      previous = now
      if (walking) elapsed += Math.min(step, MAX_FRAME_STEP_MS)
      else {
        waited += step
        even = step > 0 && step < SETTLED_FRAME_MS ? even + 1 : 0
        if (even > 0) interval = Math.max(FASTEST_SCREEN_MS, (interval * (even - 1) + step) / even)
        walking = (waited >= WALK_DELAY_MS && even >= SETTLED_FRAMES) || waited >= MAX_WALK_DELAY_MS
      }

      page.update(now)

      const time = Math.min(1, elapsed / WALK_MS)
      // Trade resolution for smoothness on slow GPUs, judged while the camera is moving.
      // If fewer pixels do not help, the limit lies elsewhere (a 30 Hz screen, a busy
      // computer), so the sharpness comes back and stays.
      if (adapting && time > 0.02 && time < 0.7) {
        samples += 1
        sampled += step
        if (samples === SAMPLE_FRAMES) {
          const average = sampled / samples
          if (before && average > before.average * 0.93) {
            pixelRatio = before.pixelRatio
            adapting = false
          } else if (average > interval * SLOW_FRAME && pixelRatio > LOWEST_PIXEL_RATIO) {
            before = { average, pixelRatio }
            pixelRatio = Math.max(LOWEST_PIXEL_RATIO, pixelRatio * 0.8)
          } else before = null
          samples = 0
          sampled = 0
        }
      }
      if (time >= SKIP_BUTTON_UNTIL) retireSkipButton()
      const resized = measureIfNeeded()
      frame = window.requestAnimationFrame(draw)
      // Until the camera sets off, the first picture stands and the page has the GPU to itself.
      if (!walking && !resized) return

      const pose = cameraAt(time, viewport)
      const display = project(pose, DISPLAY.centreX, DISPLAY.y, DISPLAY.centreHeight)
      if (display.depth > 0)
        root.style.transform = `matrix3d(${displayMatrix(pose, viewport)
          .map((value) => value.toFixed(9))
          .join(',')})`
      scene.render(pose, viewport)
      if (time >= 1) finish()
    }
    // First frame now, under the card: it matches the login background exactly.
    draw(performance.now())
    fade(card, CARD_FADE_MS, 'cubic-bezier(.4,0,.2,1)').finished.then(
      () => card.remove(),
      () => {},
    )
  }

  if (!entry) return fadeOut(PLAIN_FADE_MS)
  if (entry.scene) return walk(entry.scene)
  createSkipButton()
  limitTimer = window.setTimeout(() => fadeOut(PLAIN_FADE_MS), READY_LIMIT_MS)
  entry.promise.then((scene) => {
    if (finished || skipping) return
    window.clearTimeout(limitTimer)
    if (scene) walk(scene)
    else fadeOut(PLAIN_FADE_MS)
  })
}

// Ends a running transition at once, for example when the session ends under it.
export function cancelEntrance() {
  active?.finish()
}
