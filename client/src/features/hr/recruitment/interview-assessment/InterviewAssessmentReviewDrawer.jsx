import { useRef, useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { Dialog } from '@/features/security-administration/components/AdminUi.jsx'
import { InterviewDetails } from './InterviewDetails.jsx'
import '@/styles/hr-recruitment.css'
import '@/styles/hr-insight-report.css'
import '@/styles/hr-recruitment-responsive.css'

const DRAWER_WIDTH_KEY = 'orvexa-wf2-interview-review-drawer-width-v1'
const DRAWER_DEFAULT_WIDTH = 760

function drawerWidthBounds() {
  const viewportWidth = typeof window === 'undefined' ? DRAWER_DEFAULT_WIDTH : window.innerWidth
  const min = viewportWidth <= 600 ? Math.min(320, viewportWidth) : 420
  const max = viewportWidth <= 600 ? viewportWidth : Math.max(min, viewportWidth - 24)
  return { min, max }
}

function clampDrawerWidth(value) {
  const { min, max } = drawerWidthBounds()
  const width = Number.isFinite(value) ? value : DRAWER_DEFAULT_WIDTH
  return Math.round(Math.min(Math.max(width, min), max))
}

function readDrawerWidth() {
  if (typeof window === 'undefined') return DRAWER_DEFAULT_WIDTH
  try {
    const saved = Number(window.localStorage.getItem(DRAWER_WIDTH_KEY))
    return saved > 0 ? clampDrawerWidth(saved) : clampDrawerWidth(DRAWER_DEFAULT_WIDTH)
  } catch {
    return clampDrawerWidth(DRAWER_DEFAULT_WIDTH)
  }
}

function persistDrawerWidth(width) {
  try {
    window.localStorage.setItem(DRAWER_WIDTH_KEY, String(width))
  } catch {
    // The drawer remains resizable for this session when storage is unavailable.
  }
}

export default function InterviewAssessmentReviewDrawer({ assessmentId, onClose }) {
  const [drawerWidth, setDrawerWidth] = useState(readDrawerWidth)
  const drag = useRef(null)
  const widthRef = useRef(drawerWidth)
  const { min, max } = drawerWidthBounds()

  const updateWidth = (value) => {
    const width = clampDrawerWidth(value)
    widthRef.current = width
    setDrawerWidth(width)
    return width
  }

  const startResize = (event) => {
    const dialog = event.currentTarget.closest('.zrv-dialog')
    if (!dialog) return
    event.preventDefault()
    event.currentTarget.setPointerCapture?.(event.pointerId)
    drag.current = {
      x: event.clientX,
      width: dialog.getBoundingClientRect().width,
    }
  }

  const resize = (event) => {
    if (drag.current) updateWidth(drag.current.width + drag.current.x - event.clientX)
  }

  const stopResize = (event) => {
    if (drag.current) persistDrawerWidth(widthRef.current)
    drag.current = null
    if (event.currentTarget.hasPointerCapture?.(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId)
  }

  const keyResize = (event) => {
    if (event.key === 'Home') {
      event.preventDefault()
      persistDrawerWidth(updateWidth(DRAWER_DEFAULT_WIDTH))
      return
    }
    if (event.key === 'End') {
      event.preventDefault()
      persistDrawerWidth(updateWidth(max))
      return
    }
    const step = event.key === 'ArrowLeft' ? 24 : event.key === 'ArrowRight' ? -24 : 0
    if (!step) return
    event.preventDefault()
    persistDrawerWidth(updateWidth(drawerWidth + step))
  }

  return (
    <div
      className="zrv-hr zrv-ir-drawer zrv-hr-rp-drawer zrv-ir-drawer--plain zrv-ir-drawer--resizable zrv-wf2-interview-review-drawer"
      style={{ '--zrv-ir-drawer-width': `${drawerWidth}px` }}
    >
      <Dialog title={`Interview assessment ${assessmentId}`} onClose={onClose}>
        <button
          type="button"
          className="zrv-ir-drawer__grip"
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize drawer width"
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={drawerWidth}
          aria-valuetext={`${drawerWidth} pixels wide`}
          aria-keyshortcuts="ArrowLeft ArrowRight Home End"
          title="Drag to resize. Use arrow keys to adjust, Home to reset, or End to maximize."
          onPointerDown={startResize}
          onPointerMove={resize}
          onPointerUp={stopResize}
          onPointerCancel={stopResize}
          onLostPointerCapture={() => {
            if (drag.current) persistDrawerWidth(widthRef.current)
            drag.current = null
          }}
          onKeyDown={keyResize}
          onDoubleClick={() => persistDrawerWidth(updateWidth(DRAWER_DEFAULT_WIDTH))}
        />
        <button
          type="button"
          className="zrv-hr-rp-drawer__x"
          onClick={onClose}
          aria-label="Close interview assessment"
        >
          <OrvexaIcon name="x" size={18} />
        </button>
        <div className="zrv-ir-drawer__body">
          <InterviewDetails row={{ assessmentId }} />
        </div>
      </Dialog>
    </div>
  )
}
