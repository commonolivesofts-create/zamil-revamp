import { useRef, useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import usePermissions from '@/features/access/usePermissions.js'
import { Feedback } from '@/features/security-administration/components/AdminUi.jsx'
import ApproverEditor from '../designer/ApproverEditor.jsx'
import { parseSampleFields } from '../wf2DesignModel.js'
import { WF2, describeWf2Failure } from '../wf2Model.js'
import { wf2Service } from '../wf2Service.js'

const FIXED_TYPES = ['EMPLOYEE', 'ROLE', 'LOOKUP_LIST']
const LISTS = [
  ['to', 'To'],
  ['cc', 'CC'],
  ['bcc', 'BCC'],
]

// Subject and body in English and Arabic with a placeholder picker, To/CC/BCC recipients
// (people of the event, or fixed people), and a preview with fictional sample values.
export default function TemplateEditor({ ids, eventCode, config, onChange, readOnly, vocabulary, resolvers, roles, dirty }) {
  const { can } = usePermissions()
  const [language, setLanguage] = useState('en')
  const [placeholder, setPlaceholder] = useState('')
  const [samples, setSamples] = useState('')
  const [preview, setPreview] = useState({ pending: false, email: null, error: null })
  const [sendState, setSendState] = useState(null)
  const focused = useRef({ part: 'body', element: null })

  const available = vocabulary.placeholders.filter((p) => p.events.includes(eventCode))
  const setText = (part, value) => onChange({ ...config, [part]: { ...config[part], [language]: language === 'ar' && !value ? null : value } })
  const insert = () => {
    if (!placeholder) return
    const token = `{{${placeholder}}}`
    const { part, element } = focused.current
    const current = config[part][language] ?? ''
    const start = element?.selectionStart ?? current.length
    const end = element?.selectionEnd ?? current.length
    setText(part, `${current.slice(0, start)}${token}${current.slice(end)}`)
  }
  const fixedResolvers = resolvers.filter((r) => FIXED_TYPES.includes(r.type))
  const contextFor = (list) => config.recipients[list].filter((r) => r.type === 'CONTEXT').map((r) => r.who)
  const fixedFor = (list) => config.recipients[list].filter((r) => r.type !== 'CONTEXT')
  const setRecipients = (list, context, fixed) =>
    onChange({ ...config, recipients: { ...config.recipients, [list]: [...context.map((who) => ({ type: 'CONTEXT', who })), ...fixed] } })

  const runPreview = async () => {
    setPreview({ pending: true, email: null, error: null })
    try {
      setPreview({ pending: false, email: await wf2Service.previewTemplate(ids.templateId, ids.versionId, parseSampleFields(samples)), error: null })
    } catch (error) {
      setPreview({ pending: false, email: null, error: describeWf2Failure(error) })
    }
  }
  const testSend = async () => {
    setSendState({ kind: 'pending' })
    try {
      const result = await wf2Service.testSendTemplate(ids.templateId, ids.versionId, parseSampleFields(samples))
      setSendState({
        kind: 'success',
        message: result.redirectedToTestMailbox ? 'Test e-mail sent to the approved test mailbox (TEST environment).' : 'Test e-mail sent to your own address.',
        details: [],
      })
    } catch (error) {
      // 'unknown' (no reliable answer) keeps the button disabled: the e-mail may have gone out.
      setSendState(describeWf2Failure(error))
    }
  }

  return (
    <div className="zrv-wf2-step">
      <section className="zrv-wf2-card" aria-label="Subject and message">
        <div className="zrv-wf2-card__head">
          <b>Subject and message</b>
          <div className="zrv-wf2-tabs" role="group" aria-label="Language">
            {[
              ['en', 'English'],
              ['ar', 'العربية'],
            ].map(([lang, label]) => (
              <button key={lang} type="button" aria-pressed={language === lang} className="zrv-wf2-tab" onClick={() => setLanguage(lang)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="field zrv-admin-field">
          <label htmlFor={`wf2-tpl-subject-${language}`}>Subject{language === 'ar' ? ' (optional)' : ''}</label>
          <input
            id={`wf2-tpl-subject-${language}`}
            className="ux-input"
            dir={language === 'ar' ? 'rtl' : 'ltr'}
            maxLength={300}
            value={config.subject[language] ?? ''}
            disabled={readOnly}
            onFocus={(e) => { focused.current = { part: 'subject', element: e.target } }}
            onChange={(e) => setText('subject', e.target.value)}
          />
        </div>
        <div className="field zrv-admin-field">
          <label htmlFor={`wf2-tpl-body-${language}`}>Message{language === 'ar' ? ' (optional)' : ''}</label>
          <textarea
            id={`wf2-tpl-body-${language}`}
            className="ux-input zrv-wf2-textarea"
            dir={language === 'ar' ? 'rtl' : 'ltr'}
            rows={10}
            maxLength={20000}
            value={config.body[language] ?? ''}
            disabled={readOnly}
            onFocus={(e) => { focused.current = { part: 'body', element: e.target } }}
            onChange={(e) => setText('body', e.target.value)}
          />
          <small className="zrv-admin-hint">Plain text. A blank line starts a new paragraph. Values are inserted safely; HTML is shown as text.</small>
        </div>
        {!readOnly && (
          <div className="zrv-wf2-rule__add">
            <select className="ux-select" aria-label="Placeholder" value={placeholder} onChange={(e) => setPlaceholder(e.target.value)}>
              <option value="">Insert a value…</option>
              {available.map((p) => (
                <option key={p.name} value={p.name}>{p.label}</option>
              ))}
            </select>
            <button type="button" className="btn-secondary" disabled={!placeholder} onClick={insert}>
              <OrvexaIcon name="plus" className="size-4" /> Insert
            </button>
            <small className="zrv-admin-hint">
              Workflow fields: type <span className="zrv-wf2-code">{'{{field.fieldName}}'}</span>, for example{' '}
              <span className="zrv-wf2-code">{'{{field.division}}'}</span>. Each workflow checks that it has these fields.
            </small>
          </div>
        )}
      </section>

      <section className="zrv-wf2-card" aria-label="Recipients">
        <b>Recipients</b>
        {LISTS.map(([list, label]) => (
          <fieldset key={list} className="zrv-wf2-rules">
            <legend>{label}</legend>
            <div className="zrv-wf2-checks">
              {vocabulary.contextRecipients.map((r) => {
                const inContext = r.events.includes(eventCode)
                const checked = contextFor(list).includes(r.who)
                if (!inContext && !checked) return null
                return (
                  <label key={r.who} className="zrv-wf2-check">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={readOnly}
                      onChange={() =>
                        setRecipients(list, checked ? contextFor(list).filter((w) => w !== r.who) : [...contextFor(list), r.who], fixedFor(list))
                      }
                    />
                    {r.label}
                    {!inContext && <small> (not available for this event)</small>}
                  </label>
                )
              })}
            </div>
            <ApproverEditor
              label={`Fixed ${label} recipients`}
              rules={fixedFor(list)}
              onChange={(rules) => setRecipients(list, contextFor(list), rules)}
              fields={[]}
              roles={roles}
              resolvers={fixedResolvers}
              readOnly={readOnly}
              max={10}
              emptyText="Nobody fixed."
            />
          </fieldset>
        ))}
      </section>

      <section className="zrv-wf2-card" aria-label="Preview">
        <b>Preview</b>
        {dirty ? (
          <p className="zrv-admin-hint">Save the draft first; the preview renders the saved version.</p>
        ) : (
          <>
            <div className="field zrv-admin-field">
              <label htmlFor="wf2-tpl-samples">Sample workflow field values (optional, one per line: name=value)</label>
              <textarea id="wf2-tpl-samples" className="ux-input" rows={3} placeholder={'division=IPP BU\namount=45000'} value={samples} onChange={(e) => setSamples(e.target.value)} />
            </div>
            <div className="zrv-wf2-row-actions">
              <button type="button" className="btn-secondary" disabled={preview.pending} onClick={runPreview}>
                <OrvexaIcon name="eye" className="size-4" /> {preview.pending ? 'Rendering…' : 'Preview'}
              </button>
              {can(WF2.TEMPLATES_RUN) && (
                <button type="button" className="btn-secondary" disabled={sendState?.kind === 'pending' || sendState?.kind === 'unknown'} onClick={testSend}>
                  <OrvexaIcon name="send" className="size-4" /> {sendState?.kind === 'pending' ? 'Sending…' : 'Send a test to me'}
                </button>
              )}
            </div>
            {sendState && sendState.kind !== 'pending' && <Feedback feedback={sendState} onDismiss={() => setSendState(null)} />}
            {preview.error && <p className="zrv-auth-field-error" role="alert">{preview.error.message}</p>}
            {preview.email && (
              <div className="zrv-wf2-email">
                <p>
                  <b>Subject:</b> {preview.email.subject}
                </p>
                {/* Rendered server-side with every value escaped; shown in a sandbox without scripts. */}
                <iframe title="Email preview" sandbox="" srcDoc={preview.email.html} className="zrv-wf2-email__frame" />
              </div>
            )}
          </>
        )}
      </section>
    </div>
  )
}
