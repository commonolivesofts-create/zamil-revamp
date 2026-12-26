// The entrance in numbers: one building-relative frame shared by the offline renders
// (scripts/login-entrance) and the live scene. Units are metres. `x` runs along the
// entrance front, `y` into the building and height is up; the front glass is at y = 0.
import views from './views.json' with { type: 'json' }

export const EYE_HEIGHT = views.eyeHeight
// Index 0 is the original login photograph; the rest are path-traced views along the walk.
export const VIEWS = Object.freeze(views.views)
export const PHOTO = VIEWS[0]

export const DOOR = Object.freeze({ left: -1.18, right: 0.95, bottom: 0.02, top: 3.3 })
export const DOOR_CENTRE = (DOOR.left + DOOR.right) / 2

// The lobby wall display that shows the live application.
export const DISPLAY = Object.freeze({
  y: 4.835,
  centreX: 0,
  centreHeight: 1.71,
  maxWidth: 4,
  maxHeight: 2.25,
})

const END_VERTICAL_FOV = (50 * Math.PI) / 180
const WALK_START = [PHOTO.x, PHOTO.y]
const WALK_BEND_A = [11.5, -9.5]
const WALK_BEND_B = [DOOR_CENTRE, -9]
const WALK_DOOR = [DOOR_CENTRE, -1.5]
const LOOK_TARGET = [DOOR_CENTRE, 2.5]

const clamp01 = (value) => Math.min(1, Math.max(0, value))
export const lerp = (a, b, t) => a + (b - a) * t
export const smooth = (a, b, value) => {
  const t = clamp01((value - a) / (b - a))
  return t * t * t * (t * (t * 6 - 15) + 10)
}

// The display takes the viewport's shape, so the page on it is never stretched or cropped.
export function displaySize(aspect) {
  const height = Math.min(DISPLAY.maxHeight, DISPLAY.maxWidth / aspect)
  return { width: height * aspect, height }
}

function bezier(t) {
  const u = 1 - t
  const [a, b, c, d] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]
  return [0, 1].map(
    (i) => a * WALK_START[i] + b * WALK_BEND_A[i] + c * WALK_BEND_B[i] + d * WALK_DOOR[i],
  )
}

// Arc-length table: easing is applied to distance walked, so the pace stays even
// around the bend and through the doorway.
const CURVE_STEPS = 160
const curve = (() => {
  const points = [bezier(0)]
  const lengths = [0]
  for (let i = 1; i <= CURVE_STEPS; i += 1) {
    const point = bezier(i / CURVE_STEPS)
    const previous = points[i - 1]
    lengths.push(lengths[i - 1] + Math.hypot(point[0] - previous[0], point[1] - previous[1]))
    points.push(point)
  }
  return { points, lengths, total: lengths[CURVE_STEPS] }
})()

export const CURVE_LENGTH = curve.total

function pointAt(distance) {
  if (distance >= curve.total) return [DOOR_CENTRE, WALK_DOOR[1] + distance - curve.total]
  const at = Math.max(0, distance)
  let i = 1
  while (curve.lengths[i] < at) i += 1
  const t = (at - curve.lengths[i - 1]) / (curve.lengths[i] - curve.lengths[i - 1])
  return [0, 1].map((k) => lerp(curve.points[i - 1][k], curve.points[i][k], t))
}

// Where along the walk each view was rendered; the photograph is the start.
export const VIEW_DISTANCES = Object.freeze(
  VIEWS.map((view) => {
    if (view.y >= WALK_DOOR[1]) return curve.total + view.y - WALK_DOOR[1]
    let best = 0
    curve.points.forEach((point, i) => {
      const gap = Math.hypot(point[0] - view.x, point[1] - view.y)
      const current = Math.hypot(curve.points[best][0] - view.x, curve.points[best][1] - view.y)
      if (gap < current) best = i
    })
    return curve.lengths[best]
  }),
)

// A walk that gathers pace across the forecourt, steadies at the doors and settles.
const PACE = [
  [0, 0],
  [0.18, 0.1],
  [0.45, 0.5],
  [0.7, 0.8],
  [0.86, 0.935],
  [1, 1],
]
const PACE_SLOPES = PACE.map((key, i) => {
  if (i === 0 || i === PACE.length - 1) return 0
  const [previous, next] = [PACE[i - 1], PACE[i + 1]]
  const [h0, h1] = [key[0] - previous[0], next[0] - key[0]]
  const [d0, d1] = [(key[1] - previous[1]) / h0, (next[1] - key[1]) / h1]
  // Fritsch-Carlson weighted harmonic mean: smooth and never moves backwards.
  return (3 * (h0 + h1)) / ((2 * h1 + h0) / d0 + (h1 + 2 * h0) / d1)
})
export function pace(time) {
  const t = clamp01(time)
  let i = 1
  while (i < PACE.length - 1 && PACE[i][0] < t) i += 1
  const [[x0, y0], [x1, y1]] = [PACE[i - 1], PACE[i]]
  const h = x1 - x0
  const u = (t - x0) / h
  return (
    y0 * (1 + 2 * u) * (1 - u) ** 2 +
    h * PACE_SLOPES[i - 1] * u * (1 - u) ** 2 +
    y1 * u * u * (3 - 2 * u) +
    h * PACE_SLOPES[i] * u * u * (u - 1)
  )
}

