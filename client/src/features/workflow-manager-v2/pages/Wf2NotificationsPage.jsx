import { useContext } from 'react'
import { Wf2NotificationView } from '../components/Wf2NotificationBell.jsx'
import { Wf2Page } from '../components/Wf2Ui.jsx'
import { NotificationPreferencesContext } from '../notificationPreferences.js'
// Only the notification centre's table uses the shared report table styles.
import '@/styles/report-table.css'

export default function Wf2NotificationsPage() {
  const preferences = useContext(NotificationPreferencesContext)
  return <Wf2NotificationView pageMode PageFrame={Wf2Page} {...(preferences ?? {})} />
}
