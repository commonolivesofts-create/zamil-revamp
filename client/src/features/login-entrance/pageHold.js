// Holds the page still while it is only a picture on the lobby display. A dashboard full of
// looping animations and blurred panels costs more to draw than the whole 3D scene. Entrances
// that play once are taken to their end, and loops wait half way, where they are in full view.
const CHECK_EVERY_MS = 200

export function holdPage(page) {
  const loops = new Map() // animation -> its own speed
  let checked = -Infinity

  // Called every frame: parts of the page may still be arriving.
  const update = (now) => {
    if (now - checked < CHECK_EVERY_MS) return
    checked = now
    for (const animation of page.getAnimations({ subtree: true })) {
      if (loops.has(animation) || animation.playState !== 'running') continue
      const { iterations, duration, delay } = animation.effect.getComputedTiming()
      if (iterations === Infinity) {
        // The speed, unlike pause(), leaves `animation-play-state` rules such as
        // pause-on-hover working afterwards.
        loops.set(animation, animation.playbackRate)
        animation.currentTime = delay + duration / 2
        animation.playbackRate = 0
      } else {
        animation.finish()
      }
    }
  }

  const release = () => {
    for (const [animation, speed] of loops) animation.playbackRate = speed
    loops.clear()
  }
  return { update, release }
}
