import { useEffect, useEffectEvent } from 'react'
import { announceFeedback } from '@/components/feedback/actionFeedback.js'

// HR feedback appears as the application's global toast (top right). Each feedback object
// is raised once (skipped if already toasted imperatively by `useAdminAction`); the HR page's
// own feedback state is then cleared.
export function RecruitmentToast({ feedback, onDismiss }) {
  const dismiss = useEffectEvent(() => onDismiss?.())
  useEffect(() => {
    if (!feedback) return
    announceFeedback(feedback)
    dismiss()
  }, [feedback])
  return null
}
