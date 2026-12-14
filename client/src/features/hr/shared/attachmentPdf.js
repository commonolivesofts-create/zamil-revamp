// Shared helper for including uploaded attachments in a generated PDF.
//
// Produces one PDF blob that contains the rendered main form followed by every
// page of every attached file (images converted to printable pages, PDFs merged
// page-by-page). Designed to be reusable across any form that supports
// attachments: callers pass the main form's DOM node and the attachment list.
//
// Attachment items: { fileName, url | blob, mimeType }.
import { jsPDF } from 'jspdf'

async function loadPdfJs() {
  const pdfjs = await import('pdfjs-dist')
  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  }
  return pdfjs
}

async function imageToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

// Render a single image blob to a list of { dataUrl, width, height } (one entry).
async function imageAttachmentPages(blob) {
  const dataUrl = await imageToDataUrl(blob)
  const img = await new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('Could not read image attachment'))
    image.src = dataUrl
  })
  return [{ dataUrl, width: img.naturalWidth, height: img.naturalHeight }]
}

// Render every page of a PDF blob to a canvas data URL.
async function pdfAttachmentPages(blob) {
  const pdfjs = await loadPdfJs()
  const data = await blob.arrayBuffer()
  const doc = await pdfjs.getDocument({ data }).promise
  const pages = []
  for (let i = 1; i <= doc.numPages; i += 1) {
    const page = await doc.getPage(i)
    const viewport = page.getViewport({ scale: 2 })
    const canvas = document.createElement('canvas')
    canvas.width = viewport.width
    canvas.height = viewport.height
    const ctx = canvas.getContext('2d')
    await page.render({ canvasContext: ctx, viewport }).promise
    pages.push({
      dataUrl: canvas.toDataURL('image/jpeg', 0.92),
      width: viewport.width,
      height: viewport.height,
    })
  }
  await doc.destroy()
  return pages
}

export async function attachmentToPages(attachment) {
  const fileName = attachment?.fileName || 'attachment'
  let blob = attachment?.blob
  if (!blob && attachment?.url) {
    const res = await fetch(attachment.url, { credentials: 'include' })
    if (!res.ok) throw new Error(`Could not retrieve ${fileName}`)
    blob = await res.blob()
  }
  if (!blob) throw new Error(`No data for ${fileName}`)
  const mime = attachment?.mimeType || blob.type || ''
  const isPdf = mime === 'application/pdf' || /\.pdf$/i.test(fileName)
  const isImage = /^image\//.test(mime) || /\.(jpe?g|png|gif|webp)$/i.test(fileName)
  if (isPdf) return pdfAttachmentPages(blob, fileName)
  if (isImage) return imageAttachmentPages(blob, fileName)
  throw new Error(`Unsupported attachment type: ${fileName}`)
}

// Add a single image (data URL) fitted to an A4 page.
function addImagePage(pdf, page) {
  const pageW = pdf.internal.pageSize.getWidth()
  const pageH = pdf.internal.pageSize.getHeight()
  // Fit to width; scale down if taller than the page.
  // Simpler: fit to width, allow height overflow -> new page handling already done per source page.
  const imgW = pageW
  const imgH = (page.height * pageW) / page.width
  if (imgH <= pageH) {
    pdf.addImage(page.dataUrl, 'JPEG', 0, 0, imgW, imgH)
  } else {
    // Scale down to fit height.
    const scale = pageH / imgH
    pdf.addImage(page.dataUrl, 'JPEG', 0, 0, imgW * scale, pageH)
  }
}

// Print-only sheets are hidden on screen (display:none). html2canvas cannot
// capture a hidden node, so temporarily reveal the hidden ancestors and park
// them off-screen while the snapshot is taken, then restore the inline styles.
function revealForCapture(element) {
  if (!element || typeof window === 'undefined') return () => {}
  const restore = []
  const hidden = []
  for (let node = element; node && node.nodeType === 1; node = node.parentElement) {
    const style = window.getComputedStyle(node)
    if (style.display === 'none' || style.visibility === 'hidden') hidden.push(node)
  }
  if (!hidden.length) return () => {}

  const top = hidden[hidden.length - 1]
  const remember = (node) => restore.push({ node, css: node.getAttribute('style') })
  const show = (node) => {
    node.style.setProperty('display', 'block', 'important')
    node.style.setProperty('visibility', 'visible', 'important')
  }

  remember(top)
  show(top)
  top.style.setProperty('position', 'fixed', 'important')
  top.style.setProperty('left', '-100000px', 'important')
  top.style.setProperty('top', '0', 'important')
  top.style.setProperty('width', '210mm', 'important')
  top.style.setProperty('min-width', '0', 'important')
  top.style.setProperty('max-width', 'none', 'important')
  top.style.setProperty('height', 'auto', 'important')
  top.style.setProperty('min-height', '0', 'important')
  top.style.setProperty('margin', '0', 'important')
  top.style.setProperty('padding', '0', 'important')
  top.style.setProperty('overflow', 'visible', 'important')
  top.style.setProperty('transform', 'none', 'important')
  top.style.setProperty('background', '#ffffff', 'important')

  for (const node of hidden) {
    if (node !== top) {
      remember(node)
      show(node)
    }
  }
  remember(element)
  show(element)

  return () => {
    for (const { node, css } of restore.reverse()) {
      if (css === null) node.removeAttribute('style')
      else node.setAttribute('style', css)
    }
  }
}

export async function buildMergedPdf({ mainElement, attachments = [], scale = 2 } = {}) {
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true })
  if (mainElement) {
    const { default: html2canvas } = await import('html2canvas-pro')
    const restore = revealForCapture(mainElement)
    try {
      await Promise.all([
        document.fonts?.ready,
        new Promise((resolve) => setTimeout(resolve, 50)),
        ...Array.from(mainElement.querySelectorAll('img'), (image) =>
          image.decode ? image.decode().catch(() => {}) : Promise.resolve(),
        ),
      ])
      const canvas = await html2canvas(mainElement, {
        scale,
        backgroundColor: '#ffffff',
        useCORS: true,
        logging: false,
      })
      if (canvas.width > 0 && canvas.height > 0) {
        const pageWidth = pdf.internal.pageSize.getWidth()
        const pageHeight = pdf.internal.pageSize.getHeight()
        const imageHeight = (canvas.height * pageWidth) / canvas.width
        const image = canvas.toDataURL('image/jpeg', 0.92)
        // Slice the tall capture into A4 pages. The epsilon guard stops a
        // floating-point remainder from emitting a page that is blank apart
        // from a sliver of the previous content (the classic trailing page).
        const epsilon = 0.5
        let offset = 0
        while (offset < imageHeight - epsilon) {
          if (offset > 0) pdf.addPage()
          pdf.addImage(image, 'JPEG', 0, -offset, pageWidth, imageHeight)
          offset += pageHeight
        }
      }
    } finally {
      restore()
    }
  }

  // Attachments are resolved BEFORE anything is generated: a failed retrieval
  // must reach the user as an error with a retry, never as an error page glued
  // into the middle of an official document.
  const errors = []
  const resolved = []
  for (const attachment of attachments) {
    try {
      resolved.push(...(await attachmentToPages(attachment)))
    } catch (error) {
      errors.push({
        fileName: attachment?.fileName || 'attachment',
        message: error?.message || 'Could not retrieve',
      })
    }
  }

  if (errors.length) {
    const error = new Error('Some attachments could not be included.')
    error.attachmentErrors = errors
    throw error
  }

  for (const page of resolved) {
    pdf.addPage()
    addImagePage(pdf, page)
  }

  return pdf.output('blob')
}

export default buildMergedPdf
