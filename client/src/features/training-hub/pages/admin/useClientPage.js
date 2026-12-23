// Client-side paging of a list the API returns whole (Training Hub Setup and audit pages).
import { useState } from 'react'

export const PAGE_SIZE = 10

/**
 * Pages `items` in the browser. The page is clamped, so a shrinking list (filter, delete) never
 * leaves the user on an empty page.
 * @template T
 * @param {T[]} items
 * @param {number} [size]
 */
export function useClientPage(items, size = PAGE_SIZE) {
  const [page, setPage] = useState(1)
  const total = items.length
  const totalPages = Math.max(1, Math.ceil(total / size))
  const current = Math.min(page, totalPages)
  return {
    rows: items.slice((current - 1) * size, current * size),
    setPage,
    pagination: {
      page: current,
      totalPages,
      total,
      hasPreviousPage: current > 1,
      hasNextPage: current < totalPages,
    },
  }
}
