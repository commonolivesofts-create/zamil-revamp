import { useEffect, useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import EmptyState from '@/components/feedback/EmptyState.jsx'
import { ResourceState } from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import EhPage from '../../components/EhPage.jsx'
import { EhPill } from '../../components/EhBits.jsx'
import { fmtDateTime, plural } from '../../ehFormat.js'
import { devService } from '../../services/devService.js'
import { webLink } from './devModel.js'
import '@/styles/expense-hub-approvals.css'

const POLL_MS = 4000

export default function EhMailPage() {
  return (
    <EhPage
      title="Mail outbox"
      subtitle="For testing only. Every email Expense Hub would send, kept on this server. Nothing is delivered."
      access="devTools"
      skeleton="split"
    >
      <Outbox />
    </EhPage>
  )
}

function Outbox() {
  const mail = useResource('expense-hub:mail', devService.mail, { preserveDataOnError: true })
  const { reload, status } = mail
  useEffect(() => {
    if (status !== 'ready') return undefined
    const timer = setInterval(() => document.hidden || reload(), POLL_MS)
    return () => clearInterval(timer)
  }, [reload, status])
  return (
    <ResourceState
      resource={mail}
      label="the mail outbox"
      loadingVariant="split"
      empty={
        <EmptyState
          icon="mail"
          title="No emails yet"
          text="Submit or approve a report and its email appears here."
        />
      }
    >
      {(items) => <Messages items={items} reload={reload} />}
    </ResourceState>
  )
}

function Messages({ items, reload }) {
  const [openId, setOpenId] = useState(null)
  const message = items.find((item) => item.id === openId) ?? items[0]
  // Bodies are shown as text, never as HTML, and a link only when it is a web address.
  const link = webLink(message.action?.url)
  return (
    <div className={`eh-ap-mail${openId === null ? '' : ' eh-ap-mail--open'}`}>
      <section className="zrv-hr-card eh-ap-mail__list" aria-label="Emails">
        <header>
          <h2>{plural(items.length, 'email')}</h2>
          <button type="button" className="zrv-ir-btn" onClick={reload}>
            <OrvexaIcon name="refresh-cw" size={15} />
            Refresh
          </button>
        </header>
        <ul>
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                aria-current={item.id === message.id || undefined}
                onClick={() => setOpenId(item.id)}
              >
                <span>
                  <small>{item.to.name}</small>
                  <small>{fmtDateTime(item.createdAt)}</small>
                </span>
                <b>{item.subject}</b>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <article className="zrv-hr-card eh-ap-mail__message" aria-label={message.subject}>
        <button
          type="button"
          className="zrv-ir-btn eh-ap-mail__back"
          onClick={() => setOpenId(null)}
        >
          <OrvexaIcon name="arrow-left" size={15} />
          All emails
        </button>
        <header>
          <h2>{message.subject}</h2>
          <p>
            To {message.to.name} ({message.to.email ?? 'no email on file'}) ·{' '}
            <time dateTime={message.createdAt}>{fmtDateTime(message.createdAt)}</time>
          </p>
          <EhPill>{message.templateCode}</EhPill>
        </header>
        <p className="eh-ap-mail__text">{message.text}</p>
        {link && (
          <a className="zrv-ir-btn zrv-ir-btn--primary eh-start" href={link}>
            {message.action.label}
            <OrvexaIcon name="external-link" size={15} />
          </a>
        )}
      </article>
    </div>
  )
}
