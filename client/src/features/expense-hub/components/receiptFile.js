// Turns a receipt file, fetched with the session, into pictures the page can show. Nothing is
// embedded: photos become data URLs (the app's content policy allows no blob: images) and PDF
// pages are drawn to a canvas, so a PDF can never run or load anything.
import { saveBlob } from '@/features/training-hub/trainingHubService.js'

export const RECEIPT_TYPES = Object.freeze(['image/jpeg', 'image/png', 'application/pdf'])
export const RECEIPT_MAX_BYTES = 10 * 1024 * 1024
export const MAX_PDF_PAGES = 10

/** Why a chosen file cannot be a receipt, or ''. */
export function receiptProblem(file) {
  if (!RECEIPT_TYPES.includes(file.type)) return 'Upload a JPG, PNG or PDF file.'
  if (file.size > RECEIPT_MAX_BYTES) return 'The file is too large (maximum 10 MB).'
  return ''
}

const dataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(new Error('The receipt could not be read.'))
    reader.readAsDataURL(blob)
  })

async function pdfPages(blob) {
  const pdfjs = await import('pdfjs-dist')
  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  }
  const task = pdfjs.getDocument({
    data: await blob.arrayBuffer(),
    disableFontFace: true,
    enableXfa: false,
  })
  try {
    const doc = await task.promise
    const pages = []
    for (let number = 1; number <= Math.min(doc.numPages, MAX_PDF_PAGES); number += 1) {
      const page = await doc.getPage(number)
      const viewport = page.getViewport({ scale: 1.75 })
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(viewport.width)
      canvas.height = Math.round(viewport.height)
      await page.render({ canvas, viewport }).promise
      pages.push(canvas.toDataURL('image/jpeg', 0.9))
    }
    return { pages, total: doc.numPages }
  } finally {
    await task.destroy()
  }
}

/** { pages: [data URL], total } of a receipt blob; refuses every other type. */
export async function receiptPages(blob, mime = blob.type) {
  if (mime === 'application/pdf') return pdfPages(blob)
  if (!RECEIPT_TYPES.includes(mime)) throw new Error('This file type cannot be shown.')
  return { pages: [await dataUrl(new Blob([blob], { type: mime }))], total: 1 }
}

export const downloadReceipt = (blob, name) => saveBlob(blob, name || 'receipt')
