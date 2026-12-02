const EDGE_GAP = 8
const TRIGGER_GAP = 8
const MAX_PANEL_HEIGHT = 608

export function positionNotificationPanel(
  triggerRect,
  panelWidth,
  panelHeight,
  viewportWidth,
  viewportHeight,
) {
  const maxHeight = Math.min(MAX_PANEL_HEIGHT, Math.max(0, viewportHeight - EDGE_GAP * 2))
  const below = Math.max(0, viewportHeight - triggerRect.bottom - TRIGGER_GAP - EDGE_GAP)
  const above = Math.max(0, triggerRect.top - TRIGGER_GAP - EDGE_GAP)
  const openAbove = below < Math.min(panelHeight, 360) && above > below
  const availableHeight = Math.min(maxHeight, openAbove ? above : below)
  const visibleHeight = Math.min(panelHeight, availableHeight)
  const maxLeft = Math.max(EDGE_GAP, viewportWidth - panelWidth - EDGE_GAP)

  return {
    left: Math.min(Math.max(triggerRect.right - panelWidth, EDGE_GAP), maxLeft),
    top: openAbove
      ? Math.max(EDGE_GAP, triggerRect.top - visibleHeight - TRIGGER_GAP)
      : Math.min(triggerRect.bottom + TRIGGER_GAP, viewportHeight - visibleHeight - EDGE_GAP),
    maxHeight: availableHeight,
  }
}
