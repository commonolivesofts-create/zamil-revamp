import { useState } from 'react'

/**
 * Client-side paging of an in-memory list, shaped for the AdminUi Pagination. The page is clamped
 * when the list shrinks, so a filter never leaves the user past the end.
 * @template T
 * @param {T[]} rows
 * @param {number} [size]
 * @returns {{ items: T[], pagination: object, setPage: (page: number) => void }}
 */
export function useClientPage(rows, size = 10) {
  const [page, setPage] = useState(1)
  const total = rows.length
  const totalPages = Math.max(1, Math.ceil(total / size))
  const current = Math.min(page, totalPages)
  return {
    items: rows.slice((current - 1) * size, current * size),
    pagination: {
      page: current,
      totalPages,
      total,
      hasPreviousPage: current > 1,
      hasNextPage: current < totalPages,
    },
    setPage,
  }
}
