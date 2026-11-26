import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import usePermissions from '@/features/access/usePermissions.js'
import { formatInstant } from '@/features/security-administration/adminFeedback.js'
import {
  ActiveBadge,
  ConfirmDialog,
  Pagination,
  ResourceState,
} from '@/features/security-administration/components/AdminUi.jsx'
import { useResource } from '@/features/security-administration/useAdminData.js'
import { EmptyState, FilterSelect, LifecycleBadge, ListCard, NameCell, RowOpen, Wf2Page } from '../components/Wf2Ui.jsx'
import useWf2Action from '../useWf2Action.js'
import { TEMPLATE_EVENTS } from '../wf2Contract.js'
import { TEMPLATE_EVENT_LABELS } from '../wf2DesignModel.js'
import { PAGE_SIZE, PATHS, WF2 } from '../wf2Model.js'
import { wf2Service } from '../wf2Service.js'

const CODE = /^[A-Z][A-Z0-9_]{0,79}$/

// Reusable email templates (GET /workflow-v2/templates, TEMPLATES:VIEW) and "New template".
export default function Wf2TemplatesPage() {
  const { can } = usePermissions()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1)
  const eventCode = TEMPLATE_EVENTS.includes(params.get('event')) ? params.get('event') : ''
  const query = { page, pageSize: PAGE_SIZE, eventCode }
  const templates = useResource(`wf2-templates:${JSON.stringify(query)}`, (signal) => wf2Service.listTemplates(query, { signal }))
  const action = useWf2Action()
  const [creating, setCreating] = useState(null)
  const startCreate = () => {
    action.reset()
    setCreating({ templateName: '', templateCode: '', eventCode: eventCode || 'TASK_ASSIGNED' })
  }

  return (
    <Wf2Page
      eyebrow="Workflow Manager V2"
      title="Email templates"
      description="Reusable English and Arabic emails for each workflow event."
      actions={
        can(WF2.TEMPLATES_CREATE) && (
          <button type="button" className="btn-primary zrv-wf2-primary-action" onClick={startCreate}>
            <OrvexaIcon name="plus" className="size-4" /> New template
          </button>
        )
      }
    >
      <ListCard
        title="Email templates"
        count={templates.data?.pagination?.total}
        tools={
          <FilterSelect id="wf2-tpl-event" label="Event" value={eventCode} onChange={(value) => setParams(value ? { event: value } : {})}>
            <option value="">All events</option>
            {TEMPLATE_EVENTS.map((event) => (
              <option key={event} value={event}>{TEMPLATE_EVENT_LABELS[event]}</option>
            ))}
          </FilterSelect>
        }
      >
        <ResourceState
          resource={templates}
          label="email templates"
          loadingVariant="table"
          empty={
            eventCode ? (
              <EmptyState icon="search-x" title="No template for this event" text="Choose another event or create one." />
            ) : (
              <EmptyState
                icon="mail"
                title="No email templates yet"
                text="Templates are the messages people receive when a request reaches them, is decided or is late."
                action={
                  can(WF2.TEMPLATES_CREATE) && (
                    <button type="button" className="btn-primary" onClick={startCreate}>
                      <OrvexaIcon name="plus" className="size-4" /> New template
                    </button>
                  )
                }
              />
            )
          }
        >
          {({ items, pagination }) => (
            <>
              <div className="ux-table-wrap">
                <table className="ux-table zrv-admin-table">
                  <caption className="sr-only">Email templates</caption>
                  <thead>
                    <tr>
                      <th scope="col">Template</th>
                      <th scope="col">Sent when</th>
                      <th scope="col">Live version</th>
                      <th scope="col">Latest version</th>
                      <th scope="col">Status</th>
                      <th scope="col">Last updated</th>
                      <th scope="col"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((t) => (
                      <tr key={t.templateId} className={t.isActive ? undefined : 'is-inactive'}>
                        <td>
                          <NameCell to={PATHS.template(t.templateId)} title={t.templateName} sub={t.templateCode} tone={t.isActive ? undefined : 'muted'} />
                        </td>
                        <td>{TEMPLATE_EVENT_LABELS[t.eventCode]}</td>
                        <td className="zrv-wf2-nowrap">{t.publishedVersionNo ? `v${t.publishedVersionNo}` : <span className="zrv-wf2-fine">Not published</span>}</td>
                        <td className="zrv-wf2-nowrap">{t.latestVersionNo ? `v${t.latestVersionNo} ` : ''}<LifecycleBadge state={t.latestState} /></td>
                        <td><ActiveBadge active={t.isActive} /></td>
                        <td className="zrv-wf2-nowrap">{formatInstant(t.updatedAt)}</td>
                        <td className="zrv-wf2-cell-end">
                          <RowOpen to={PATHS.template(t.templateId)} label={t.templateCode} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination pagination={pagination} onPage={(p) => setParams({ ...(eventCode ? { event: eventCode } : {}), page: String(p) })} disabled={templates.refreshing} label="Template pages" />
            </>
          )}
        </ResourceState>
      </ListCard>
      {creating && (
        <ConfirmDialog
          title="New email template"
          description="It starts with a short example you can change. The event decides which values and recipients are available."
          confirmLabel="Create template"
          pending={action.pending}
          feedback={action.feedback}
          confirmDisabled={!creating.templateName.trim() || !CODE.test(creating.templateCode)}
          onClose={() => setCreating(null)}
          onConfirm={async () => {
            const outcome = await action.run(() => wf2Service.createTemplate({ ...creating, templateName: creating.templateName.trim() }))
            if (outcome.status === 'success') navigate(PATHS.template(outcome.value.templateId))
          }}
        >
          <div className="field zrv-admin-field">
            <label htmlFor="wf2-tpl-new-name">Name</label>
            <input id="wf2-tpl-new-name" className="ux-input" maxLength={200} value={creating.templateName} onChange={(e) => setCreating({ ...creating, templateName: e.target.value })} />
          </div>
          <div className="field zrv-admin-field">
            <label htmlFor="wf2-tpl-new-code">Code (permanent)</label>
            <input id="wf2-tpl-new-code" className="ux-input" maxLength={80} placeholder="e.g. TASK_ASSIGNED_STANDARD" value={creating.templateCode} onChange={(e) => setCreating({ ...creating, templateCode: e.target.value.toUpperCase() })} />
          </div>
          <div className="field zrv-admin-field">
            <label htmlFor="wf2-tpl-new-event">Event</label>
            <select id="wf2-tpl-new-event" className="ux-select" value={creating.eventCode} onChange={(e) => setCreating({ ...creating, eventCode: e.target.value })}>
              {TEMPLATE_EVENTS.map((event) => (
                <option key={event} value={event}>{TEMPLATE_EVENT_LABELS[event]}</option>
              ))}
            </select>
          </div>
        </ConfirmDialog>
      )}
    </Wf2Page>
  )
}
