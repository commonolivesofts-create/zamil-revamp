import { useState } from 'react'

/**
 * Rows chosen for one action, for InsightReport's `rowSelection`. The rows themselves are kept, so
 * a total still counts one that a later filter hides. `blocked(row)`: why it cannot be chosen.
 */
export function useRowPicks({ keyOf, label, blocked }) {
  const [rows, setRows] = useState([])
  const without = (list, gone) => {
    const keys = new Set(gone.map(keyOf))
    return list.filter((row) => !keys.has(keyOf(row)))
  }
  const keys = rows.map(keyOf)
  return {
    rows,
    clear: () => setRows([]),
    rowSelection: {
      selectedKeys: keys,
      label,
      disabled: blocked,
      onToggle: (row) =>
        setRows((current) =>
          current.some((item) => keyOf(item) === keyOf(row))
            ? without(current, [row])
            : [...current, row],
        ),
      onToggleAll: (page) => {
        const free = page.filter((row) => !blocked(row))
        setRows((current) => {
          const rest = without(current, free)
          // Blocked rows keep the header box unchecked, so a second click clears the page.
          return current.length - rest.length === free.length ? rest : [...rest, ...free]
        })
      },
    },
  }
}
