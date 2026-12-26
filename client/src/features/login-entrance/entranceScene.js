// The live 3D scene behind the sign-in transition. Loaded on demand (it brings three.js)
// and prepared while the user is still signing in, so playing it never waits on anything.
import {
  AddEquation,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CustomBlending,
  CylinderGeometry,
  DepthTexture,
  DoubleSide,
  GLSL3,
  Group,
  LessEqualCompare,
  LinearFilter,
  LinearMipmapLinearFilter,
  LinearSRGBColorSpace,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MirroredRepeatWrapping,
  NearestFilter,
  NoBlending,
  NoColorSpace,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Texture,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  WebGLRenderer,
} from 'three'
import geometryUrl from './assets/entrance-geometry.bin?url'
import view0 from './assets/view-0.webp'
import view1 from './assets/view-1.webp'
import view2 from './assets/view-2.webp'
import view3 from './assets/view-3.webp'
import view4 from './assets/view-4.webp'
import view5 from './assets/view-5.webp'
import lobbySign from './assets/lobby-sign.webp'
import panes from './panes.json'
import {
  CURVE_LENGTH,
  DISPLAY,
  DOOR,
  EYE_HEIGHT,
  VIEW_DISTANCES,
  VIEWS,
  displaySize,
  doorOpening,
  lerp,
  smooth,
} from './entranceSpace.js'
import {
  SLOTS,
  backdropFragment,
  flatFragment,
  flatVertex,
  glassFragment,
  glassVertex,
  housingFragment,
  metalFragment,
  pictureFragment,
  signFragment,
  surfaceFragment,
  surfaceVertex,
} from './entranceShaders.js'

const NEAR = 0.05
const FAR = 300
const DEPTH_MAP_WIDTH = 2048 // as wide as the views, so what each saw ends where its picture does
const GEOMETRY_UNIT = 0.002 // entrance-geometry.bin stores positions as int16, 2 mm steps
const DOOR_SWING = (84 * Math.PI) / 180
const FRAME = 0.045
// Posts [x, y, height] in order around the roof, measured in the photograph.
const PERGOLA = [
  [-15.92, -3.39, 5.92],
  [-11.61, 1.89, 5.3],
  [-16.38, 2.05, 5.3],
  [-19.43, -3.52, 5.92],
]
const ASLEEP = [0.03, 0.09, 0.07] // the display before anyone has signed in
// The lobby sign with the margin its halo needs, around lettering 1.5 m wide.
const SIGN = { y: 4.938, height: 3.466, width: 1.875, tall: 0.967 }
const DISPLAY_STRENGTH = 2.2 // the display's light against the lobby's own
const COATING_FAR = 0.38
const COATING_NEAR = 0.07
const REFLECTION_SCALE = 1 / 3 // of the canvas, per side; the floors are never mirror-sharp

// Building frame (x, y into the building, height) to three.js (y up, -z into it).
const at = (x, y, height) => new Vector3(x, height, -y)

// Lets the browser handle input and paint between upload steps on the sign-in page.
const breathe = () =>
  new Promise((resolve) => {
    if (typeof window.requestIdleCallback === 'function')
      window.requestIdleCallback(resolve, { timeout: 250 })
    else window.setTimeout(resolve, 16)
  })

// An off-axis pinhole camera from a focal length and principal point in pixels.
function setPinhole(camera, { x, y, height, yaw, focal, px, py }, width, imageHeight) {
  camera.position.copy(at(x, y, height))
  camera.rotation.set(0, -yaw, 0)
  camera.updateMatrixWorld(true)
  const scale = NEAR / focal
  camera.projectionMatrix.makePerspective(
    -px * scale,
    (width - px) * scale,
    py * scale,
    (py - imageHeight) * scale,
    NEAR,
    FAR,
  )
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
}

async function loadImage(url, signal) {
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error(`Entrance asset failed to load (${response.status}).`)
  return createImageBitmap(await response.blob(), {
    imageOrientation: 'flipY',
    premultiplyAlpha: 'none',
    colorSpaceConversion: 'none',
  })
}

