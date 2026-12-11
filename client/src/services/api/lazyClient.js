// A client with the API client's request methods whose real implementation is loaded on the
// first request. The HR demo adapters (in-memory transports with fixture data) are created this
// way, so their modules are separate chunks downloaded only when demo mode is on, instead of
// being bundled into every production page that imports the service.
//   load() → (a promise of) the client
// `identify` (demo adapters only: the signed-in user) is remembered and applied once loaded.
export function createLazyClient(load) {
  let client = null
  let pending = null
  let identity
  let identified = false
  const ready = () => {
    pending ??= Promise.resolve()
      .then(load)
      .then((created) => {
        client = created
        if (identified) created.identify?.(identity)
        return created
      })
      .catch((error) => {
        pending = null
        throw error
      })
    return pending
  }
  const forward =
    (method) =>
    (...args) =>
      ready().then((created) => created[method](...args))
  return Object.freeze({
    demo: true,
    identify(value) {
      identity = value
      identified = true
      client?.identify?.(value)
    },
    get: forward('get'),
    post: forward('post'),
    put: forward('put'),
    delete: forward('delete'),
  })
}
