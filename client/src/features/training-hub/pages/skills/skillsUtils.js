// Helpers shared by the Training Hub skills pages: client-side paging and CSV / print export.

export const PAGE_SIZE = 10

/**
 * Client-side paging for an already loaded list, shaped for AdminUi `Pagination`.
 * @template T
 * @param {T[]} rows
 * @param {number} page 1-based
 * @param {number} [size]
 */
export function paginate(rows, page, size = PAGE_SIZE) {
  const totalPages = Math.max(1, Math.ceil(rows.length / size))
  const current = Math.min(Math.max(1, page), totalPages)
  return {
    visible: rows.slice((current - 1) * size, current * size),
    pagination: {
      page: current,
      totalPages,
      total: rows.length,
      hasPreviousPage: current > 1,
      hasNextPage: current < totalPages,
    },
  }
}

const csvCell = (value) => {
  let text = value === null || value === undefined ? '' : String(value)
  // Formula-injection guard: spreadsheet apps execute cells starting with = + - @ tab or CR.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

/**
 * Builds a CSV Blob from rows and `{ label, value(row) }` columns.
 * @param {object[]} rows
 * @param {{ label: string, value: (row: object) => unknown }[]} columns
 */
export function toCsvBlob(rows, columns) {
  const lines = [
    columns.map((c) => csvCell(c.label)).join(','),
    ...rows.map((row) => columns.map((c) => csvCell(c.value(row))).join(',')),
  ]
  return new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' })
}

const escapeHtml = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch],
  )

/** Opens a print-ready table (save as PDF from the browser's print dialog). */
export function printTable(rows, columns, title) {
  const win = window.open('', '_blank', 'width=960,height=720')
  if (!win) return false
  const head = columns.map((c) => `<th>${escapeHtml(c.label)}</th>`).join('')
  const body = rows
    .map((row) => `<tr>${columns.map((c) => `<td>${escapeHtml(c.value(row))}</td>`).join('')}</tr>`)
    .join('')
  win.document.write(
    `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>` +
      '<style>body{font:12px system-ui,sans-serif;margin:24px}table{border-collapse:collapse;width:100%}' +
      'th,td{border:1px solid #ccc;padding:4px 6px;text-align:left}th{background:#f3f3f3}</style></head>' +
      `<body><h1>${escapeHtml(title)}</h1><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></body></html>`,
  )
  win.document.close()
  win.focus()
  win.print()
  return true
}
