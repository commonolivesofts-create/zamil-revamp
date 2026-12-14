import { useCallback, useEffect, useState } from 'react'

const PRINT_TARGET = '.zrv-ir-letter-print'
const MAX_TARGET_ATTEMPTS = 60

// Wait for the next browser rendering frame.
const nextFrame = () =>
  new Promise((resolve) => {
    requestAnimationFrame(() => resolve())
  })

// Wait for React to mount the dedicated print target.
async function waitForTarget(isCancelled = () => false) {
  for (
    let attempt = 0;
    attempt < MAX_TARGET_ATTEMPTS;
    attempt += 1
  ) {
    if (isCancelled()) {
      return null
    }

    const target = document.querySelector(PRINT_TARGET)

    if (
      target &&
      target.isConnected &&
      target.childElementCount > 0
    ) {
      return target
    }

    await nextFrame()
  }

  return null
}

// Wait for document fonts, images and browser rendering.
export async function printLetterTarget(
  target,
  isCancelled = () => false,
) {
  if (
    !target ||
    !target.isConnected ||
    isCancelled()
  ) {
    return false
  }

  // Ensure that document fonts and images are ready.
  await Promise.all([
    document.fonts?.ready ?? Promise.resolve(),

    ...Array.from(
      target.querySelectorAll('img'),
      (image) => {
        if (typeof image.decode === 'function') {
          return image.decode().catch(() => {})
        }

        return Promise.resolve()
      },
    ),
  ])

  // Allow the browser to complete layout and rendering.
  await nextFrame()
  await nextFrame()

  // Ensure that the print target still exists.
  if (
    isCancelled() ||
    !target.isConnected ||
    target.childElementCount === 0
  ) {
    return false
  }

  // Open the browser print dialog.
  window.print()

  return true
}

// Shared print state for saved HR letters and reports.
export function usePrintLetter() {
  const [printRecord, setPrintRecord] = useState(null)
  const [printing, setPrinting] = useState(false)
  const [printError, setPrintError] = useState('')

  // Remove the temporary print document after printing
  // or closing the browser print dialog.
  useEffect(() => {
    if (!printRecord) {
      return undefined
    }

    const finish = () => {
      setPrintRecord(null)
      setPrinting(false)
    }

    window.addEventListener(
      'afterprint',
      finish,
      { once: true },
    )

    return () => {
      window.removeEventListener(
        'afterprint',
        finish,
      )
    }
  }, [printRecord])

  // Prepare the saved record for printing.
  const updateRecord = useCallback((record) => {
    setPrintError('')
    setPrinting(true)
    setPrintRecord(record)
  }, [])

  // Clean up an unsuccessful print attempt.
  const resetPrint = useCallback(() => {
    setPrintRecord(null)
    setPrinting(false)
  }, [])

  // Prepare, render and print the saved document.
  const printLetter = useCallback(
    async (record) => {
      if (record) {
        updateRecord(record)
      }

      setPrintError('')
      setPrinting(true)

      try {
        // Give React time to mount the print portal.
        await nextFrame()
        await nextFrame()

        const target = await waitForTarget()

        if (!target) {
          resetPrint()

          return false
        }

        // Prepare the printable document and open the dialog.
        const printed = await printLetterTarget(target)

        if (!printed) {
          resetPrint()

          return false
        }

        return true
      } catch (error) {
        console.error(
          '[HR Print] Unable to print the document:',
          error,
        )

        resetPrint()

        return false
      }
    },
    [updateRecord, resetPrint],
  )

  return {
    printLetter,
    printRecord,
    setPrintRecord,
    updateRecord,
    printing,
    setPrinting,
    printError,
    setPrintError,
  }
}