function imageTexture(bitmap, renderer, { wrapS, wrapT } = {}) {
  const texture = new Texture(bitmap)
  texture.colorSpace = NoColorSpace
  texture.flipY = false // ImageBitmaps are flipped while decoding
  texture.generateMipmaps = true
  texture.minFilter = LinearMipmapLinearFilter
  texture.magFilter = LinearFilter
  texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy())
  if (wrapS) texture.wrapS = wrapS
  if (wrapT) texture.wrapT = wrapT
  texture.needsUpdate = true
  return texture
}

function paneMesh([plane, from, to, offset, bottom, top], material) {
  const geometry = new PlaneGeometry(to - from, top - bottom)
  const mesh = new Mesh(geometry, material)
  const middle = (from + to) / 2
  if (plane === 'x') mesh.position.copy(at(middle, offset, (bottom + top) / 2))
  else {
    mesh.position.copy(at(offset, middle, (bottom + top) / 2))
    mesh.rotation.y = Math.PI / 2
  }
  mesh.updateMatrixWorld(true)
  return mesh
}

export async function createEntranceScene({ signal } = {}) {
  const canvas = document.createElement('canvas')
  // A software renderer would stutter through this; the caller then uses its plain fade.
  const context = canvas.getContext('webgl2', {
    alpha: true,
    antialias: true,
    premultipliedAlpha: true,
    failIfMajorPerformanceCaveat: true,
    powerPreference: 'high-performance',
  })
  if (!context) throw new Error('WebGL 2 is unavailable.')
  // A reset GPU context comes back empty. The images are gone by then, so a scene that has
  // ever lost its context is unusable and the caller falls back to the plain fade.
  let lost = false
  canvas.addEventListener('webglcontextlost', () => {
    lost = true
  })
  const renderer = new WebGLRenderer({ canvas, context })
  // Images are shown exactly as authored, so the first frame equals the CSS background.
  renderer.outputColorSpace = LinearSRGBColorSpace
  renderer.setClearColor(new Color(0, 0, 0), 0)
  renderer.autoClear = true

  const disposables = [renderer]
  const track = (item) => {
    disposables.push(item)
    return item
  }
  const dispose = () => {
    for (const item of disposables.reverse()) item.dispose()
    disposables.length = 0
    renderer.forceContextLoss()
  }

  try {
    // A browser that cannot draw the scene is known by now, before anything is downloaded.
    const [geometryData, ...bitmaps] = await Promise.all([
      fetch(geometryUrl, { signal }).then((response) => {
        if (!response.ok) throw new Error('Entrance geometry failed to load.')
        return response.arrayBuffer()
      }),
      ...[view0, view1, view2, view3, view4, view5, lobbySign].map((url) => loadImage(url, signal)),
    ])
    signal?.throwIfAborted()

    const textures = []
    for (const [i, bitmap] of bitmaps.entries()) {
      const mirrored = i === 0 ? MirroredRepeatWrapping : undefined
      const texture = track(
        imageTexture(bitmap, renderer, {
          wrapS: mirrored,
          wrapT: mirrored,
        }),
      )
      renderer.initTexture(texture)
      bitmap.close()
      textures.push(texture)
      await breathe()
      signal?.throwIfAborted()
    }
    const photo = textures[0]
    const signMask = textures[VIEWS.length]

    // ---- Geometry -----------------------------------------------------------------
    const quantized = new Int16Array(geometryData)
    const positions = new Float32Array(quantized.length)
    for (let i = 0; i < quantized.length; i += 1) positions[i] = quantized[i] * GEOMETRY_UNIT
    const building = track(new BufferGeometry())
    building.setAttribute('position', new BufferAttribute(positions, 3))

    // ---- One depth map per view ---------------------------------------------------
    const viewCamera = new PerspectiveCamera()
    const depthMaterial = track(new MeshBasicMaterial({ side: DoubleSide, colorWrite: false }))
    const depthScene = new Scene()
    depthScene.add(new Mesh(building, depthMaterial))
    const viewMatrices = []
    const depthTextures = []
    for (const view of VIEWS) {
      const width = DEPTH_MAP_WIDTH
      const height = Math.round((DEPTH_MAP_WIDTH * view.h) / view.w)
      const depthTexture = new DepthTexture(width, height)
      depthTexture.compareFunction = LessEqualCompare
      depthTexture.minFilter = LinearFilter
      depthTexture.magFilter = LinearFilter
      const target = track(
        new WebGLRenderTarget(width, height, {
          depthTexture,
          minFilter: NearestFilter,
          magFilter: NearestFilter,
        }),
      )
      setPinhole(viewCamera, { ...view, height: EYE_HEIGHT, focal: view.f }, view.w, view.h)
      const matrix = new Matrix4().multiplyMatrices(
        viewCamera.projectionMatrix,
        viewCamera.matrixWorldInverse,
      )
      // Drawn at five one-texel offsets, which grows every silhouette slightly: colour from
      // a foreground edge then never bleeds onto the wall behind it.
      renderer.autoClear = false
      renderer.setRenderTarget(target)
      renderer.clear()
      const centred = viewCamera.projectionMatrix.clone()
      for (const [dx, dy] of [
        [0, 0],
        [1, 1],
        [-1, 1],
        [1, -1],
        [-1, -1],
      ]) {
        viewCamera.projectionMatrix
          .makeTranslation((dx * 2.6) / width, (dy * 2.6) / height, 0)
          .multiply(centred)
        renderer.render(depthScene, viewCamera)
      }
      renderer.autoClear = true
      depthTextures.push(depthTexture)
      viewMatrices.push(matrix)
    }
    renderer.setRenderTarget(null)
    await breathe()
    signal?.throwIfAborted()

    // ---- Materials ----------------------------------------------------------------
    const shared = {
      uPhoto: { value: photo },
      uPhotoMatrix: { value: viewMatrices[0] },
      uPhotoWeight: { value: 1 },
      uCamera: { value: new Vector3() },
      uMirror: { value: 1 },
      // From the forecourt the glass mirrors the sunset, as in the photograph; it clears as
      // the visitor comes up to the lit interior.
      uCoating: { value: COATING_FAR },
      uDisplayLight: { value: new Vector3() },
      uDisplaySize: { value: new Vector2(1, 1) },
    }
    const viewOrigins = VIEWS.map((view) => at(view.x, view.y, EYE_HEIGHT))
    const material = (vertexShader, fragmentShader, uniforms, options) =>
      track(
        new ShaderMaterial({
          glslVersion: GLSL3,
          side: DoubleSide,
          vertexShader,
          fragmentShader,
          uniforms,
          ...options,
        }),
      )
    const reflection = track(
      new WebGLRenderTarget(1, 1, {
        minFilter: LinearMipmapLinearFilter,
        magFilter: LinearFilter,
        generateMipmaps: true,
      }),
    )
    const resolution = { value: new Vector2(1, 1) }
    const slots = Array.from({ length: SLOTS }, (_, i) => i)
    const surfaceUniforms = {
      uMirror: shared.uMirror,
      uPhoto: shared.uPhoto,
      uPhotoMatrix: shared.uPhotoMatrix,
      uAtPhoto: { value: 1 },
      uViewMatrix: { value: slots.map((i) => viewMatrices[i]) },
      uViewOrigin: { value: slots.map((i) => viewOrigins[i]) },
      uViewWeight: { value: [1, 0] },
      uViewNearness: { value: slots.map(() => 1) },
      uViewEdge: { value: slots.map(() => 1) },
      ...Object.fromEntries(
        slots.flatMap((i) => [
          [`uView${i}`, { value: textures[i] }],
          [`uDepth${i}`, { value: depthTextures[i] }],
        ]),
      ),
    }
    const surface = material(
      surfaceVertex,
      surfaceFragment,
      {
        ...surfaceUniforms,
        uReflection: { value: reflection.texture },
        uResolution: resolution,
        uCamera: shared.uCamera,
        uPhotoWeight: shared.uPhotoWeight,
        uDisplayLight: shared.uDisplayLight,
        uDisplaySize: shared.uDisplaySize,
      },
      { depthWrite: false },
    )
    // A separate material, since a pass may not read the texture it is drawing.
    const mirroredSurface = material(surfaceVertex, surfaceFragment, surfaceUniforms, {
      defines: { MIRROR: 1 },
    })
    const backdrop = material(surfaceVertex, backdropFragment, shared)
    const premultiplied = {
      transparent: true,
      depthWrite: false,
      blending: CustomBlending,
      blendEquation: AddEquation,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      blendSrcAlpha: OneFactor,
      blendDstAlpha: OneMinusSrcAlphaFactor,
    }
    const glass = (index) =>
      material(
        glassVertex,
        glassFragment,
        {
          ...shared,
          uWarp: {
            value: new Vector2(Math.sin(index * 12.99) * 0.006, Math.sin(index * 78.23) * 0.004),
          },
        },
        premultiplied,
      )

    // ---- Scene --------------------------------------------------------------------
    const scene = new Scene()
    const sky = new Mesh(track(new PlaneGeometry(400, 220)), backdrop)
    const [photoYaw, away] = [VIEWS[0].yaw, 58]
    sky.position.copy(
      at(VIEWS[0].x + Math.sin(photoYaw) * away, VIEWS[0].y + Math.cos(photoYaw) * away, 0),
    )
    sky.rotation.y = -photoYaw
    const structure = new Mesh(building, surface)
    // Lays down depth first, so the costly surface shader runs once per pixel and never for
    // walls behind walls.
    const outline = new Mesh(
      building,
      material(
        surfaceVertex,
        flatFragment,
        { uColour: { value: [0, 0, 0, 0] }, uMirror: shared.uMirror },
        { colorWrite: false },
      ),
    )
    outline.renderOrder = -1
    sky.renderOrder = 1
    scene.add(outline, structure, sky)

    panes.forEach((pane, i) => {
      const mesh = paneMesh(pane, null)
      track(mesh.geometry)
      mesh.material = glass(i)
      scene.add(mesh)
    })

    // Door leaves, hinged on the outer posts and swinging inwards.
    const leafWidth = (DOOR.right - DOOR.left) / 2 - 0.037
    const leafHeight = DOOR.top - DOOR.bottom
    const metal = (base, specular, blur) =>
      material(glassVertex, metalFragment, {
        ...shared,
        uBase: { value: new Vector3(...base) },
        uSpecular: { value: new Vector3(...specular) },
        uBlur: { value: blur },
      })
    const black = metal([0.045, 0.043, 0.043], [0.05, 0.05, 0.05], 5)
    const steel = metal([0.16, 0.145, 0.125], [0.62, 0.59, 0.54], 3.5)
    const leaves = [-1, 1].map((side) => {
      const leaf = new Group()
      leaf.position.copy(at(side < 0 ? DOOR.left + 0.035 : DOOR.right - 0.035, 0.01, DOOR.bottom))
      const add = (geometry, x, y, z, finish) => {
        const mesh = new Mesh(track(geometry), finish)
        mesh.position.set(x * -side, y, z)
        leaf.add(mesh)
      }
      const half = FRAME / 2
      add(new BoxGeometry(FRAME, leafHeight, 0.045), half, leafHeight / 2, 0, black)
      add(new BoxGeometry(FRAME, leafHeight, 0.045), leafWidth - half, leafHeight / 2, 0, black)
      const railWidth = leafWidth - FRAME * 2
      add(new BoxGeometry(railWidth, 0.1, 0.045), leafWidth / 2, 0.05, 0, black)
      add(new BoxGeometry(railWidth, FRAME, 0.045), leafWidth / 2, leafHeight - half, 0, black)
      const paneHeight = leafHeight - 0.1 - FRAME
      add(
        new PlaneGeometry(railWidth, paneHeight),
        leafWidth / 2,
        0.1 + paneHeight / 2,
        0,
        glass(40 + side),
      )
      for (const face of [-1, 1]) {
        const reach = 0.075 * face
        add(new CylinderGeometry(0.016, 0.016, 1.45, 16), leafWidth - 0.13, 1.45, reach, steel)
        for (const height of [0.9, 2.0]) {
          const post = new CylinderGeometry(0.009, 0.009, 0.075, 10).rotateX(Math.PI / 2)
          add(post, leafWidth - 0.13, height, reach / 2, steel)
        }
      }
      scene.add(leaf)
      return { leaf, side }
    })

    // The forecourt pergola. It stands close to the walk, so it needs its own perspective.
    const paint = metal([0.115, 0.108, 0.108], [0.06, 0.06, 0.06], 4)
    const beam = (from, to, thickness) => {
      const mesh = new Mesh(track(new BoxGeometry(thickness, thickness, 1)), paint)
      mesh.position.copy(from).lerp(to, 0.5)
      mesh.lookAt(to)
      mesh.scale.z = from.distanceTo(to) + thickness
      scene.add(mesh)
    }
    const posts = PERGOLA.map(([x, y, height]) => {
      const top = at(x, y, height)
      beam(at(x, y, 0.1), top, 0.34)
      return top
    })
    posts.forEach((top, i) => beam(top, posts[(i + 1) % 4], 0.34))
    for (const t of [0.2, 0.4, 0.6, 0.8]) {
      beam(posts[0].clone().lerp(posts[1], t), posts[3].clone().lerp(posts[2], t), 0.14)
    }

    // The wall display: a dark panel with an opening onto the page rendered beneath.
    const flat = (colour, options) =>
      material(
        flatVertex,
        flatFragment,
        { uColour: { value: colour }, uMirror: shared.uMirror },
        options,
      )
    const unitPlane = track(new PlaneGeometry(1, 1))
    const panel = new Mesh(unitPlane, material(surfaceVertex, housingFragment, shared))
    panel.scale.set(DISPLAY.maxWidth + 0.03, DISPLAY.maxHeight + 0.03, 1)
    panel.position.copy(at(DISPLAY.centreX, DISPLAY.y + 0.005, DISPLAY.centreHeight))
    // Asleep until the visitor approaches, then it clears to show the page.
    const screen = material(
      glassVertex,
      pictureFragment,
      { uColour: { value: [0, 0, 0, 0] }, uSeated: { value: 0 }, uMirror: shared.uMirror },
      { blending: NoBlending },
    )
    const opening = new Mesh(unitPlane, screen)
    opening.position.copy(at(DISPLAY.centreX, DISPLAY.y, DISPLAY.centreHeight))
    const sign = new Mesh(
      unitPlane,
      material(
        glassVertex,
        signFragment,
        { uSign: { value: signMask }, uMirror: shared.uMirror },
        premultiplied,
      ),
    )
    sign.scale.set(SIGN.width, SIGN.tall, 1)
    sign.position.copy(at(0, SIGN.y, SIGN.height))
    sign.renderOrder = -1 // behind the glass
    scene.add(panel, opening, sign)
    // In the floor the page can only be suggested: its overall colour, light or dark.
    const glow = flat([0, 0, 0, 1])
    // Mirrored geometry lies outside the bounds three.js would cull by.
    scene.traverse((node) => {
      node.frustumCulled = false
    })

    const camera = new PerspectiveCamera()
    camera.matrixAutoUpdate = true

    const render = (pose, viewport) => {
      const { distance } = pose
      setPinhole(camera, { ...pose }, viewport.width, viewport.height)
      shared.uCamera.value.copy(camera.position)
      shared.uCoating.value = lerp(COATING_FAR, COATING_NEAR, smooth(4, CURVE_LENGTH - 1, distance))

      // Cross-dissolve between the two views nearest along the walk.
      let next = VIEW_DISTANCES.findIndex((value) => value > distance)
      if (next < 0) next = VIEWS.length
      const from = next - 1
      const blend =
        next < VIEWS.length ? smooth(VIEW_DISTANCES[from], VIEW_DISTANCES[next], distance) : 0
      const last = VIEWS.length - 1
      for (const [slot, view] of [from, next, from - 1, next + 1].entries()) {
        // Past either end of the walk there is no such view; the slot then counts for nothing.
        const i = Math.min(Math.max(view, 0), last)
        const exists = i === view
        surfaceUniforms[`uView${slot}`].value = textures[i]
        surfaceUniforms[`uDepth${slot}`].value = depthTextures[i]
        surfaceUniforms.uViewMatrix.value[slot] = viewMatrices[i]
        surfaceUniforms.uViewOrigin.value[slot] = viewOrigins[i]
        surfaceUniforms.uViewEdge.value[slot] = i === 0 ? 0 : 1
        surfaceUniforms.uViewNearness.value[slot] = exists
          ? Math.exp(-Math.abs(VIEW_DISTANCES[i] - distance) / 1.2)
          : 0
      }
      surfaceUniforms.uViewWeight.value = [1 - blend, blend]
      shared.uPhotoWeight.value = from === 0 ? 1 - blend : 0
      surfaceUniforms.uAtPhoto.value = smooth(0.96, 1, shared.uPhotoWeight.value)

      for (const { leaf, side } of leaves) {
        leaf.rotation.y = -side * DOOR_SWING * doorOpening(distance, side > 0 ? 0.35 : 0)
      }
      const size = displaySize(viewport.width / viewport.height)
      opening.scale.set(size.width, size.height, 1)

      const dark = document.documentElement.classList.contains('dark')
      const page = dark ? [0.07, 0.11, 0.1] : [0.9, 0.95, 0.92]
      const awake = smooth(3, 12, distance)
      shared.uDisplaySize.value.set(size.width, size.height)
      shared.uDisplayLight.value.set(...page).multiplyScalar(awake * DISPLAY_STRENGTH)
      screen.uniforms.uSeated.value = awake * (1 - smooth(0.8, 1, pose.progress))
      glow.uniforms.uColour.value = [...page.map((c, i) => lerp(ASLEEP[i], c, awake)), 1]
      const covered = 1 - awake // premultiplied
      screen.uniforms.uColour.value = [...ASLEEP.map((c) => c * covered), covered]
      structure.material = mirroredSurface
      outline.visible = false // it would hide everything below the floor
      opening.material = glow
      shared.uMirror.value = -1
      shared.uCamera.value.y *= -1
      renderer.setRenderTarget(reflection)
      renderer.render(scene, camera)

      renderer.setRenderTarget(null)
      structure.material = surface
      outline.visible = true
      opening.material = screen
      shared.uMirror.value = 1
      shared.uCamera.value.y *= -1
      renderer.render(scene, camera)
    }

    renderer.setSize(64, 64, false)
    await renderer.compileAsync(scene, camera)
    structure.material = mirroredSurface
    await renderer.compileAsync(scene, camera)
    structure.material = surface
    signal?.throwIfAborted()
    if (lost || context.isContextLost()) throw new Error('The WebGL context was lost.')

    const setSize = (width, height, pixelRatio) => {
      renderer.setPixelRatio(pixelRatio)
      renderer.setSize(width, height, false)
      renderer.getDrawingBufferSize(resolution.value)
      reflection.setSize(
        Math.max(1, Math.round(resolution.value.x * REFLECTION_SCALE)),
        Math.max(1, Math.round(resolution.value.y * REFLECTION_SCALE)),
      )
    }

    return {
      canvas,
      render,
      dispose,
      setSize,
      isLost: () => lost || context.isContextLost(),
    }
  } catch (error) {
    dispose()
    throw error
  }
}
