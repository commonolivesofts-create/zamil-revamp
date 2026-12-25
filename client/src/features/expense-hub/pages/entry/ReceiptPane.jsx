import { useRef, useState } from 'react'
import OrvexaIcon from '@/components/icons/OrvexaIcon.jsx'
import { EhPill } from '../../components/EhBits.jsx'
import { ReceiptView } from '../../components/ReceiptView.jsx'
import { RECEIPT_TYPES, receiptProblem } from '../../components/receiptFile.js'
import { fmtDateTime, fmtMoney } from '../../ehFormat.js'

/** Upload (file, drop or camera), preview and what was read from the receipt. */
export default function ReceiptPane({ receipt, uploading, readOnly, onFile, onRemove }) {
  const fileInput = useRef(null)
  const cameraInput = useRef(null)
  const [dragging, setDragging] = useState(false)
  const [problem, setProblem] = useState('')

  const take = (file) => {
    if (!file || readOnly || uploading) return
    const found = receiptProblem(file)
    setProblem(found)
    if (!found) onFile(file)
  }
  const onChange = (event) => {
    take(event.target.files?.[0])
    event.target.value = ''
  }

  return (
    <div className="eh-pane">
      <input
        ref={fileInput}
        type="file"
        accept={RECEIPT_TYPES.join(',')}
        className="zrv-hr-sr"
        tabIndex={-1}
        aria-hidden="true"
        onChange={onChange}
      />
      <input
        ref={cameraInput}
        type="file"
        accept="image/jpeg,image/png"
        capture="environment"
        className="zrv-hr-sr"
        tabIndex={-1}
        aria-hidden="true"
        onChange={onChange}
      />
      {uploading ? (
        <div className="eh-drop eh-drop--busy" role="status">
          <span className="zrv-hr-bubble" aria-hidden="true">
            <OrvexaIcon name="scan-line" size={18} />
          </span>
          <div>
            <b>Reading the receipt…</b>
            <small>Looking for the ZATCA QR code, then the text.</small>
            <i className="eh-drop__progress" aria-hidden="true" />
          </div>
        </div>
      ) : receipt ? (
        <div className="eh-pane__shown">
          <ReceiptView key={receipt.receiptId} receipt={receipt} />
          <ReceiptFacts receipt={receipt} />
          {!readOnly && (
            <div className="eh-pane__tools">
              <button
                type="button"
                className="zrv-ir-btn"
                onClick={() => fileInput.current?.click()}
              >
                <OrvexaIcon name="upload" size={15} />
                Replace
              </button>
              <button type="button" className="zrv-ir-btn zrv-ir-btn--danger" onClick={onRemove}>
                <OrvexaIcon name="trash-2" size={15} />
                Remove receipt
              </button>
            </div>
          )}
        </div>
      ) : (
        <div
          className={`eh-drop${dragging ? ' eh-drop--over' : ''}`}
          onDragOver={(event) => {
            event.preventDefault()
            if (!readOnly) setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault()
            setDragging(false)
            take(event.dataTransfer.files[0])
          }}
        >
          <span className="zrv-hr-bubble" aria-hidden="true">
            <OrvexaIcon name="receipt" size={18} />
          </span>
          <div>
            <b>{readOnly ? 'No receipt attached' : 'Add the receipt'}</b>
            <small>
              {readOnly
                ? 'This expense was saved without one.'
                : 'A photo or PDF, up to 10 MB. Its QR code or text fills in the merchant, date and amount.'}
            </small>
          </div>
          {!readOnly && (
            <div className="eh-drop__actions">
              <button
                type="button"
                className="zrv-ir-btn zrv-ir-btn--primary eh-camera"
                onClick={() => cameraInput.current?.click()}
              >
                <OrvexaIcon name="camera" size={16} />
                Take photo
              </button>
              <button
                type="button"
                className="zrv-ir-btn"
                onClick={() => fileInput.current?.click()}
              >
                <OrvexaIcon name="upload" size={16} />
                Choose file
              </button>
            </div>
          )}
        </div>
      )}
      {problem && (
        <p className="zrv-auth-field-error" role="alert">
          {problem}
        </p>
      )}
    </div>
  )
}

function ReceiptFacts({ receipt }) {
  const fields = receipt.qr?.fields
  return (
    <div className="eh-qr">
      <div className="eh-qr__pills">
        {receipt.qrValid === true && <EhPill tone="ok">Valid ZATCA QR</EhPill>}
        {receipt.qrValid === false && <EhPill tone="bad">QR not valid</EhPill>}
        {receipt.qrValid === null && <EhPill>No QR found</EhPill>}
        {receipt.duplicate && <EhPill tone="warn">Already on another expense</EhPill>}
      </div>
      {fields && (
        <dl>
          {[
            ['Seller', fields.sellerName],
            ['VAT number', fields.vatNumber],
            ['Issued', fields.timestamp && fmtDateTime(fields.timestamp)],
            ['Total', fields.total && fmtMoney(fields.total)],
            ['VAT', fields.vat && fmtMoney(fields.vat)],
          ].map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value || '–'}</dd>
            </div>
          ))}
        </dl>
      )}
      {receipt.qr?.errors?.length > 0 && (
        <ul className="eh-qr__errors">
          {receipt.qr.errors.map((error) => (
            <li key={error}>{error}</li>
          ))}
        </ul>
      )}
      {receipt.ocrUsed && (
        <p>There is no valid QR code, so the marked fields were read from the text. Check them.</p>
      )}
    </div>
  )
}
