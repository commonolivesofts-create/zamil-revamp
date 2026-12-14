import { useCallback, useEffect, useRef, useState } from 'react'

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

// Waits for the paper and its certificate images before merging or printing.
async function settle(preview, isCancelled) {
  if (!preview) return false

  await Promise.all([
    document.fonts?.ready,
    ...Array.from(preview.querySelectorAll('img'), (image) =>
      image.decode ? image.decode().catch(() => {}) : Promise.resolve(),
    ),
  ])
  await nextFrame()
  await nextFrame()
  return !isCancelled()
}

// Print opens the browser print dialog. Attachments cannot travel through the
// dialog, so the merged document (main request + real attachment pages) is what
// the Download action produces.
export async function printSickLeaveRequest(preview, isCancelled = () => false) {
  if (!preview) return false
  const ready = await settle(preview, isCancelled)
  if (!ready) return false
  // Always open browser print preview; merged PDF download is handled separately via the Download action.
  window.print()
  return true
}

// Downloads the saved request with its ACTUAL attachments appended. Attachment
// failures throw (with a per-file list) so the caller can show a retry instead
// of shipping a PDF that is missing pages or contains an error page.
export async function downloadSickLeaveRequest(preview, record = null, loadAttachment) {
  if (!preview) throw new Error('The sick leave document is not ready yet.')
  await settle(preview, () => false)

  const files = Array.isArray(record?.attachments) ? record.attachments : []
  const attachments = []
  for (const file of files) {
    const blob = await loadAttachment(file)
    attachments.push({
      fileName: file.fileName || file.attachmentId,
      blob,
      mimeType: blob?.type || '',
    })
  }

  const { buildMergedPdf } = await import('../../shared/attachmentPdf.js')
  const merged = await buildMergedPdf({ mainElement: preview, attachments })
  const url = URL.createObjectURL(merged)
  const link = document.createElement('a')
  link.href = url
  link.download = `sick-leave-${record?.leaveId || 'request'}.pdf`
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
  return true
}

// Shared state lets the report's Print button render the saved request in a
// hidden print target before opening the browser print dialog.
// Download state mirrors the print hook: the sheet must be mounted to be
// captured, and failures are reported so the user can retry.
export function useDownloadSickLeave(loadAttachment) {
  const printer = usePrintSickLeave()
  const { updateRecord, setPrinting, setPrintError, setPrintRecord } = printer
  const [downloading, setDownloading] = useState(false)

  const downloadRequest = useCallback(
    async (record) => {
      if (downloading) return false
      setPrintError('')
      setDownloading(true)
      setPrinting(true)
      if (record) updateRecord(record)
      await nextFrame()
      const preview = await waitForTarget()
      if (!preview) {
        setDownloading(false)
        setPrinting(false)
        setPrintError('The document could not be prepared. Try again.')
        return false
      }
      try {
        await downloadSickLeaveRequest(preview, record, loadAttachment)
        return true
      } catch (error) {
        const detail = error?.attachmentErrors?.length
          ? ` ${error.attachmentErrors.map((item) => item.fileName).join(', ')} could not be retrieved. Check the attachment and download again.`
          : ' The document could not be created. Try again.'
        setPrintError(`${error?.message || 'Download failed.'}${detail}`)
        return false
      } finally {
        setDownloading(false)
        setPrinting(false)
        setPrintRecord(null)
      }
    },
    [downloading, loadAttachment, setPrintError, setPrintRecord, setPrinting, updateRecord],
  )

  return { ...printer, downloadRequest, downloading }
}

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
      const printed = await printSickLeaveRequest(preview)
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
