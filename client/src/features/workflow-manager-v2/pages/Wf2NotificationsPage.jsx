import { useContext } from 'react'
import { Wf2NotificationView } from '../components/Wf2NotificationBell.jsx'
import { NotificationPreferencesContext } from '../notificationPreferences.js'

export default function Wf2NotificationsPage() {
  const preferences = useContext(NotificationPreferencesContext)
  return <Wf2NotificationView pageMode {...(preferences ?? {})} />
}
