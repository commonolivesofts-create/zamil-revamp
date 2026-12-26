import { Component, useEffect } from 'react'
import useAuth from '@/features/auth/useAuth.js'
import {
  cancelEntrance,
  captureSignInScreen,
  playEntrance,
  prepareEntrance,
  releaseEntrance,
} from './entranceTransition.js'
import { isInteractiveSignIn } from './isInteractiveSignIn.js'

// React offers "just before the DOM changes" only to class components, and that is the one
// moment when authentication has succeeded and the sign-in page is still on screen.
class SignInWatcher extends Component {
  getSnapshotBeforeUpdate(previous) {
    return isInteractiveSignIn(previous, this.props) ? captureSignInScreen() : null
  }

  componentDidUpdate(previous, _state, signInScreen) {
    if (signInScreen) playEntrance(signInScreen)
    else if (previous.status === 'authenticated' && this.props.status !== 'authenticated')
      cancelEntrance()
    else if (previous.status !== 'authenticated' && this.props.status === 'authenticated')
      releaseEntrance()
  }

  render() {
    return null
  }
}

// Observes authentication without taking part in it. `preloadDestination` warms the page
// chunk the visitor will land on.
export default function LoginEntrance({ preloadDestination }) {
  const { status, notice } = useAuth()
  const signingIn = status === 'guest' || status === 'mfa_required'

  useEffect(() => {
    if (!signingIn) return undefined
    const prepare = () => {
      // Password-reset and similar guest pages do not lead into the application.
      if (!document.querySelector('.zrv-auth-page')) return
      prepareEntrance()
      preloadDestination()
    }
    if (typeof window.requestIdleCallback === 'function') {
      const handle = window.requestIdleCallback(prepare, { timeout: 1500 })
      return () => window.cancelIdleCallback(handle)
    }
    const timer = window.setTimeout(prepare, 400)
    return () => window.clearTimeout(timer)
  }, [signingIn, preloadDestination])

  useEffect(
    () => () => {
      cancelEntrance()
      releaseEntrance()
    },
    [],
  )

  return <SignInWatcher status={status} notice={notice} />
}
