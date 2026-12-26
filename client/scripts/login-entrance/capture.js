// Opened through the Vite dev server (/scripts/login-entrance/capture.html). Offers the login
// background as a PNG: exactly what the live scene draws before the visitor moves, so the
// sign-in page and the transition can never disagree about the building.
import { createEntranceScene } from '../../src/features/login-entrance/entranceScene.js'
import { cameraAt, PHOTO } from '../../src/features/login-entrance/entranceSpace.js'

const scene = await createEntranceScene()
const viewport = { width: PHOTO.w, height: PHOTO.h }
scene.setSize(viewport.width, viewport.height, 1.5)
scene.render(cameraAt(0, viewport), viewport)
const link = document.createElement('a')
link.href = scene.canvas.toDataURL('image/png') // same task as the draw, before it is cleared
link.download = 'login-background.png'
link.textContent = 'Download login-background.png'
document.body.append(link)
scene.canvas.style.width = '100%'
document.body.append(scene.canvas)
document.title = 'ready'
