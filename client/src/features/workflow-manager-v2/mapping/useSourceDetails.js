import { useEffect, useRef, useState } from 'react'
import { wf2Service } from '../wf2Service.js'

// Loads (once) the column/key description of every named Oracle source the editor shows.
// Returns a Map name → { status: 'ready' | 'error', data, error }; a name without an entry is
// still loading.
export default function useSourceDetails(names) {
  const [details, setDetails] = useState(() => new Map())
  const requested = useRef(new Set())
  const wanted = [...new Set(names.filter(Boolean))].sort().join(',')

  useEffect(() => {
    const missing = wanted ? wanted.split(',').filter((name) => !requested.current.has(name)) : []
    if (!missing.length) return undefined
    const controller = new AbortController()
    for (const name of missing) {
      requested.current.add(name)
      wf2Service
        .describeSourceObject(name, { signal: controller.signal })
        .then(
          (data) => ({ status: 'ready', data, error: null }),
          (error) => ({ status: 'error', data: null, error }),
        )
        .then((entry) => {
          if (controller.signal.aborted) {
            requested.current.delete(name) // load again on the next render that needs it
            return
          }
          setDetails((current) => new Map(current).set(name, entry))
        })
    }
    return () => controller.abort()
  }, [wanted])

  return details
}

export const columnsOf = (details, objectName) => details.get(objectName)?.data?.columns ?? []
