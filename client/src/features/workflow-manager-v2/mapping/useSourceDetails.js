import { useCallback, useEffect, useRef, useState } from 'react'
import { wf2Service } from '../wf2Service.js'

// Loads (once) the column/key description of every named Oracle source the editor shows.
// Returns a Map name → { status: 'ready' | 'error', data, error, retry? }; a name without an entry
// is still loading. Requests are only cancelled when the editor closes — a change of the wanted
// names never strands a request half-way. A failed name offers retry().
export default function useSourceDetails(names) {
  const [details, setDetails] = useState(() => new Map())
  const [attempt, setAttempt] = useState(0)
  const requested = useRef(new Set())
  const controller = useRef(null)
  const wanted = [...new Set(names.filter(Boolean))].sort().join(',')

  useEffect(() => {
    controller.current = new AbortController()
    const names = requested.current
    return () => {
      controller.current.abort()
      // Aborted requests never answer; forget them so a remount (StrictMode) asks again.
      names.clear()
    }
  }, [])

  const retry = useCallback((name) => {
    requested.current.delete(name)
    setDetails((current) => {
      const next = new Map(current)
      next.delete(name)
      return next
    })
    setAttempt((n) => n + 1)
  }, [])

  useEffect(() => {
    const signal = controller.current?.signal
    const missing = wanted ? wanted.split(',').filter((name) => !requested.current.has(name)) : []
    for (const name of missing) {
      requested.current.add(name)
      wf2Service
        .describeSourceObject(name, { signal })
        .then(
          (data) => ({ status: 'ready', data, error: null }),
          (error) => ({ status: 'error', data: null, error, retry: () => retry(name) }),
        )
        .then((entry) => {
          if (signal?.aborted) return
          setDetails((current) => new Map(current).set(name, entry))
        })
    }
  }, [wanted, attempt, retry])

  return details
}

export const columnsOf = (details, objectName) => details.get(objectName)?.data?.columns ?? []
