import { useCallback, useEffect, useRef, useState } from 'react'
import { buildMergedPdf } from '../../shared/attachmentPdf.js'

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()))
const PRINT_TARGET = '.zrv-hr-sl-print'

// The hidden print target is rendered from React state, so it may appear a
// frame or two after the Print button updates it. Wait briefly instead of
// querying it once.
async function waitForTarget(isCancelled) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const preview = document.querySelector(PRINT_TARGET)
    if (preview) return preview
    if (isCancelled()) return null
    await nextFrame()
  }
  return null
}

// Waits for the paper and its certificate images before opening the browser
// print dialog, exactly as the employment offer letter does. When the saved
// request carries attachments, the actual files are merged after the form into
// one PDF instead of relying on the browser print dialog.
export async function printSickLeaveRequest(preview, record = null, isCancelled = () => false) {
  if (!preview) return false

  await Promise.all([
    document.fonts?.ready,
    ...Array.from(preview.querySelectorAll('img'), (image) =>
      image.decode ? image.decode().catch(() => {}) : Promise.resolve(),
    ),
  ])
  await nextFrame()
  await nextFrame()
  if (isCancelled()) return false

  // Always open browser print preview; merged PDF download is handled separately via the Download action.
  window.print()
  return true
}

// Shared state lets the report's Print button render the saved request in a
// hidden print target before opening the browser print dialog.
export function usePrintSickLeave() {
  const recordRef = useRef(null)
  const [printRecord, setPrintRecord] = useState(null)
  const [printing, setPrinting] = useState(false)
  const [printError, setPrintError] = useState('')

  useEffect(() => {
    if (!printRecord) return undefined
    const finish = () => {
      setPrintRecord(null)
      setPrinting(false)
    }
    window.addEventListener('afterprint', finish, { once: true })
    return () => window.removeEventListener('afterprint', finish)
  }, [printRecord])

  const updateRecord = useCallback((record) => {
    recordRef.current = record
    setPrintError('')
    setPrinting(true)
    setPrintRecord(record)
  }, [])

  const printRequest = useCallback(
    async (record) => {
      if (record) {
        recordRef.current = record
        updateRecord(record)
      }
      setPrintError('')
      setPrinting(true)
      // Allow the caller to commit the hidden print target before querying it.
      await nextFrame()
      const preview = await waitForTarget()
      if (!preview) {
        setPrinting(false)
        return false
      }
      const printed = await printSickLeaveRequest(preview, recordRef.current)
      if (printed && Array.isArray(recordRef.current?.attachments) && recordRef.current.attachments.length) {
        // The merged download does not trigger afterprint, so close the sheet now.
        setPrintRecord(null)
        setPrinting(false)
      } else if (!printed) {
        setPrinting(false)
      }
      return printed
    },
    [updateRecord],
  )

  return {
    printRequest,
    printRecord,
    setPrintRecord,
    updateRecord,
    printing,
    setPrinting,
    printError,
    setPrintError,
  }
}
