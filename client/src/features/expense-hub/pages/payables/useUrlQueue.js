import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { queueFrom } from './payablesModel.js'

/**
 * The open Payables queue, kept in the address (`?tab=ERROR`, the dashboard links here) without
 * reloading the list when it is changed on the page. `entry` grows only when a link changed the
 * queue from outside; the report is keyed by it and starts again.
 */
export function useUrlQueue() {
  const [params, setParams] = useSearchParams()
  const inUrl = queueFrom(params.get('tab'))
  const [state, setState] = useState({ seen: inUrl, queue: inUrl, entry: 0 })
  if (inUrl !== state.seen) {
    setState((current) =>
      inUrl === current.queue
        ? { ...current, seen: inUrl }
        : { seen: inUrl, queue: inUrl, entry: current.entry + 1 },
    )
  }
  const choose = (queue) => {
    setState((current) => ({ ...current, queue }))
    setParams({ tab: queue }, { replace: true })
  }
  return { queue: state.queue, entry: state.entry, choose }
}