// How the CSS `background-size: cover` photograph sits in the viewport, as a camera:
// focal length and principal point in CSS pixels.
export function photoFraming({ width, height, positionX = 0.38, positionY = 0.5 }) {
  const scale = Math.max(width / PHOTO.w, height / PHOTO.h)
  return {
    focal: PHOTO.f * scale,
    px: (width - PHOTO.w * scale) * positionX + PHOTO.px * scale,
    py: (height - PHOTO.h * scale) * positionY + PHOTO.py * scale,
  }
}

// Camera for a normalised time. At 0 it reproduces the login background exactly; at 1
// the display fills the viewport exactly.
export function cameraAt(time, viewport) {
  const { width, height } = viewport
  const display = displaySize(width / height)
  const endFocal = height / 2 / Math.tan(END_VERTICAL_FOV / 2)
  const endY = DISPLAY.y - display.height / 2 / Math.tan(END_VERTICAL_FOV / 2)
  const total = curve.total + endY - WALK_DOOR[1]
  const progress = pace(time)
  const distance = progress * total
  const [walkX, y] = pointAt(distance)

  const lookYaw = Math.atan2(LOOK_TARGET[0] - walkX, Math.max(4, LOOK_TARGET[1] - y))
  const settle = smooth(0.62, 1, progress)
  const framing = smooth(0, 0.6, progress)
  const start = photoFraming(viewport)
  // A trace of footfall, gone at both ends so the matched frames stay exact.
  const step = Math.sin(distance * 1.5) * 0.011 * Math.sin(Math.PI * progress)
  return {
    x: lerp(walkX, DISPLAY.centreX, settle),
    y,
    height: lerp(EYE_HEIGHT, DISPLAY.centreHeight, settle) + step,
    yaw: lerp(PHOTO.yaw, lookYaw, smooth(0, 0.42, progress)) * (1 - settle),
    focal: lerp(start.focal, endFocal, framing),
    px: lerp(start.px, width / 2, framing),
    py: lerp(start.py, height / 2, framing),
    distance,
    progress,
  }
}

// 0 closed, 1 fully open. Opening is tied to how near the visitor is, as on a real
// presence-sensed door, and the leaves are clear before the camera reaches them.
export function doorOpening(distance, delay = 0) {
  return smooth(curve.total - 12.5 + delay, curve.total - 1.6 + delay, distance)
}

// Projects a building point to CSS pixels.
export function project(camera, x, y, height) {
  const dx = x - camera.x
  const dy = y - camera.y
  const sin = Math.sin(camera.yaw)
  const cos = Math.cos(camera.yaw)
  const depth = dx * sin + dy * cos
  const right = dx * cos - dy * sin
  return {
    x: camera.px + (camera.focal * right) / depth,
    y: camera.py - (camera.focal * (height - camera.height)) / depth,
    depth,
  }
}

// CSS matrix3d placing a width x height element exactly on the projected display.
export function displayMatrix(camera, { width, height }) {
  const size = displaySize(width / height)
  const x0 = DISPLAY.centreX - size.width / 2
  const top = DISPLAY.centreHeight + size.height / 2
  const unit = size.width / width // metres per CSS pixel
  const sin = Math.sin(camera.yaw)
  const cos = Math.cos(camera.yaw)
  const dx = x0 - camera.x
  const dy = DISPLAY.y - camera.y
  // Homogeneous screen position of element pixel (u, v), linear in u and v.
  const w0 = dx * sin + dy * cos
  const wu = unit * sin
  const h = [
    [
      camera.focal * (unit * cos) + camera.px * wu,
      0,
      camera.focal * (dx * cos - dy * sin) + camera.px * w0,
    ],
    [camera.py * wu, camera.focal * unit, camera.focal * (camera.height - top) + camera.py * w0],
    [wu, 0, w0],
  ].map((row) => row.map((value) => value / w0))
  return [
    ...[h[0][0], h[1][0], 0, h[2][0]],
    ...[h[0][1], h[1][1], 0, h[2][1]],
    ...[0, 0, 1, 0],
    ...[h[0][2], h[1][2], 0, h[2][2]],
  ]
}
