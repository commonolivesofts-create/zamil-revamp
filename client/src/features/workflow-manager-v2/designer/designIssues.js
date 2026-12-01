import { createContext, useContext } from 'react'
import { designStepOf } from '../wf2DesignModel.js'

// The checks of the last saved draft, so each step can mark the exact card or row a check is about
// (paths such as `routes[0].levels[1].approvers[0]`, `bindings[0].fieldMap.department`,
// `emails.APPROVED`).
const IssuesContext = createContext([])
export const IssuesProvider = IssuesContext.Provider

/** Findings at `prefix` or below it; with `step`, only those that belong to that designer step. */
export function issuesAt(findings, prefix, step) {
  return findings.filter(
    (f) =>
      (f.path === prefix || f.path.startsWith(`${prefix}.`) || f.path.startsWith(`${prefix}[`)) &&
      (!step || designStepOf(f.path) === step),
  )
}

/** 'error', 'warning' or undefined — for a `data-issue` attribute. */
export const issueTone = (items) => (items.some((f) => f.severity === 'ERROR') ? 'error' : items.length ? 'warning' : undefined)

export function useIssues(prefix, step) {
  return issuesAt(useContext(IssuesContext), prefix, step)
}

export function useAllIssues() {
  return useContext(IssuesContext)
}
