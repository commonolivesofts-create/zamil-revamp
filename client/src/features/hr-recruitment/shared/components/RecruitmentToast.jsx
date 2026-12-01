import { useEffect, useEffectEvent } from 'react'
import { toast } from '@/components/feedback/toastStore.js'

const TITLES = {
  success: 'Action completed',
  info: 'Workflow pending',
  unknown: 'Confirmation needed',
}

// HR feedback now appears as the application's global toast (top right). Each feedback object
// is raised once; the HR page's own state is then cleared, as the old toast did when it closed.
export function RecruitmentToast({ feedback, onDismiss }) {
  const dismiss = useEffectEvent(() => onDismiss?.())
  useEffect(() => {
    if (!feedback) return
    const { kind, message, details = [] } = feedback
    const title = TITLES[kind] ?? 'Unable to complete action'
    const level = kind === 'success' ? 'success' : kind === 'info' ? 'info' : kind === 'unknown' ? 'warning' : 'error'
    toast.show({ kind: level, title, message, details })
    dismiss()
  }, [feedback])
  return null
}
