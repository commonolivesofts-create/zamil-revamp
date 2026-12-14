// Builds the offer-letter PDF that is attached to the candidate's offer e-mail. It renders the
// same print copy of the letter the Print button uses (OfferLetter with `printSource`), so the
// attachment matches the printed letter. The libraries load only when an offer is sent.
// html2canvas-pro (not html2canvas) because the app CSS uses color(), oklch() and color-mix().
const A4_WIDTH_PX = 794 // 210 mm at 96 dpi

export async function buildOfferLetterPdf(source) {
  if (!source) throw new Error('The offer letter is not ready to attach.')
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
    import('html2canvas-pro'),
    import('jspdf'),
  ])

  // Off-screen clone at A4 width inside the offer page's scope so the letter styles apply.
  const host = document.createElement('div')
  host.className = 'zrv-hr--offer'
  host.setAttribute('aria-hidden', 'true')
  host.style.cssText = `position:fixed;left:-10000px;top:0;width:${A4_WIDTH_PX}px;background:#fff;`
  const letter = source.cloneNode(true)
  letter.classList.remove('zrv-offer-letter--print-source')
  letter.style.display = 'flex'
  host.appendChild(letter)
  document.body.appendChild(host)

  try {
    await Promise.all([
      document.fonts?.ready,
      ...Array.from(letter.querySelectorAll('img'), (image) =>
        image.decode ? image.decode().catch(() => {}) : Promise.resolve(),
      ),
    ])
    const canvas = await html2canvas(letter, {
      scale: 2,
      backgroundColor: '#ffffff',
      useCORS: true,
      logging: false,
      windowWidth: A4_WIDTH_PX,
    })

    const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true })
    const pageWidth = pdf.internal.pageSize.getWidth()
    const pageHeight = pdf.internal.pageSize.getHeight()
    const imageHeight = (canvas.height * pageWidth) / canvas.width
    const image = canvas.toDataURL('image/jpeg', 0.92)
    // A letter taller than one page continues on the next page. The epsilon
    // guard stops a floating-point remainder from emitting a trailing page
    // that is blank apart from a sliver of the previous content.
    const epsilon = 0.5
    for (let offset = 0; offset < imageHeight - epsilon; offset += pageHeight) {
      if (offset > 0) pdf.addPage()
      pdf.addImage(image, 'JPEG', 0, -offset, pageWidth, imageHeight)
    }
    return pdf.output('blob')
  } finally {
    host.remove()
  }
}
